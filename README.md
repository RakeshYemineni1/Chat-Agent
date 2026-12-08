<p align="center">
  <img src="./public/favicon.svg" width="64" height="64" alt="Fieldnote logo mark">
</p>

<h1 align="center">Fieldnote</h1>

<p align="center"><strong>Conversation-aware research, with receipts.</strong></p>

<p align="center">
  A focused chat prototype that connects what you discussed before with current web evidence.
</p>

Fieldnote remembers prior conversations, searches the web when freshness matters, and returns answers with source links and transparent model-token usage. It is intentionally a small research assistant, not a general-purpose autonomous agent.

> **Prototype status:** designed for local development and protected, single-instance internal demos with synthetic data. It has no application authentication or per-user conversation isolation; do not use it for private employee conversations.

## What it does

- **Conversation memory:** retrieve relevant prior messages using SQLite full-text search, recent context, and date or weekday matching.
- **Current research:** use Tavily for freshness-sensitive questions, recommendations, and explicit research requests.
- **Evidence-linked answers:** return validated source links and show the research activity for each turn.
- **Clear usage reporting:** show OpenRouter-reported input, output, and total tokens separately from Tavily search credits.
- **Fresh start:** a newly opened page starts in an empty conversation while keeping earlier chats in the notebook.
- **Focused interface:** searchable conversation list, persistent chat composer, responsive activity panel, light/dark themes, and a first-visit product tour.
- **Safe prototype mode:** run the interface and history locally without provider keys; demo answers are labeled and never represented as live research.

## Quick start

### Requirements

- Node.js 22.13 or later
- npm

### Install and run

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Open the Vite URL printed in the terminal, usually `http://127.0.0.1:5173`. Demo mode is enabled by default, so the app works without API credentials.

To enable live research, edit `.env`:

```dotenv
DEMO_MODE=false
OPENROUTER_API_KEY=your-openrouter-key
TAVILY_API_KEY=your-tavily-key
OPENROUTER_MODEL=nvidia/nemotron-3.5-lightning:free
```

Create keys with [OpenRouter](https://openrouter.ai/) and [Tavily](https://app.tavily.com/). Keep `.env` private; never commit provider keys. OpenRouter and Tavily have separate availability, privacy policies, and quotas. Review their current terms before sending real data.

### Model selection

`OPENROUTER_MODEL` is read when the API starts:

- A pinned model ID keeps model selection stable between turns. OpenRouter may still route that model to a different upstream provider.
- `openrouter/free` lets OpenRouter choose an available free model for each request. The model, answer style, and availability can vary.
- Changing the configured model requires restarting or redeploying the API.

The sample `.env.example` pins `nvidia/nemotron-3.5-lightning:free`. Free model availability and rate limits change; check the selected model's current OpenRouter listing.

## Architecture

### System context

```mermaid
flowchart LR
    Person[User] --> Browser[React chat in browser]
    Browser -->|HTTP and SSE| API[Express API]

    subgraph Fieldnote["Fieldnote service"]
        API --> History[History retrieval and research policy]
        API --> DB[(SQLite database)]
        History --> FTS[(SQLite FTS5 message index)]
    end

    API -->|Freshness-sensitive turns| Search[Tavily Search]
    Search --> Web[Public web]
    API -->|Compact prompt, context, and evidence| Router[OpenRouter]
    Router --> Model[Configured language model]
    API -->|Answer, activity, sources, and usage| Browser
```

### Turn lifecycle

```mermaid
sequenceDiagram
    actor User
    participant UI as React UI
    participant API as Express API
    participant DB as SQLite
    participant Tavily as Tavily Search
    participant OR as OpenRouter

    User->>UI: Submit a question
    UI->>API: POST /api/conversations/:id/turns
    API->>DB: Save user message and update FTS index
    API->>DB: Retrieve relevant history
    alt Fresh information or explicit research needed
        API->>Tavily: One basic search with selected context
        Tavily-->>API: Ranked snippets and source URLs
    else History-only or conversational turn
        Note over API,DB: Skip web search
    end
    API->>OR: Send question, bounded history, and evidence
    OR-->>API: Answer and provider-reported token usage
    API->>DB: Persist answer, citations, and usage
    API-->>UI: SSE status, completion, or actionable error
    UI-->>User: Render answer, sources, and activity
```

### Persistence model

```mermaid
erDiagram
    CONVERSATIONS ||--o{ MESSAGES : contains
    MESSAGES ||--o{ SOURCES : cites
    MESSAGES ||..|| MESSAGES_FTS : indexed_by

    CONVERSATIONS {
        text id PK
        text title
        text timezone
        text created_at
        text updated_at
    }
    MESSAGES {
        text id PK
        text conversation_id FK
        text role
        text content
        text created_at
        text usage_json
        integer search_calls
        integer demo_mode
    }
    SOURCES {
        text id PK
        text message_id FK
        text title
        text url
        integer citation_number
    }
    MESSAGES_FTS {
        text message_id
        text conversation_id
        text role
        text content
    }
```

### Single-instance deployment

```mermaid
flowchart LR
    Staff[Company user] -->|HTTPS| Gate[Company VPN or access proxy]
    Gate --> App
    subgraph App["One Fieldnote Node.js instance"]
        Static[Built React app from dist]
        Express[Express API]
        Static --> Express
        Express --> SQLite[(Persistent disk: SQLite and FTS5)]
    end
    Express -->|Live research query| Tavily[Tavily]
    Express -->|Answer request| OpenRouter[OpenRouter]
```

The VPN or proxy is only a perimeter control: Fieldnote itself does not authenticate users or isolate their conversations. The deployment above is suitable only for a protected synthetic-data demo, not for private multi-user data.

## Research and history policy

1. The API saves the user's message and retrieves bounded relevant history.
2. History-only questions can be answered from saved conversations without a web search.
3. Freshness-sensitive questions, explicit research requests, recommendations, and ranking/chart requests can use Tavily. The prototype performs one basic search per eligible turn.
4. The model receives the current question, a compact selection of history, and search evidence when available—not the full database.
5. Search results are treated as untrusted evidence. The server validates citation numbers against returned source URLs and persists citations with the answer.
6. If a current answer requires web evidence but search returns no usable sources, the app reports the failure instead of presenting an unsourced current claim.

History retrieval uses SQLite FTS5, recent context for short follow-ups, and date/weekday matching. Broad history summaries sample the first and last turns from up to six recent conversations and disclose when older conversations may be omitted.

### Token and search usage

- Input, output, and total tokens come from OpenRouter usage data; reasoning tokens are included in output.
- Retries are included in usage totals. Optional cached-input and reasoning breakdowns are shown only when the provider reports them.
- Demo-mode token counts are estimates.
- Tavily search credits are separate from model tokens. The app does not estimate remaining provider quota or currency cost.

## Run with synthetic history

The idempotent seeder adds seven clearly labeled synthetic conversations (14 messages) for testing retrieval:

```powershell
npm run seed:history
```

Try questions such as:

- What did I ask you on November 3, 2026?
- Which five CRMs did we shortlist Monday?
- Which Postgres hosts did I consider last Tuesday?
- What CI tools did I compare?

Fixture conversations are synthetic; their example claims are not verified current pricing, product status, or popularity. The database is local and ignored by Git, so seed the deployment's persistent database separately if you want the fixtures there.

## Production-style prototype deployment

The API serves the built React app and `/api` from the same origin when `NODE_ENV=production`.

1. Build with `npm ci` and `npm run build`.
2. Configure provider secrets and set `NODE_ENV=production`.
3. Mount persistent storage and set `DATABASE_PATH` to a SQLite file on that volume.
4. Start with `npm start`. Its `prestart` hook runs the idempotent history seeder against the configured `DATABASE_PATH`, adding seven clearly labeled synthetic conversations (14 messages) for prototype testing. On Render, set the Start Command to `npm start` so the hook runs. Set `PORT` to the port required by the hosting platform.

Keep the deployment to **one application instance**. SQLite is not configured for multi-instance writes. Do not expose this unauthenticated app directly to the public internet. Before handling real employee conversations, add application authentication, ownership checks on every conversation endpoint, user-scoped retrieval/deletion, retention controls, rate limits, and a tested backup/restore process.

The startup seed is test data, not customer data; remove the `prestart` hook before using the deployment for real conversations.

### If hosting the frontend on Cloudflare static assets

A Cloudflare static-assets Worker serves only the built React files; it does not run this project's Express API. That API uses Node.js `node:sqlite` and a persistent local database, so adding provider secrets to a static-only Worker does not start the backend. Requests such as `/api/health` then fall through to the SPA HTML, which causes the browser's `Unexpected token '<'` JSON parsing error.

For the least disruptive Cloudflare setup:

1. Keep the React/Vite frontend on Cloudflare Pages or static assets.
2. Deploy the Node API separately on a Node host that supports `node:sqlite`, a persistent writable disk, and streaming responses. Use one instance and mount persistent storage for `DATABASE_PATH`.
3. Configure the API host's **runtime** environment with `OPENROUTER_API_KEY`, `TAVILY_API_KEY`, `DEMO_MODE=false`, and `DATABASE_PATH`. Set `CORS_ALLOWED_ORIGINS` to the exact Cloudflare frontend origin, such as `https://your-app.pages.dev`.
4. Configure the Cloudflare frontend's **build-time** variable `VITE_API_BASE_URL` to the API's HTTPS origin, for example `https://your-fieldnote-api.example.com` (no trailing slash), then redeploy the frontend.

`VITE_API_BASE_URL` is public configuration, not a secret. Do not put provider keys in `VITE_*` variables or frontend build settings; the keys belong only in the backend's runtime environment. If you want the entire backend on Cloudflare Workers, that requires a separate port from Express/`node:sqlite` to Worker-compatible APIs and Cloudflare D1; setting more environment variables alone cannot do it.

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | Live mode | Provider key for answer generation |
| `TAVILY_API_KEY` | Live mode | Provider key for web search |
| `DEMO_MODE` | No | `true` enables clearly labeled demo responses; set `false` for live mode |
| `OPENROUTER_MODEL` | No | Model ID; the template pins Nemotron Lightning, while the code fallback is `openrouter/free` |
| `PORT` | No | API and production web-server port; defaults to `8787` |
| `DATABASE_PATH` | No | SQLite file path; defaults to `./data/chat.sqlite` |
| `NODE_ENV` | Deployment | Set to `production` to serve the built frontend |
| `HOST` | No | Bind address; defaults to loopback in development and all interfaces in production |
| `CORS_ALLOWED_ORIGINS` | Cross-origin UI | Comma-separated exact browser origins allowed to call the API |
| `VITE_API_BASE_URL` | Cloudflare/static UI | Public API origin embedded at frontend build time; leave empty for same-origin use |

## Development commands

| Command | Description |
| --- | --- |
| `npm run dev` | Run the API and Vite development server |
| `npm test` | Run Node's built-in test suite |
| `npm run lint` | Run ESLint |
| `npm run build` | Type-check and create the production frontend in `dist/` |
| `npm start` | Start the API; with `NODE_ENV=production`, also serve `dist/` |
| `npm run seed:history` | Idempotently seed synthetic history in the configured database |

## Repository layout

```text
.
|-- public/                 Static assets and Fieldnote favicon
|-- server/
|   |-- index.js            Express API, SQLite schema, SSE turn handling
|   |-- research.js         Search policy, provider clients, and prompt context
|   `-- seed-history-fixtures.js
|-- src/
|   |-- App.tsx             Chat, history navigation, tour, and usage UI
|   `-- App.css             Responsive application styling
|-- DESIGN.md               Detailed design decisions and known limitations
|-- .env.example            Local configuration template
`-- README.md
```

## Known limitations

- Single shared SQLite database; no application authentication, user ownership, or cross-device isolation.
- Single-instance deployment only; no managed database, automated backups, or multi-instance coordination.
- Freshness detection is rule-based and has not been validated against a formal evaluation benchmark.
- Retrieval is lexical and date-oriented; no embeddings or semantic index are used.
- Free model availability, provider policies, search quotas, and rate limits can change.
- A current web result does not by itself prove a historical change; the agent should disclose when it lacks a dated baseline.

See [DESIGN.md](./DESIGN.md) for implementation rationale, detailed constraints, and the production-readiness checklist.
