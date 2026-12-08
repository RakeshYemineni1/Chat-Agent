import 'dotenv/config'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const databasePath = resolve(process.env.DATABASE_PATH ?? './data/chat.sqlite')
mkdirSync(dirname(databasePath), { recursive: true })

const db = new DatabaseSync(databasePath)
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    usage_json TEXT,
    search_calls INTEGER NOT NULL DEFAULT 0,
    demo_mode INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS messages_conversation_created
    ON messages(conversation_id, created_at);

  CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
    message_id UNINDEXED,
    conversation_id UNINDEXED,
    role UNINDEXED,
    content
  );
`)

const fixtures = [
  {
    id: 'history-fixture-github-nov-03-2026',
    title: '[TEST DATA] GitHub development agents — Nov 3, 2026',
    createdAt: '2026-11-03T12:00:00.000Z',
    messages: [
      {
        id: 'history-fixture-github-nov-03-user',
        role: 'user',
        content: 'For my TypeScript project, compare popular GitHub development agents and skills. I wanted agents for repository understanding, code changes, and testing, plus skills for code review and documentation.',
      },
      {
        id: 'history-fixture-github-nov-03-assistant',
        role: 'assistant',
        content: 'This is synthetic test history. We discussed repository understanding, code changes, testing, code review, and documentation. No repositories, star counts, or current popularity rankings were verified.',
      },
    ],
  },
  {
    id: 'history-fixture-crm-dec-07-2026',
    title: '[TEST DATA] CRM shortlist — Dec 7, 2026',
    createdAt: '2026-12-07T12:00:00.000Z',
    messages: [
      {
        id: 'history-fixture-crm-dec-07-user',
        role: 'user',
        content: 'On Monday, Dec 7, 2026, we shortlisted five CRM tools for a 20-person sales team: HubSpot, Pipedrive, Zoho CRM, Freshsales, and Salesforce. Remember this exact list. We did not record pricing.',
      },
      {
        id: 'history-fixture-crm-dec-07-assistant',
        role: 'assistant',
        content: 'This is synthetic test history. The shortlist is HubSpot, Pipedrive, Zoho CRM, Freshsales, and Salesforce. Pricing was not checked, so do not treat this fixture as a source of current prices.',
      },
    ],
  },
  {
    id: 'history-fixture-postgres-dec-01-2026',
    title: '[TEST DATA] Postgres hosting — Dec 1, 2026',
    createdAt: '2026-12-01T12:00:00.000Z',
    messages: [
      {
        id: 'history-fixture-postgres-dec-01-user',
        role: 'user',
        content: 'Last Tuesday, Dec 1, 2026, I asked about Postgres hosting for a hobby app. We compared Neon, Supabase, Railway, and Render; I leaned toward Neon and Supabase but had not chosen. I wanted to compare developer experience, deployments, and free tiers.',
      },
      {
        id: 'history-fixture-postgres-dec-01-assistant',
        role: 'assistant',
        content: 'This is synthetic test history. We compared Neon, Supabase, Railway, and Render qualitatively. No exact prices or current limits were verified.',
      },
    ],
  },
  {
    id: 'history-fixture-react-libraries-dec-03-2026',
    title: '[TEST DATA] React UI libraries — Dec 3, 2026',
    createdAt: '2026-12-03T12:00:00.000Z',
    messages: [
      {
        id: 'history-fixture-react-libraries-dec-03-user',
        role: 'user',
        content: 'On Thursday, Dec 3, 2026, I compared MUI, Mantine, Chakra UI, and shadcn/ui for an internal React admin dashboard. I cared about accessible components, theme control, and low maintenance, but had not chosen.',
      },
      {
        id: 'history-fixture-react-libraries-dec-03-assistant',
        role: 'assistant',
        content: 'Synthetic test history only. The requirements were accessibility, theming, and low maintenance. No current component features, licensing, or pricing were verified, and no library was selected.',
      },
    ],
  },
  {
    id: 'history-fixture-ci-tools-dec-04-2026',
    title: '[TEST DATA] TypeScript CI tools — Dec 4, 2026',
    createdAt: '2026-12-04T12:00:00.000Z',
    messages: [
      {
        id: 'history-fixture-ci-tools-dec-04-user',
        role: 'user',
        content: 'On Friday, Dec 4, 2026, I compared GitHub Actions, CircleCI, and Buildkite for a small TypeScript project with three developers and Linux tests. I cared about setup effort, caching, and predictable runs; I had not chosen.',
      },
      {
        id: 'history-fixture-ci-tools-dec-04-assistant',
        role: 'assistant',
        content: 'Synthetic test history only. The shortlist was GitHub Actions, CircleCI, and Buildkite. Team size, Linux test jobs, setup effort, caching, and predictable runs were the comparison criteria. No current pricing or performance was verified.',
      },
    ],
  },
  {
    id: 'history-fixture-deployment-dec-02-2026',
    title: '[TEST DATA] Node app deployment — Dec 2, 2026',
    createdAt: '2026-12-02T12:00:00.000Z',
    messages: [
      {
        id: 'history-fixture-deployment-dec-02-user',
        role: 'user',
        content: 'On Wednesday, Dec 2, 2026, I considered Render, Fly.io, and Railway for deploying a Node app with SQLite as an internal prototype. I needed persistent storage and a limited-access demo, but had not chosen a platform.',
      },
      {
        id: 'history-fixture-deployment-dec-02-assistant',
        role: 'assistant',
        content: 'Synthetic test history only. Persistent SQLite storage and controlled access were the key requirements. No platform capabilities, current pricing, or deployment behavior were verified.',
      },
    ],
  },
  {
    id: 'history-fixture-openrouter-models-dec-06-2026',
    title: '[TEST DATA] Free model comparison — Dec 6, 2026',
    createdAt: '2026-12-06T12:00:00.000Z',
    messages: [
      {
        id: 'history-fixture-openrouter-models-dec-06-user',
        role: 'user',
        content: 'On Sunday, Dec 6, 2026, I asked about free OpenRouter models for a research chat. I prioritized reliable final answers, lower token usage, and no paid API usage. I had not chosen a model and wanted availability rechecked later.',
      },
      {
        id: 'history-fixture-openrouter-models-dec-06-assistant',
        role: 'assistant',
        content: 'Synthetic test history only. Reliability, token usage, and free availability were the priorities. Model availability and pricing were not checked and may change; no model was selected.',
      },
    ],
  },
]

const insertConversation = db.prepare(`
  INSERT OR IGNORE INTO conversations (id, title, timezone, created_at, updated_at)
  VALUES (?, ?, 'Asia/Kolkata', ?, ?)
`)
const insertMessage = db.prepare(`
  INSERT OR IGNORE INTO messages (
    id, conversation_id, role, content, created_at, usage_json, search_calls, demo_mode
  )
  VALUES (?, ?, ?, ?, ?, NULL, 0, ?)
`)
const selectMessage = db.prepare(`
  SELECT id, conversation_id, role, content
  FROM messages
  WHERE id = ?
`)
const hasFtsEntry = db.prepare('SELECT 1 FROM messages_fts WHERE message_id = ? LIMIT 1')
const insertFtsEntry = db.prepare(`
  INSERT INTO messages_fts (message_id, conversation_id, role, content)
  VALUES (?, ?, ?, ?)
`)

let insertedMessages = 0
db.exec('BEGIN IMMEDIATE')
try {
  for (const fixture of fixtures) {
    const lastMessageTime = new Date(Date.parse(fixture.createdAt) + (fixture.messages.length - 1) * 60_000).toISOString()
    insertConversation.run(fixture.id, fixture.title, fixture.createdAt, lastMessageTime)

    fixture.messages.forEach((message, index) => {
      const createdAt = new Date(Date.parse(fixture.createdAt) + index * 60_000).toISOString()
      const result = insertMessage.run(
        message.id,
        fixture.id,
        message.role,
        message.content,
        createdAt,
        message.role === 'assistant' ? 1 : 0,
      )
      insertedMessages += result.changes

      const storedMessage = selectMessage.get(message.id)
      if (!hasFtsEntry.get(message.id)) {
        insertFtsEntry.run(
          storedMessage.id,
          storedMessage.conversation_id,
          storedMessage.role,
          storedMessage.content,
        )
      }
    })
  }
  db.exec('COMMIT')
} catch (error) {
  db.exec('ROLLBACK')
  throw error
} finally {
  db.close()
}

console.log(`History fixtures ready: ${fixtures.length} labeled conversations, ${insertedMessages} new messages (idempotent).`)
