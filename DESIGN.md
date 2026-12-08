# Design

## Product intent

Fieldnote is a conversational research assistant whose value comes from connecting past discussions to current web evidence. It is not a general-purpose autonomous agent. Its only external research tool is web search.

## Local prototype architecture

- **React + Vite:** chat, history navigation, citations, and Activity & usage panel.
- **Express on Node.js:** conversation API, history retrieval, freshness policy, model request, and citation persistence.
- **SQLite (`node:sqlite`):** durable local conversations, full-text index, sources, and usage. This is intentionally local and single-user.
- **OpenRouter:** model response, pinned by default to `nvidia/nemotron-3.5-lightning:free` to avoid random model variation. The previous Super VL model exhausted its output allowance on reasoning without returning a final answer in a live request. **Tavily Search:** separately metered web retrieval on its free Researcher tier. Demo mode allows UI and persistence testing without either key.
- **SSE:** progress and final turn events are sent over the POST response. The final answer is persisted before it is sent to the browser.

The local database is the canonical record. Full-text search indexes messages directly; there is no separate summary or embedding dependency in this prototype. Retrieval combines recent messages in the active conversation only for short/context-dependent follow-ups with lexical matches across saved chats. Broad past-chat summary requests use a separate path that samples the first and last turns from each of up to six recent prior conversations and identifies when older conversations may be omitted. Greetings do not pull in unrelated recent history. Explicit dates and weekdays are resolved using the conversation timezone.

## Cloudflare static deployment

Cloudflare static assets can serve the Vite frontend but do not execute this app's Express API. The API depends on Node.js `node:sqlite` and a persistent writable filesystem, so a static-only Worker returns its SPA HTML for `/api/*`; the frontend expects JSON and reports an unexpected `<` parse error. The supported split deployment keeps the UI on Cloudflare and runs the existing Node API on a single-instance Node host with persistent storage. Set the public build-time `VITE_API_BASE_URL` to that API origin and the API's runtime `CORS_ALLOWED_ORIGINS` to the exact frontend origin. Provider credentials remain backend-only. A fully Cloudflare-hosted backend requires replacing Express and SQLite with Worker-compatible request handlers and D1.

## Research policy

The server searches for freshness-sensitive questions, explicit research requests (including charts/rankings), and short replies to an outstanding search clarification. It executes exactly one basic Tavily query using the current question plus a bounded selection of relevant prior user messages, then makes one model request with the returned snippets. Chart searches request official current chart rankings; history-only turns skip Tavily entirely. A freshness-sensitive turn fails if search returns no usable sources; it never silently becomes an unsourced current answer.

The model receives a compact selection of original messages and search evidence, not the entire database. Historical messages are capped at 500 characters each and old source URLs are omitted; search excerpts are capped at 800 characters each. In live mode this selected history and current prompt are sent through OpenRouter to the configured model; by default that is the pinned free NVIDIA Nemotron model. The contextual search query is sent to Tavily. The prompt distinguishes historical statements from current evidence, prefers primary sources, and treats both retrieved history and web snippets as untrusted data.

Tavily results are normalized to unique HTTP(S) sources and capped at five. The model is instructed to cite only those numbered results, prefer primary sources when present, and keep the answer concise; the server links valid citation numbers and persists source URLs, titles, and citation numbers with the answer. The first response has a 1,600-token output budget because OpenRouter counts reasoning tokens against that limit; only an explicit output-budget truncation gets one retry at 2,400 tokens. Other empty responses fail without repeating the same request, and safe response diagnostics are logged. The meter sums provider-reported usage across retries; reasoning is a subset of output and cached input is a subset of input when those breakdowns are reported. If total usage is absent, it falls back to input plus output. Tavily search credits are separate, and demo token counts are explicitly labeled estimates.

## Main data records

- `conversations`: title, timestamps, and timezone.
- `messages`: role, original content, timestamp, usage, demo flag, and search-request count.
- `sources`: cited URL, title, and citation number for an assistant message.
- `messages_fts`: SQLite FTS5 index over original message content.

## Failure behavior

- Missing credentials return an actionable error unless demo mode was explicitly enabled.
- Model or search failures are reported; they do not produce a success-shaped answer.
- Free-tier quota and rate-limit errors are surfaced with provider-specific guidance.
- Freshness-sensitive turns with no usable search results fail clearly instead of guessing current facts.
- If an answer has no historical baseline, the agent should report current findings without claiming a change was verified.
- Demo responses are clearly marked and never represented as live research.

## UI intent

Use an editorial, warm-neutral palette with olive and clay accents—no purple or gradients. The interface has persistent light/dark themes (following the system preference until the user chooses a theme), a searchable conversation list, scrollable chat, bottom-anchored composer, subtle themed scrollbars, source links, responsive Activity & usage panel, and reduced-motion support. A five-step first-visit tour covers chat, history, web research, citations and usage, and data handling; it can be reopened from the top bar. The guinea-pig helper/loader is deferred; current loading states use simple dots and status text.

## Known limitations

- This is a local single-user prototype without authentication or cross-device synchronization.
- Freshness detection is a lightweight rule, not a fully evaluated intent classifier.
- Free model availability, provider privacy terms, and rate limits can vary. `OPENROUTER_MODEL` is loaded at API startup; a pinned ID stays fixed between turns, while `openrouter/free` lets OpenRouter select a model dynamically per request.
- Tavily's free-tier monthly search credits can be exhausted. Users should not submit sensitive content.
- Search results can establish current information without necessarily proving historical change. The agent must say when it lacks a dated baseline.
- SQLite is suitable for a single-instance internal prototype with persistent storage; a shared multi-instance deployment would need authenticated user scoping and a managed database such as PostgreSQL.
- Token usage and Tavily request counts are exposed separately; the prototype does not estimate currency cost or remaining free-tier quotas.

## Next steps before production

1. Build a benchmark around date recall, vague references, missing baselines, conflicting sources, and citation support.
2. Measure search count, token usage, answer latency, retrieval accuracy, and unsupported-claim rate.
3. Use those results to decide whether to add structured conversation artifacts or vector retrieval.
4. Add authentication, user-scoped data access, retention controls, request limits, and production database migrations before a multi-user deployment. Conversation deletion is available, but not a substitute for access control.
