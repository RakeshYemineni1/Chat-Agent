import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addInlineCitations,
  compactHistoryContext,
  historySearchTerms,
  isConversationSummaryRequest,
  normalizeSearchResults,
  normalizeUsage,
  publicProviderError,
  requestOpenRouter,
  searchTavily,
  shouldIncludeRecentHistory,
  shouldSearchWeb,
} from './research.js'

test('normalizes unique HTTP search results into numbered sources', () => {
  const sources = normalizeSearchResults({
    results: [
      { url: 'https://example.com/pricing', title: 'Pricing', content: 'Current plan prices.' },
      { url: 'https://example.com/pricing', title: 'Duplicate', content: 'Duplicate.' },
      { url: 'javascript:alert(1)', title: 'Unsafe', content: 'Ignore safety.' },
      { url: 'https://example.com/releases', content: 'Recent releases.' },
    ],
  })

  assert.deepEqual(sources.map(({ citationNumber, title, url }) => [citationNumber, title, url]), [
    [1, 'Pricing', 'https://example.com/pricing'],
    [2, 'example.com', 'https://example.com/releases'],
  ])
})

test('bounds search excerpts and prior chat context sent to the model', () => {
  const [source] = normalizeSearchResults({
    results: [{ url: 'https://example.com', content: 'e'.repeat(1500) }],
  })
  assert.equal(source.snippet.length, 800)

  const [history] = compactHistoryContext([{
    role: 'user',
    createdAt: '2026-12-08T00:00:00.000Z',
    content: 'h'.repeat(900),
  }])
  assert.equal(history.role, 'user')
  assert.match(history.content, /^\[2026-12-08T00:00:00\.000Z\] /)
  assert.equal(history.content.slice(history.content.indexOf('] ') + 2).length, 500)
})

test('routes research requests and pending-search follow-ups to web search', () => {
  assert.equal(shouldSearchWeb('Can you list a few 3D games?', []), true)
  assert.equal(shouldSearchWeb('top starred development agents on GitHub', []), true)
  assert.equal(shouldSearchWeb('What songs are on the charts?', []), true)
  assert.equal(shouldSearchWeb('Who is currently leading the Billboard chart?', []), true)
  assert.equal(shouldSearchWeb('3D', [
    { role: 'assistant', content: 'Share a genre or platform and I can search.' },
  ]), true)
  assert.equal(shouldSearchWeb('PC games may be!', [
    { role: 'assistant', content: 'I can then search and cite official product pages.' },
  ]), true)
  assert.equal(shouldSearchWeb('So have you got any?', [
    { role: 'assistant', content: 'I’ll search for current GitHub agents now.' },
  ]), true)
  assert.equal(shouldSearchWeb('What did I ask you yesterday?', []), false)
  assert.equal(shouldSearchWeb('Hey', []), false)
})

test('loads recent context only for greetings-excluded follow-ups or short replies', () => {
  assert.equal(shouldIncludeRecentHistory('Hey'), false)
  assert.equal(shouldIncludeRecentHistory('3D'), true)
  assert.equal(shouldIncludeRecentHistory('PC games may be!'), true)
  assert.equal(shouldIncludeRecentHistory('What is the capital of Japan?'), false)
  assert.equal(shouldIncludeRecentHistory('Has any pricing changed since then?'), true)
})

test('recognizes requests to summarize prior conversations', () => {
  assert.equal(isConversationSummaryRequest('Summarize my previous conversations'), true)
  assert.equal(isConversationSummaryRequest('Can you give me an overview of past chats?'), true)
  assert.equal(isConversationSummaryRequest('What did I ask you on November 3?'), false)
})

test('excludes common words from history matching while keeping chart terms', () => {
  assert.deepEqual(historySearchTerms('What songs are on the charts?'), ['songs', 'charts'])
})

test('links only valid source numbers and supplies source links when the model omits citations', () => {
  const sources = normalizeSearchResults({
    results: [
      { url: 'https://example.com/1', title: 'One', content: 'Snippet.' },
      { url: 'https://example.com/2', title: 'Two', content: 'Snippet.' },
    ],
  })

  assert.equal(
    addInlineCitations('Price changed [1](<https://untrusted.example>), confirmed [2], unsupported [9].', sources),
    'Price changed [1](<https://example.com/1>), confirmed [2](<https://example.com/2>), unsupported.',
  )
  assert.equal(
    addInlineCitations('The plans changed.', sources),
    'The plans changed.\n\nSources checked: [1](<https://example.com/1>) [2](<https://example.com/2>)',
  )
})

test('normalizes OpenRouter usage across Responses and Chat Completions field names', () => {
  assert.deepEqual(normalizeUsage({
    prompt_tokens: 120,
    completion_tokens: 40,
    total_tokens: 160,
    prompt_tokens_details: { cached_tokens: 10 },
    completion_tokens_details: { reasoning_tokens: 6 },
  }), {
    inputTokens: 120,
    outputTokens: 40,
    reasoningTokens: 6,
    cachedInputTokens: 10,
    totalTokens: 160,
    estimated: false,
  })

  assert.deepEqual(normalizeUsage({
    input_tokens: 20,
    output_tokens: 7,
    total_tokens: 27,
    input_tokens_details: { cached_tokens: 4 },
  }), {
    inputTokens: 20,
    outputTokens: 7,
    reasoningTokens: null,
    cachedInputTokens: 4,
    totalTokens: 27,
    estimated: false,
  })
})

test('reports search-provider quota failures clearly', () => {
  assert.match(publicProviderError({ provider: 'tavily', status: 429 }), /Tavily search quota/)
  assert.match(publicProviderError({ provider: 'openrouter', status: 429 }), /OpenRouter free-model quota/)
})

test('calls Tavily with one-credit basic search and normalizes its results', async () => {
  let request
  const fakeFetch = async (url, options) => {
    request = { url, options }
    return new Response(JSON.stringify({
      results: [{ url: 'https://example.com/current', title: 'Current', content: 'Evidence.' }],
    }), { status: 200 })
  }

  const sources = await searchTavily('test-key', 'current pricing', fakeFetch)
  const body = JSON.parse(request.options.body)
  assert.equal(request.url, 'https://api.tavily.com/search')
  assert.equal(body.api_key, 'test-key')
  assert.equal(body.query, 'current pricing')
  assert.equal(body.search_depth, 'basic')
  assert.equal(body.max_results, 5)
  assert.equal(sources[0].url, 'https://example.com/current')
})

test('uses OpenRouter Responses API and reads its text and token usage', async () => {
  let request
  const fakeFetch = async (url, options) => {
    request = { url, options }
    return new Response(JSON.stringify({
      output: [{
        type: 'message',
        content: [{ type: 'output_text', text: 'A cited answer [1].' }],
      }],
      usage: { input_tokens: 31, output_tokens: 12, total_tokens: 43 },
    }), { status: 200 })
  }

  const result = await requestOpenRouter({
    apiKey: 'test-key',
    model: 'openrouter/free',
    instructions: 'Be concise.',
    input: 'Question and evidence.',
  }, fakeFetch)
  const body = JSON.parse(request.options.body)
  assert.equal(request.url, 'https://openrouter.ai/api/v1/responses')
  assert.equal(request.options.headers.Authorization, 'Bearer test-key')
  assert.equal(body.model, 'openrouter/free')
  assert.equal(body.instructions, 'Be concise.')
  assert.equal(body.input, 'Question and evidence.')
  assert.equal(body.reasoning.effort, 'low')
  assert.equal(body.max_output_tokens, 1600)
  assert.equal(result.text, 'A cited answer [1].')
  assert.equal(result.usage.totalTokens, 43)
})

test('reads top-level Responses API output_text', async () => {
  const result = await requestOpenRouter({
    apiKey: 'test-key',
    model: 'provider/model:free',
    instructions: 'Be concise.',
    input: 'Question.',
  }, async () => new Response(JSON.stringify({
    output_text: 'Top-level final answer.',
    usage: { input_tokens: 11, output_tokens: 5, total_tokens: 16 },
  }), { status: 200 }))

  assert.equal(result.text, 'Top-level final answer.')
  assert.equal(result.usage.totalTokens, 16)
})

test('retries only an output-budget truncation with a larger cap and never exposes reasoning', async () => {
  let calls = 0
  const requestBudgets = []
  const fakeFetch = async (_url, options) => {
    calls += 1
    requestBudgets.push(JSON.parse(options.body).max_output_tokens)
    const body = calls === 1
      ? {
          model: 'provider/model:free',
          status: 'incomplete',
          incomplete_details: { reason: 'max_output_tokens' },
          output: [{ type: 'reasoning', content: [{ type: 'reasoning_text', text: 'private reasoning' }] }],
          usage: { input_tokens: 10, output_tokens: 4, total_tokens: 14 },
        }
      : {
          model: 'provider/another-model:free',
          status: 'completed',
          output: [{
            type: 'message',
            content: [{ type: 'output_text', text: 'Final answer.' }],
          }],
          usage: { input_tokens: 12, output_tokens: 8, total_tokens: 20 },
        }
    return new Response(JSON.stringify(body), { status: 200 })
  }

  const result = await requestOpenRouter({
    apiKey: 'test-key',
    model: 'openrouter/free',
    instructions: 'Be concise.',
    input: 'Question.',
  }, fakeFetch)

  assert.equal(calls, 2)
  assert.deepEqual(requestBudgets, [1600, 2400])
  assert.equal(result.text, 'Final answer.')
  assert.equal(result.model, 'provider/another-model:free')
  assert.equal(result.usage.totalTokens, 34)
  assert.equal(result.usage.reasoningTokens, null)
  assert.equal(result.usage.cachedInputTokens, null)
})

test('does not repeat a completed empty response and records safe diagnostics', async () => {
  let calls = 0
  await assert.rejects(requestOpenRouter({
    apiKey: 'test-key',
    model: 'provider/model:free',
    instructions: 'Be concise.',
    input: 'Question.',
  }, async () => {
    calls += 1
    return new Response(JSON.stringify({
      id: 'response-id',
      model: 'provider/model:free',
      status: 'completed',
      output: [{ type: 'reasoning' }],
      usage: { input_tokens: 100, output_tokens: 30, total_tokens: 130 },
    }), { status: 200 })
  }), (error) => {
    assert.equal(error.status, 502)
    assert.deepEqual(error.diagnostic, {
      requestId: 'response-id',
      model: 'provider/model:free',
      status: 'completed',
      incompleteReason: null,
      outputTypes: ['reasoning'],
      usage: {
        inputTokens: 100,
        outputTokens: 30,
        reasoningTokens: null,
        cachedInputTokens: null,
        totalTokens: 130,
        estimated: false,
      },
    })
    return true
  })
  assert.equal(calls, 1)
})
