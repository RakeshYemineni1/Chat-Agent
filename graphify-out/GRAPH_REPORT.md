# Graph Report - chat agent  (2026-12-08)

## Corpus Check
- Corpus is ~12,572 words - fits in a single context window. You may not need a graph.

## Summary
- 229 nodes · 300 edges · 21 communities (11 shown, 10 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 6 edges (avg confidence: 0.85)
- Token usage: not reported by the host-agent extraction tool.

## Graph Health
- Warning: pre-build diagnostics found 1 dangling endpoint, 1 self-loop, and 17 same-endpoint edge groups that collapse in the undirected graph. Treat the graph as exploratory; some relationship detail may be incomplete.

## Community Hubs (Navigation)
- API and Research Logic
- Project Dependencies
- Frontend Application
- App TypeScript Configuration
- System Design Concepts
- Node TypeScript Configuration
- Database Seeding and Persistence
- Architecture and Safety
- Development Commands
- Lint Configuration
- App Entry and Branding
- TypeScript Project References
- Production Safety Boundaries
- Product Overview and Demo
- Bluesky Icon Asset
- Discord Icon Asset
- Documentation Icon Asset
- GitHub Icon Asset
- Social Profile Icon Asset
- X Icon Asset
- Hero Illustration Asset

## God Nodes (most connected - your core abstractions)
1. `compilerOptions` - 18 edges
2. `compilerOptions` - 15 edges
3. `App()` - 13 edges
4. `scripts` - 8 edges
5. `Express conversation API` - 8 edges
6. `Express API` - 8 edges
7. `getRelevantHistory()` - 6 edges
8. `requestOpenRouter()` - 6 edges
9. `Fieldnote product intent` - 6 edges
10. `searchTavily()` - 5 edges

## Surprising Connections (you probably didn't know these)
- `React atom logo asset` --conceptually_related_to--> `React and Vite frontend`  [INFERRED]
  src/assets/react.svg → DESIGN.md
- `Vite lightning logo asset` --conceptually_related_to--> `React and Vite frontend`  [INFERRED]
  src/assets/vite.svg → DESIGN.md
- `Fieldnote browser entry document` --references--> `Fieldnote favicon logo mark`  [EXTRACTED]
  index.html → public/favicon.svg
- `Research and history policy` --semantically_similar_to--> `Freshness-sensitive research policy`  [INFERRED] [semantically similar]
  README.md → DESIGN.md
- `Detailed design document` --references--> `Fieldnote product intent`  [EXTRACTED]
  README.md → DESIGN.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Social and documentation icon sprite** — public_icons_bluesky_icon_symbol, public_icons_discord_icon_symbol, public_icons_documentation_icon_symbol, public_icons_github_icon_symbol, public_icons_social_profile_icon_symbol, public_icons_x_icon_symbol [EXTRACTED 1.00]

## Communities (21 total, 10 thin omitted)

### Community 0 - "API and Research Logic"
Cohesion: 0.10
Nodes (29): app, databasePath, dateReference(), db, getConversationSummaryHistory(), getMessage(), getRelevantHistory(), getSources() (+21 more)

### Community 1 - "Project Dependencies"
Cohesion: 0.07
Nodes (37): allowScripts, esbuild@0.25.12, devDependencies, concurrently@^10.1.0, eslint@^9.39.5, @eslint/js@^9.39.2, eslint-plugin-react-hooks@^7.1.1, eslint-plugin-react-refresh@^0.5.8 (+29 more)

### Community 2 - "Frontend Application"
Cohesion: 0.08
Nodes (29): dependencies, express@^5.3.0, react@^19.3.1, react-dom@^19.3.1, react-markdown@^10.1.0, remark-gfm@^4.0.1, express, react (+21 more)

### Community 3 - "App TypeScript Configuration"
Cohesion: 0.10
Nodes (19): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+11 more)

### Community 4 - "System Design Concepts"
Cohesion: 0.15
Nodes (14): Conversation history retrieval, Demo mode, Express conversation API, OpenRouter model requests, Persisted citations and sources, Provider usage and search-credit metering, React and Vite frontend, Server-sent event turn responses (+6 more)

### Community 5 - "Node TypeScript Configuration"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 6 - "Database Seeding and Persistence"
Cohesion: 0.14
Nodes (10): dotenv@^18.0.10, dotenv, databasePath, db, fixtures, hasFtsEntry, insertConversation, insertFtsEntry (+2 more)

### Community 7 - "Architecture and Safety"
Cohesion: 0.18
Nodes (12): Application authentication and ownership controls, Conversation memory retrieval, Express API, Historical-change disclosure, OpenRouter model, React chat browser UI, SQLite conversation store, SQLite FTS5 message index (+4 more)

### Community 8 - "Development Commands"
Cohesion: 0.25
Nodes (8): scripts, build, dev, lint, preview, seed:history, start, test

### Community 9 - "Lint Configuration"
Cohesion: 0.33
Nodes (5): plugins, rules, react/only-export-components, react/rules-of-hooks, $schema

### Community 10 - "App Entry and Branding"
Cohesion: 0.67
Nodes (3): Fieldnote browser entry document, React application entry module, Fieldnote favicon logo mark

## Knowledge Gaps
- **25 isolated node(s):** `SQLite FTS5 message index`, `Server-sent event turn responses`, `Demo mode`, `Production authentication and user-scoped access`, `Fieldnote conversational research assistant` (+20 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 113 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **10 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `dotenv` connect `Database Seeding and Persistence` to `API and Research Logic`, `Project Dependencies`?**
  _High betweenness centrality (0.106) - this node is a cross-community bridge._
- **What connects `SQLite FTS5 message index`, `Server-sent event turn responses`, `Demo mode` to the rest of the system?**
  _25 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `API and Research Logic` be split into smaller, more focused modules?**
  _Cohesion score 0.0951219512195122 - nodes in this community are weakly interconnected._
- **Why does `express` connect `Frontend Application` to `API and Research Logic`, `Project Dependencies`?**
  _High betweenness centrality (0.071) - this node is a cross-community bridge._
- **Should `Project Dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.07307692307692308 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Frontend Application` to `Project Dependencies`?**
  _High betweenness centrality (0.039) - this node is a cross-community bridge._
- **Should `Frontend Application` be split into smaller, more focused modules?**
  _Cohesion score 0.07899159663865546 - nodes in this community are weakly interconnected._
