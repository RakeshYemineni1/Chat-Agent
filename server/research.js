import { randomUUID } from 'node:crypto'

const SEARCH_SNIPPET_MAX_CHARS = 800
const HISTORY_MESSAGE_MAX_CHARS = 500

const freshnessRequestPattern = /\b(today|currently|current|latest|recent(?:ly)?|now|changed|change|still correct|since|shipped|released|new feature|this week|this month)\b/i
const webResearchRequestPattern = /\b(search|look up|find me|recommend|suggest|list|top|best|popular|trending|starred|charts?|billboard|rankings?)\b/i
const historyReferencePattern = /\b(history|previous|earlier|last time|yesterday|what did i ask|our conversation)\b/i
const conversationSummaryPattern = /\b(?:summari[sz]e|summary|recap|overview)\b.{0,80}\b(?:conversations?|chats?|discussions?)\b|\bwhat have (?:we|i) (?:discussed|talked about)\b/i
const pendingSearchPattern = /\b(?:i(?:'|’)ll|i will|i can|let me)(?:\s+\w+){0,3}\s+search\b|\bsearching\b|\bshare\b.{0,120}\b(?:genre|platform|style|language|framework|use case)\b/i
const historyStopWords = new Set([
  'what', 'when', 'where', 'which', 'have', 'with', 'from', 'then', 'them', 'since', 'about',
  'are', 'the', 'can', 'you', 'some', 'tell', 'did', 'any', 'will', 'would', 'could', 'has',
  'was', 'were', 'for', 'and', 'who', 'how', 'our', 'your', 'their', 'this', 'that', 'these',
  'those', 'there', 'please', 'show', 'give', 'list',
])

async function postProviderJson(provider, url, headers, payload, fetcher, timeoutMs = 25000) {
  let response
  try {
    response = await fetcher(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (cause) {
    const error = new Error(`${provider} request failed: ${cause instanceof Error ? cause.message : 'network error'}`)
    error.provider = provider
    throw error
  }

  const rawBody = await response.text()
  let body = {}
  if (rawBody) {
    try {
      body = JSON.parse(rawBody)
    } catch {
      if (response.ok) {
        const error = new Error(`${provider} returned an invalid JSON response.`)
        error.provider = provider
        throw error
      }
    }
  }

  if (!response.ok) {
    const message = body?.error?.message ?? body?.message ?? `${provider} request failed (${response.status}).`
    const error = new Error(message)
    error.provider = provider
    error.status = response.status
    throw error
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    const error = new Error(`${provider} returned an invalid response shape.`)
    error.provider = provider
    throw error
  }

  return body
}

export function normalizeSearchResults(response) {
  const sources = []
  const seen = new Set()

  for (const result of response.results ?? []) {
    let url
    try {
      url = new URL(result.url)
    } catch {
      continue
    }
    if (!['http:', 'https:'].includes(url.protocol) || seen.has(url.href)) continue
    seen.add(url.href)
    sources.push({
      id: randomUUID(),
      title: typeof result.title === 'string' && result.title.trim()
        ? result.title.trim()
        : url.hostname,
      url: url.href,
      citationNumber: sources.length + 1,
      snippet: typeof result.content === 'string' ? result.content.trim().slice(0, SEARCH_SNIPPET_MAX_CHARS) : '',
      publishedDate: typeof result.published_date === 'string' ? result.published_date : null,
      startIndex: null,
      endIndex: null,
    })
    if (sources.length === 5) break
  }

  return sources
}

export function compactHistoryContext(history) {
  return history.map((item) => {
    const content = item.content.trim()
    const compactContent = content.length > HISTORY_MESSAGE_MAX_CHARS
      ? `${content.slice(0, HISTORY_MESSAGE_MAX_CHARS - 1).trimEnd()}…`
      : content
    return {
      role: item.role,
      content: `[${item.createdAt}] ${compactContent}`,
    }
  })
}

export function shouldIncludeRecentHistory(question) {
  const text = question.trim()
  if (/^(?:hi|hey|hello|good morning|good afternoon|good evening|thanks|thank you)[.!?, ]*$/i.test(text)) {
    return false
  }

  const wordCount = text.match(/\b[\p{L}\p{N}]+\b/gu)?.length ?? 0
  return wordCount <= 4 || /\b(?:it|they|them|this|that|these|those|there|then|again|any|more|same|ones?|first|second|last)\b/i.test(text)
}

export function isConversationSummaryRequest(message) {
  return conversationSummaryPattern.test(message)
}

export function historySearchTerms(question) {
  return [...new Set(question.match(/[\p{L}\p{N}]{3,}/gu) ?? [])]
    .filter((term) => !historyStopWords.has(term.toLowerCase()))
    .slice(0, 8)
}

export function shouldSearchWeb(message, history = []) {
  if (freshnessRequestPattern.test(message)) return true
  if (historyReferencePattern.test(message)) return false
  if (webResearchRequestPattern.test(message)) return true

  const lastAssistantMessage = [...history].reverse().find((item) => item.role === 'assistant')
  return Boolean(lastAssistantMessage && pendingSearchPattern.test(lastAssistantMessage.content))
}

export function addInlineCitations(text, sources) {
  const sourceByNumber = new Map(sources.map((source) => [source.citationNumber, source]))
  const used = new Set()
  let answer = text.replace(/\[(\d+)\](?:\(<[^>]*>\)|\([^)]*\))?/g, (marker, numberText) => {
    const number = Number(numberText)
    const source = sourceByNumber.get(number)
    if (!source) return ''
    used.add(number)
    return `[${number}](<${source.url}>)`
  }).replace(/[ \t]+([,.;!?])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim()

  if (sources.length && used.size === 0) {
    answer += `\n\nSources checked: ${sources
      .map((source) => `[${source.citationNumber}](<${source.url}>)`)
      .join(' ')}`
  }

  return answer
}

export function normalizeUsage(usage = {}) {
  const inputTokens = usage.prompt_tokens ?? usage.input_tokens ?? 0
  const outputTokens = usage.completion_tokens ?? usage.output_tokens ?? 0
  const reasoningTokens = usage.completion_tokens_details?.reasoning_tokens
    ?? usage.output_tokens_details?.reasoning_tokens
  const cachedInputTokens = usage.prompt_tokens_details?.cached_tokens
    ?? usage.input_tokens_details?.cached_tokens
  return {
    inputTokens,
    outputTokens,
    reasoningTokens: reasoningTokens ?? null,
    cachedInputTokens: cachedInputTokens ?? null,
    totalTokens: usage.total_tokens ?? usage.totalTokens ?? inputTokens + outputTokens,
    estimated: false,
  }
}

function sumUsage(responses) {
  const usages = responses.map((response) => normalizeUsage(response.usage))
  const sum = (key) => usages.reduce((total, item) => total + (item[key] ?? 0), 0)
  const sumReported = (key) => usages.every((item) => item[key] !== null)
    ? sum(key)
    : null
  return {
    inputTokens: sum('inputTokens'),
    outputTokens: sum('outputTokens'),
    reasoningTokens: sumReported('reasoningTokens'),
    cachedInputTokens: sumReported('cachedInputTokens'),
    totalTokens: sum('totalTokens'),
    estimated: false,
  }
}

export async function searchTavily(apiKey, query, fetcher = fetch) {
  const response = await postProviderJson(
    'tavily',
    'https://api.tavily.com/search',
    { 'Content-Type': 'application/json' },
    {
      api_key: apiKey,
      query,
      search_depth: 'basic',
      max_results: 5,
      chunks_per_source: 1,
      include_published_date: true,
    },
    fetcher,
  )
  return normalizeSearchResults(response)
}

function extractOpenRouterText(response) {
  if (typeof response.output_text === 'string' && response.output_text.trim()) {
    return response.output_text
  }

  const outputText = (response.output ?? [])
    .filter((item) => item.type === 'message')
    .flatMap((item) => item.content ?? [])
    .filter((item) => (
      item.type === 'output_text'
      || (item.type !== 'reasoning_text' && typeof item.text === 'string')
      || (item.type === 'refusal' && typeof item.refusal === 'string')
    ))
    .map((item) => item.text ?? item.refusal ?? '')
    .join('')
  if (outputText.trim()) return outputText

  const completionText = response.choices?.[0]?.message?.content
  if (typeof completionText === 'string') return completionText
  if (Array.isArray(completionText)) {
    return completionText
      .filter((item) => item.type === 'text' && typeof item.text === 'string')
      .map((item) => item.text)
      .join('')
  }
  return ''
}

export async function requestOpenRouter({ apiKey, model, instructions, input }, fetcher = fetch) {
  const responses = []
  const outputBudgets = [1600, 2400]
  for (let attempt = 0; attempt < outputBudgets.length; attempt += 1) {
    const response = await postProviderJson(
      'openrouter',
      'https://openrouter.ai/api/v1/responses',
      {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'http://localhost:5173',
        'X-OpenRouter-Title': 'Fieldnote',
      },
      {
        model,
        instructions,
        input,
        reasoning: { effort: 'low' },
        max_output_tokens: outputBudgets[attempt],
      },
      fetcher,
      60000,
    )
    responses.push(response)
    const text = extractOpenRouterText(response)
    const exhaustedOutputBudget = response.status === 'incomplete'
      && response.incomplete_details?.reason === 'max_output_tokens'
    if (exhaustedOutputBudget && attempt === 0) continue

    if (text.trim()) {
      return { text, usage: sumUsage(responses), model: response.model ?? model }
    }

    const error = new Error('OpenRouter returned a response without final answer text.')
    error.provider = 'openrouter'
    error.status = 502
    error.diagnostic = {
      requestId: response.id ?? null,
      model: response.model ?? model,
      status: response.status ?? null,
      incompleteReason: response.incomplete_details?.reason ?? null,
      outputTypes: (response.output ?? []).map((item) => item.type),
      usage: sumUsage(responses),
    }
    throw error
  }
}

export function publicProviderError(error) {
  const provider = error?.provider
  const status = error?.status
  if (provider === 'tavily') {
    if (status === 401 || status === 403) {
      return 'Tavily rejected its API key. Check TAVILY_API_KEY in .env.'
    }
    if (status === 402 || status === 429 || status === 432) {
      return 'Tavily search quota or rate limit reached. Check the Tavily usage dashboard.'
    }
    return 'Tavily web search failed. Check the server log and try again.'
  }
  if (provider === 'openrouter') {
    if (status === 401 || status === 403) {
      return 'OpenRouter rejected its API key. Check OPENROUTER_API_KEY in .env.'
    }
    if (status === 402 || status === 429) {
      return 'OpenRouter free-model quota or rate limit reached. Check your OpenRouter limits.'
    }
    if (status === 502) {
      return 'OpenRouter returned no final answer. Check the server log for response details; if it continues, try a different available free model.'
    }
    if (/timed out|timeout|aborted/i.test(error?.message ?? '')) {
      return 'The OpenRouter free model took too long to respond. Try again or choose a faster free model in OPENROUTER_MODEL.'
    }
    return 'OpenRouter could not complete the response. Check the server log and try again.'
  }
  return 'The response could not be completed. Check the server log and try again.'
}
