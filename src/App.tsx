import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import './App.css'

type Source = {
  id: string
  title: string
  url: string
  citationNumber?: number
}

type Usage = {
  inputTokens: number
  outputTokens: number
  reasoningTokens?: number | null
  cachedInputTokens?: number | null
  totalTokens?: number
  estimated: boolean
}

type Message = {
  id: string
  conversationId: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  usage?: Usage | null
  demo?: boolean
  sources: Source[]
  searchCalls?: number
}

type Conversation = {
  id: string
  title: string
  updatedAt: string
  messageCount: number
}

type Activity = { label: string }
type Theme = 'light' | 'dark'

const starters = [
  {
    icon: '↗',
    title: 'What changed since?',
    prompt: 'On Monday we shortlisted 5 CRM tools for a 20-person sales team. Has any of them changed pricing or shipped something big since?',
  },
  {
    icon: '⌕',
    title: 'Check an old answer',
    prompt: 'What did I ask you on 3 November? Is your answer still correct today?',
  },
  {
    icon: '◷',
    title: 'Pick up a thread',
    prompt: 'Last Tuesday I asked you about Postgres hosting. Has any pricing changed since then?',
  },
]

const tourStorageKey = 'fieldnote:tour-complete'
const themeStorageKey = 'fieldnote:theme'
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

function apiUrl(path: string) {
  return `${apiBaseUrl}${path}`
}

function getInitialTheme(): Theme {
  const savedTheme = window.localStorage.getItem(themeStorageKey)
  if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const tourSteps = [
  {
    icon: '↗',
    title: 'Start with a question',
    description: 'Open a new conversation or use a starter prompt. Press Enter to send; Shift + Enter adds a line.',
  },
  {
    icon: '⌕',
    title: 'Pick up an old thread',
    description: 'Search your notebook with /, open a past chat, and ask Fieldnote to recall what you discussed. Your history stays on this device.',
  },
  {
    icon: '◎',
    title: 'Check what changed',
    description: 'Questions about current facts, pricing, releases, or rankings can use web search. Greetings and history questions do not need a search.',
  },
  {
    icon: '◷',
    title: 'Follow the evidence',
    description: 'Open citations to check sources. Activity shows what happened this turn; the meter shows model-token usage, while search credits are counted separately.',
  },
  {
    icon: '⌑',
    title: 'Know what is shared',
    description: 'Chats are saved locally. Relevant prompts and history go to OpenRouter; search queries go to Tavily. Avoid sending sensitive information.',
  },
]

function browserTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(apiUrl(path), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })

  const contentType = response.headers.get('content-type')?.toLowerCase() ?? ''
  if (!response.ok || !contentType.includes('json')) {
    if (contentType.includes('json')) {
      const body = await response.json().catch(() => null) as { error?: string } | null
      if (body?.error) throw new Error(body.error)
    }

    const responseType = contentType.includes('text/html')
      ? 'an HTML page'
      : contentType.includes('json')
        ? 'JSON without a usable error message'
        : `a non-JSON response (${contentType || 'unknown content type'})`
    throw new Error(
      `The chat API at ${apiUrl(path)} returned ${responseType}. Check VITE_API_BASE_URL and confirm the Node API is running.`,
    )
  }

  try {
    return await response.json() as T
  } catch {
    throw new Error(`The chat API at ${apiUrl(path)} returned invalid JSON.`)
  }
}

function sourceHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function formatTime(date: string) {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(date))
}

function formatCount(count: number) {
  return new Intl.NumberFormat().format(count)
}

function mergeConversations(primary: Conversation[], current: Conversation[]) {
  const byId = new Map<string, Conversation>()
  for (const conversation of primary) byId.set(conversation.id, conversation)
  for (const conversation of current) byId.set(conversation.id, conversation)
  return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

function App() {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [messagesConversationId, setMessagesConversationId] = useState('')
  const [messagesLoadFailedForId, setMessagesLoadFailedForId] = useState('')
  const [draft, setDraft] = useState('')
  const [filter, setFilter] = useState('')
  const [busy, setBusy] = useState(false)
  const [isInitializing, setIsInitializing] = useState(true)
  const [status, setStatus] = useState('')
  const [activity, setActivity] = useState<Activity[]>([])
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'demo' | 'live' | 'not-configured'>('not-configured')
  const [theme, setTheme] = useState<Theme>(getInitialTheme)
  const [mobilePanel, setMobilePanel] = useState<'none' | 'history' | 'usage'>('none')
  const [deletingConversationId, setDeletingConversationId] = useState('')
  const [tourOpen, setTourOpen] = useState(() => window.localStorage.getItem(tourStorageKey) !== 'true')
  const [tourStep, setTourStep] = useState(0)
  const transcriptRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const historySearchRef = useRef<HTMLInputElement>(null)
  const tourDialogRef = useRef<HTMLElement>(null)
  const tourTriggerRef = useRef<HTMLButtonElement>(null)
  const userNavigationRef = useRef(false)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      theme === 'dark' ? '#171a16' : '#faf9f5',
    )
  }, [theme])

  useEffect(() => {
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
    const syncSystemTheme = () => {
      const savedTheme = window.localStorage.getItem(themeStorageKey)
      if (savedTheme !== 'light' && savedTheme !== 'dark') {
        setTheme(systemTheme.matches ? 'dark' : 'light')
      }
    }

    systemTheme.addEventListener('change', syncSystemTheme)
    return () => systemTheme.removeEventListener('change', syncSystemTheme)
  }, [])

  const activeConversation = conversations.find((conversation) => conversation.id === activeId)
  const activeMessages = messagesConversationId === activeId ? messages : []
  const conversationLoadFailed = Boolean(activeId && messagesLoadFailedForId === activeId)
  const conversationReady = Boolean(activeId) && messagesConversationId === activeId && !conversationLoadFailed
  const conversationLoading = isInitializing || Boolean(
    activeId && !conversationReady && !conversationLoadFailed && activeConversation?.messageCount !== 0,
  )
  const latestAssistant = [...activeMessages].reverse().find((message) => message.role === 'assistant')

  const filteredConversations = useMemo(() => {
    const query = filter.trim().toLowerCase()
    if (!query) return conversations
    return conversations.filter((conversation) => conversation.title.toLowerCase().includes(query))
  }, [conversations, filter])

  useEffect(() => {
    let cancelled = false

    async function initialize() {
      try {
        const [health, existing] = await Promise.all([
          requestJson<{ mode: 'demo' | 'live' | 'not-configured' }>('/api/health'),
          requestJson<Conversation[]>('/api/conversations'),
        ])
        if (cancelled) return
        setMode(health.mode)

        setConversations((current) => mergeConversations(existing, current))
        if (userNavigationRef.current) {
          setIsInitializing(false)
          return
        }

        const freshConversation = existing.find((conversation) => conversation.messageCount === 0)
        if (freshConversation) {
          setActiveId(freshConversation.id)
          setIsInitializing(false)
          return
        }

        const created = await requestJson<Conversation>('/api/conversations', {
          method: 'POST',
          body: JSON.stringify({ timeZone: browserTimeZone() }),
        })
        if (cancelled) return
        setConversations((current) => mergeConversations([created, ...existing], current))
        if (!userNavigationRef.current) setActiveId(created.id)
        setIsInitializing(false)
      } catch (initializationError) {
        if (!cancelled) {
          setError(initializationError instanceof Error ? initializationError.message : 'Could not connect to the chat server.')
          setIsInitializing(false)
        }
      }
    }

    void initialize()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!activeId) return
    let cancelled = false

    async function loadMessages() {
      setMessages([])
      setMessagesConversationId('')
      setMessagesLoadFailedForId('')
      setActivity([])
      try {
        const loaded = await requestJson<Message[]>(`/api/conversations/${activeId}/messages`)
        if (!cancelled) {
          setMessages(loaded)
          setMessagesConversationId(activeId)
        }
      } catch (loadError) {
        if (!cancelled) {
          setMessages([])
          setMessagesConversationId(activeId)
          setMessagesLoadFailedForId(activeId)
          setError(loadError instanceof Error ? loadError.message : 'Could not load this conversation.')
        }
      }
    }

    void loadMessages()
    return () => { cancelled = true }
  }, [activeId])

  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, busy, status])

  const createConversation = useCallback(async () => {
    if (busy || deletingConversationId) return
    setError('')
    try {
      const created = await requestJson<Conversation>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ timeZone: browserTimeZone() }),
      })
      userNavigationRef.current = true
      setConversations((current) => [created, ...current])
      setActiveId(created.id)
      setIsInitializing(false)
      setMobilePanel('none')
      setDraft('')
      setActivity([])
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Could not create a conversation.')
      setIsInitializing(false)
    }
  }, [busy, deletingConversationId])

  const deleteConversation = useCallback(async (conversation: Conversation) => {
    if (busy || deletingConversationId) return
    if (!window.confirm(`Delete "${conversation.title}" and all its messages? This cannot be undone.`)) return

    setError('')
    setDeletingConversationId(conversation.id)
    try {
      await requestJson<{ deleted: boolean }>(`/api/conversations/${conversation.id}`, { method: 'DELETE' })
      const remaining = conversations.filter((item) => item.id !== conversation.id)
      setConversations(remaining)

      if (activeId === conversation.id) {
        setMessages([])
        setActivity([])
        setDraft('')
        setMobilePanel('none')
        if (remaining[0]) {
          setActiveId(remaining[0].id)
        } else {
          setActiveId('')
          const created = await requestJson<Conversation>('/api/conversations', {
            method: 'POST',
            body: JSON.stringify({ timeZone: browserTimeZone() }),
          })
          setConversations([created])
          setActiveId(created.id)
        }
      }
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this conversation.')
    } finally {
      setDeletingConversationId('')
    }
  }, [activeId, busy, conversations, deletingConversationId])

  async function submitTurn(text = draft) {
    const message = text.trim()
    if (!message || !activeId || !conversationReady || busy) return

    const conversationId = activeId
    const temporaryId = crypto.randomUUID()
    const optimisticMessage: Message = {
      id: temporaryId,
      conversationId,
      role: 'user',
      content: message,
      createdAt: new Date().toISOString(),
      sources: [],
    }

    setMessages((current) => [...current, optimisticMessage])
    setDraft('')
    setBusy(true)
    setError('')
    setStatus('Connecting to your conversation history')
    setActivity([])

    try {
      const turnPath = `/api/conversations/${conversationId}/turns`
      const response = await fetch(apiUrl(turnPath), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      })

      if (!response.ok) {
        const contentType = response.headers.get('content-type')?.toLowerCase() ?? ''
        if (contentType.includes('json')) {
          const body = await response.json().catch(() => null) as { error?: string } | null
          if (body?.error) throw new Error(body.error)
        }
        throw new Error(
          `The chat API at ${apiUrl(turnPath)} returned a non-API response. Check VITE_API_BASE_URL and confirm the Node API is running.`,
        )
      }
      if (!response.headers.get('content-type')?.toLowerCase().includes('text/event-stream')) {
        throw new Error(
          `The chat API at ${apiUrl(turnPath)} did not start an event stream. Check VITE_API_BASE_URL and confirm the Node API is running.`,
        )
      }
      if (!response.body) throw new Error('The server did not start a response stream.')

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      function handleEvent(block: string) {
        let eventName = 'message'
        const dataLines: string[] = []
        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim()
          if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
        }
        if (!dataLines.length) return
        const payload = JSON.parse(dataLines.join('\n')) as {
          label?: string
          message?: string
          assistantMessage?: Message
          activity?: Activity[]
          searchCalls?: number
        }

        if (eventName === 'user_message') {
          setMessages((current) => current.map((item) => item.id === temporaryId ? payload as Message : item))
        } else if (eventName === 'status' && payload.label) {
          setStatus(payload.label)
        } else if (eventName === 'complete' && payload.assistantMessage) {
          setMessages((current) => [...current, payload.assistantMessage!])
          setActivity(payload.activity ?? [])
        } else if (eventName === 'error') {
          throw new Error(payload.message || 'The response could not be completed.')
        }
      }

      while (true) {
        const { done, value } = await reader.read()
        buffer += decoder.decode(value, { stream: !done })
        const blocks = buffer.split(/\r?\n\r?\n/)
        buffer = blocks.pop() ?? ''
        for (const block of blocks) handleEvent(block)
        if (done) break
      }

      if (buffer.trim()) handleEvent(buffer)

      const updated = await requestJson<Conversation[]>('/api/conversations')
      setConversations(updated)
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
      setStatus('')
      textareaRef.current?.focus()
    }
  }

  useEffect(() => {
    function handleShortcut(event: globalThis.KeyboardEvent) {
      if (tourOpen) return
      const target = event.target as HTMLElement | null
      const isTyping = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        void createConversation()
      } else if (event.key === '/' && !isTyping && !event.metaKey && !event.ctrlKey) {
        event.preventDefault()
        historySearchRef.current?.focus()
      }
    }

    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [busy, createConversation, tourOpen])

  function onComposerKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void submitTurn()
    }
  }

  function closeTour() {
    window.localStorage.setItem(tourStorageKey, 'true')
    setTourOpen(false)
    setTourStep(0)
    tourTriggerRef.current?.focus()
  }

  function toggleTheme() {
    const nextTheme = theme === 'dark' ? 'light' : 'dark'
    window.localStorage.setItem(themeStorageKey, nextTheme)
    setTheme(nextTheme)
  }

  function onTourKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeTour()
      return
    }

    if (event.key !== 'Tab') return

    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
    )
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (!first || !last) return

    if (event.shiftKey && (document.activeElement === first || document.activeElement === tourDialogRef.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  useEffect(() => {
    if (tourOpen) tourDialogRef.current?.focus()
  }, [tourOpen])

  const displayedActivity = busy
    ? [{ label: status || 'Getting things ready' }]
    : activity.length
      ? activity
      : latestAssistant
        ? [
            { label: `${latestAssistant.sources.length} cited source${latestAssistant.sources.length === 1 ? '' : 's'}` },
            { label: `${latestAssistant.usage?.inputTokens ?? 0} input · ${latestAssistant.usage?.outputTokens ?? 0} output tokens` },
          ]
        : []

  const usage = latestAssistant?.usage
  const totalTokens = usage ? usage.totalTokens ?? usage.inputTokens + usage.outputTokens : 0

  return (
    <div className="app-shell">
      {mobilePanel !== 'none' && <button className="mobile-backdrop" aria-label="Close panel" onClick={() => setMobilePanel('none')} />}

      <aside className={`sidebar ${mobilePanel === 'history' ? 'sidebar--mobile-open' : ''}`}>
        <a className="brand" href="#" onClick={(event) => event.preventDefault()}>
          <span className="brand-mark"><span /></span>
          <span className="brand-name">fieldnote<span className="brand-period">.</span></span>
        </a>

        <button className="new-chat-button" onClick={() => void createConversation()} disabled={busy || Boolean(deletingConversationId)}>
          <span className="plus-icon">+</span>
          <span>New conversation</span>
          <kbd>⌘ K</kbd>
        </button>

        <label className="history-search">
          <span aria-hidden="true">⌕</span>
          <input ref={historySearchRef} value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Find a conversation" />
          <kbd>/</kbd>
        </label>

        <div className="sidebar-section-label">YOUR NOTEBOOK</div>
        <nav className="conversation-list" aria-label="Conversations">
          {filteredConversations.map((conversation) => (
            <div className="conversation-row" key={conversation.id}>
              <button
                className={`conversation-link ${conversation.id === activeId ? 'conversation-link--active' : ''}`}
                disabled={busy || Boolean(deletingConversationId)}
                onClick={() => {
                  userNavigationRef.current = true
                  setError('')
                  setActivity([])
                  setActiveId(conversation.id)
                  setMobilePanel('none')
                }}
              >
                <span className="conversation-dot" />
                <span className="conversation-title">{conversation.title}</span>
                <span className="conversation-count">{conversation.messageCount > 0 ? conversation.messageCount : ''}</span>
              </button>
              <button
                className="conversation-delete"
                aria-label={`Delete ${conversation.title}`}
                title="Delete conversation"
                disabled={busy || Boolean(deletingConversationId)}
                onClick={() => void deleteConversation(conversation)}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M3 4.5h10M6 4.5v-2h4v2m2 0-.6 9H4.6L4 4.5m3 2.2v4m2-4v4" />
                </svg>
              </button>
            </div>
          ))}
          {filteredConversations.length === 0 && <p className="sidebar-empty">No conversations found.</p>}
        </nav>

        <div className="sidebar-bottom">
          <div className="connection-status">
            <span className={`status-dot status-dot--${mode}`} />
            <span>{mode === 'live' ? 'Live research ready' : mode === 'demo' ? 'Demo mode' : 'Needs API setup'}</span>
          </div>
          <div className="guide-card">
            <span className="guide-spark">✳</span>
            <div>
              <strong>A little context goes a long way.</strong>
              <p>Ask what changed, and we’ll pick up where you left off.</p>
            </div>
          </div>
          <div className="sidebar-footnote">History stays here; live prompts go to OpenRouter.</div>
        </div>
      </aside>

      <main className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu-button" onClick={() => setMobilePanel('history')} aria-label="Open conversations">☰</button>
            <span className="topbar-kicker">RESEARCH DESK</span>
            <span className="topbar-divider">/</span>
            <span className="topbar-current">{activeConversation?.title || 'New conversation'}</span>
          </div>
          <div className="topbar-right">
            <button
              ref={tourTriggerRef}
              className="tour-trigger"
              onClick={() => {
                setTourStep(0)
                setTourOpen(true)
              }}
              aria-label="Show the Fieldnote tour"
              title="How Fieldnote works"
            >
              <span aria-hidden="true">?</span><span className="tour-trigger-label">Tour</span>
            </button>
            <button
              className="theme-toggle"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              aria-pressed={theme === 'dark'}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M20.2 15.1A8.5 8.5 0 0 1 8.9 3.8 8.6 8.6 0 1 0 20.2 15.1Z" />
                </svg>
              )}
              <span className="theme-toggle-label">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <span className={`mode-pill mode-pill--${mode}`}>
              <span className="status-dot" />
              {mode === 'live' ? 'WEB SEARCH ON' : mode === 'demo' ? 'DEMO MODE' : 'SETUP NEEDED'}
            </span>
            <button className="mobile-menu-button usage-menu-button" onClick={() => setMobilePanel('usage')} aria-label="Open activity and usage">◷</button>
          </div>
        </header>

        <div className="transcript" ref={transcriptRef}>
          {conversationLoading ? (
            <section className="message-list" role="status">
              <div className="working-row">
                <span className="working-mark"><i /><i /><i /></span>
                <div><strong>{isInitializing ? 'Opening Fieldnote' : 'Opening conversation'}</strong><span> Loading your saved messages.</span></div>
              </div>
            </section>
          ) : conversationLoadFailed ? (
            <section className="message-list" role="alert">
              <div className="working-row">
                <span className="working-mark"><i /><i /><i /></span>
                <div><strong>Could not load this conversation.</strong><span> Check your connection and try again later.</span></div>
              </div>
            </section>
          ) : activeMessages.length === 0 && !busy && (!activeId || activeConversation?.messageCount === 0) ? (
            <section className="welcome">
              <div className="welcome-overline"><span className="overline-line" /> A RESEARCH ASSISTANT WITH A MEMORY</div>
              <h1>Good questions<br />deserve <em>follow-through.</em></h1>
              <p className="welcome-copy">
                Pick up an old thread, check what’s changed, or start somewhere new.
                I’ll keep the useful context close.
              </p>
              <div className="starter-grid">
                {starters.map((starter, index) => (
                  <button className="starter-card" key={starter.title} disabled={!conversationReady} onClick={() => void submitTurn(starter.prompt)}>
                    <span className={`starter-icon starter-icon--${index}`}>{starter.icon}</span>
                    <span className="starter-title">{starter.title}</span>
                    <span className="starter-prompt">{starter.prompt}</span>
                    <span className="starter-arrow">↗</span>
                  </button>
                ))}
              </div>
              <div className="welcome-note"><span>✳</span> History answers come from your chats. Current facts get web citations.</div>
            </section>
          ) : (
            <section className="message-list" aria-live="polite">
              {activeMessages.map((message) => (
                <article className={`message message--${message.role}`} key={message.id}>
                  {message.role === 'assistant' && (
                    <div className="assistant-avatar" aria-hidden="true"><span className="brand-mark"><span /></span></div>
                  )}
                  <div className="message-body">
                    <div className="message-meta">
                      <strong>{message.role === 'user' ? 'You' : 'Fieldnote'}</strong>
                      <time>{formatTime(message.createdAt)}</time>
                      {message.demo && <span className="demo-label">DEMO</span>}
                    </div>
                    <div className="message-content">
                      {message.role === 'assistant' ? (
                        <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
                          a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>,
                        }}>
                          {message.content}
                        </ReactMarkdown>
                      ) : message.content}
                    </div>
                    {message.sources.length > 0 && (
                      <div className="source-list">
                        <div className="source-list-heading"><span /> SOURCES CHECKED</div>
                        <div className="source-chips">
                          {message.sources.map((source, index) => (
                            <a className="source-chip" href={source.url} target="_blank" rel="noreferrer" key={`${source.url}-${index}`}>
                              <span className="source-number">{String(source.citationNumber ?? index + 1).padStart(2, '0')}</span>
                              <span className="source-chip-title">{source.title}</span>
                              <span className="source-host">{sourceHost(source.url)}</span>
                              <span className="source-open">↗</span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              ))}
              {busy && (
                <div className="working-row">
                  <span className="working-mark"><i /><i /><i /></span>
                  <div><strong>{status || 'Working on it'}</strong><span> A moment while I get the useful bits together.</span></div>
                </div>
              )}
              <div className="transcript-end" />
            </section>
          )}
        </div>

        {error && <div className="error-banner" role="alert"><span>!</span>{error}<button onClick={() => setError('')} aria-label="Dismiss error">×</button></div>}

        <footer className="composer-wrap">
          <form className="composer" onSubmit={(event) => { event.preventDefault(); void submitTurn() }}>
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onComposerKeyDown}
              placeholder="Ask a question, or pick up an old thread…"
              rows={2}
              maxLength={4000}
              disabled={busy || !conversationReady}
              aria-label="Message"
            />
            <div className="composer-bottom">
              <div className="composer-hints">
                <span className="web-tool-hint"><span className="tiny-orbit">↗</span> Web search when it matters</span>
                <span className="keyboard-hint"><kbd>Enter</kbd> to send <span>·</span> <kbd>Shift + Enter</kbd> for a new line</span>
              </div>
              <button className="send-button" type="submit" disabled={!draft.trim() || busy || !conversationReady} aria-label="Send message">
                <span>{busy ? '…' : 'Send'}</span><b>↑</b>
              </button>
            </div>
          </form>
          <div className="composer-disclaimer">Fieldnote can get things wrong. Check important details against the sources.</div>
        </footer>
      </main>

      <aside className={`inspector ${mobilePanel === 'usage' ? 'inspector--mobile-open' : ''}`}>
        <div className="inspector-heading">
          <div><span className="inspector-eyebrow">TRANSPARENCY</span><h2>Activity &amp; usage</h2></div>
          <span className="inspector-live"><i /> {busy ? 'WORKING' : 'READY'}</span>
        </div>
        <div className="inspector-scroll">
          <section className="activity-section">
            <div className="section-caption">THIS TURN</div>
            {displayedActivity.length ? (
              <ol className="activity-list">
                {displayedActivity.map((item, index) => (
                  <li className={busy && index === displayedActivity.length - 1 ? 'activity-item activity-item--current' : 'activity-item'} key={`${item.label}-${index}`}>
                    <span className="activity-check">{busy && index === displayedActivity.length - 1 ? <i /> : '✓'}</span>
                    <span>{item.label}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="activity-empty">
                <span className="empty-orbit">↗</span>
                <p>Your research trail will show up here.</p>
                <small>We’ll show the work, not private chain-of-thought.</small>
              </div>
            )}
          </section>

          <section className="usage-card">
            <div className="usage-card-head"><span className="section-caption">TOKEN METER</span><span className="usage-live-dot" /></div>
            {usage ? (
              <>
                <div className="usage-total">{formatCount(totalTokens)}<span> tokens</span></div>
                <div className="usage-bar" aria-label={`${usage.inputTokens} input and ${usage.outputTokens} output tokens`}>
                  <span className="usage-bar-input" style={{ flexGrow: Math.max(usage.inputTokens, 1) }} />
                  <span className="usage-bar-output" style={{ flexGrow: Math.max(usage.outputTokens, 1) }} />
                </div>
                <div className="usage-legend">
                  <span><i className="legend-input" />Input <b>{formatCount(usage.inputTokens)}</b></span>
                  <span><i className="legend-output" />Output <b>{formatCount(usage.outputTokens)}</b></span>
                </div>
                <div className="usage-cache">
                  <span>Cached input · subset of input</span>
                  <b>{usage.cachedInputTokens == null ? '—' : formatCount(usage.cachedInputTokens)}</b>
                </div>
                <div className="usage-cache">
                  <span>Reasoning · subset of output</span>
                  <b>{usage.reasoningTokens == null ? '—' : formatCount(usage.reasoningTokens)}</b>
                </div>
                {usage.estimated && <div className="estimated-note">Approximate demo estimate · live token counts require API keys</div>}
                {latestAssistant?.demo && <div className="estimated-note">Demo replies do not call the model or web search.</div>}
              </>
            ) : (
              <div className="usage-empty">
                <strong>—</strong>
                <span>Token use appears after your first reply.</span>
              </div>
            )}
            <div className="usage-footnote">
              {usage?.estimated
                ? 'Demo counts are rough estimates. Tavily search credits are separate.'
                : 'OpenRouter reports model tokens. Tavily search credits are separate.'}
            </div>
            <details className="usage-explainer">
              <summary>What is included?</summary>
              <p>
                Input covers instructions, your prompt, selected chat history, and retrieved web excerpts.
                Output includes the answer and any provider-reported reasoning. Cached input is part of
                input; reasoning is part of output. A dash means OpenRouter did not report that breakdown.
                Retries count toward the total. Tavily searches use separate credits, not model tokens.
              </p>
            </details>
          </section>

          <section className="research-card">
            <span className="research-card-icon">⌕</span>
            <div className="section-caption">ONE TOOL, ON PURPOSE</div>
            <p>Web search is the only tool. It’s used for fresh facts, not every message.</p>
            {latestAssistant && <div className="research-card-stat"><span>Search requests this answer</span><b>{latestAssistant.searchCalls ?? 0}</b></div>}
          </section>

          <div className="local-note">
            <span className="lock-icon">⌑</span>
            <p>History is stored locally. Live prompts and selected history go to OpenRouter; contextual search queries go to Tavily. Free providers may have separate data policies. Avoid sensitive information.</p>
          </div>
        </div>
        <div className="inspector-footer">
          <span className="status-dot status-dot--live" />
          <span>{mode === 'live' ? 'Model connected' : mode === 'demo' ? 'Safe to explore in demo' : 'Add API key to go live'}</span>
          <span className="inspector-build">v0.1</span>
        </div>
      </aside>

      <div className="mobile-tabs">
        <button onClick={() => setMobilePanel('history')}>☰ <span>Chats</span></button>
        <button onClick={() => setMobilePanel('none')}><span className="mobile-brand-dot" /> <span>Chat</span></button>
        <button onClick={() => setMobilePanel('usage')}>◷ <span>Activity</span></button>
      </div>

      {tourOpen && (
        <div className="tour-backdrop">
          <section
            ref={tourDialogRef}
            className="tour-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tour-title"
            aria-describedby="tour-description"
            tabIndex={-1}
            onKeyDown={onTourKeyDown}
          >
            <div className="tour-header">
              <div className="tour-brand"><span className="brand-mark"><span /></span> fieldnote<span>.</span></div>
              <span className="tour-count">{tourStep + 1} / {tourSteps.length}</span>
            </div>
            <div className="tour-icon" aria-hidden="true">{tourSteps[tourStep].icon}</div>
            <div className="tour-kicker">A QUICK TOUR</div>
            <h2 id="tour-title">{tourSteps[tourStep].title}</h2>
            <p id="tour-description">{tourSteps[tourStep].description}</p>
            <div
              className="tour-progress"
              role="progressbar"
              aria-label="Tour progress"
              aria-valuemin={1}
              aria-valuemax={tourSteps.length}
              aria-valuenow={tourStep + 1}
            >
              {tourSteps.map((step, index) => (
                <span className={index <= tourStep ? 'tour-progress-step tour-progress-step--active' : 'tour-progress-step'} key={step.title} />
              ))}
            </div>
            <div className="tour-actions">
              <button className="tour-skip" onClick={closeTour}>Skip tour</button>
              <div>
                <button
                  className="tour-back-button"
                  onClick={() => setTourStep((current) => Math.max(0, current - 1))}
                  disabled={tourStep === 0}
                >
                  Back
                </button>
                <button
                  className="tour-next-button"
                  onClick={() => {
                    if (tourStep === tourSteps.length - 1) closeTour()
                    else setTourStep((current) => current + 1)
                  }}
                >
                  {tourStep === tourSteps.length - 1 ? 'Start chatting' : 'Next'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default App
