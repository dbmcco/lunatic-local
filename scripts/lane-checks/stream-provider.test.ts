// The provider's Forbids, tried from the caller's side: a destination other than the test port, a redirect followed,
// an empty success, an abort mistaken for an answer, and the answer itself kept anywhere but in the return value.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { streamProvider, loadTessera, tesseraRoot, TEST_CHAT, type Fetch } from './stream-provider.ts'

const enc = new TextEncoder()
const line = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`
const delta = (content: string) => line({ choices: [{ delta: { content } }] })
const usageLine = (input: number, output: number, cached?: number) =>
  line({
    choices: [],
    usage: {
      prompt_tokens: input,
      completion_tokens: output,
      ...(cached === undefined ? {} : { prompt_tokens_details: { cached_tokens: cached } }),
    },
  })
const DONE = 'data: [DONE]\n\n'
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

// An SSE answer, delivered in parts with optional delays. Not a network: the test calls `ask` and this answers.
function sse(parts: string[], o: { status?: number; delays?: number[]; never?: boolean } = {}) {
  return new Response(
    new ReadableStream({
      async start(c) {
        if (o.never || (o.status && o.status !== 200)) return
        for (let i = 0; i < parts.length; i++) {
          const delay = o.delays?.[i]
          if (delay) await new Promise((r) => setTimeout(r, delay))
          c.enqueue(enc.encode(parts[i]))
        }
        c.close()
      },
    }),
    { status: o.status ?? 200 },
  )
}

const askOf = (text = 'hi', max_tokens = 16) => ({ messages: [{ role: 'user' as const, content: text }], max_tokens })

test('an error after partial content or a whitespace-only answer is not a success', async () => {
  for (const parts of [[delta('partial'), line({ error: { message: 'failure' } }), DONE], [delta('   '), DONE]]) {
    const p = streamProvider({ owner: 'sample', fetch: async () => new Response(parts.join('')) })
    await assert.rejects(p.provider.ask('test', askOf(), new AbortController().signal))
    assert.equal(p.calls[0].digest, null)
  }
})

test('refuses any destination but the fixed loopback test port', () => {
  for (const endpoint of [
    'http://127.0.0.1:8099/v1/chat/completions',
    'http://localhost:18099/v1/chat/completions',
    'https://127.0.0.1:18099/v1/chat/completions',
    'http://127.0.0.1:18099/v1/responses',
  ])
    assert.throws(() => streamProvider({ owner: 'chat-a', endpoint }), (e: any) => e.code === 'unsafe_destination', endpoint)
  assert.throws(() => streamProvider({ owner: '' }), (e: any) => e.code === 'bad_owner')
})

test('sends the owner, the model, the cap and an SSE request, and never follows a redirect', async () => {
  let seen: { url: string; init: RequestInit } | null = null
  const fetch: Fetch = async (url, init) => {
    seen = { url, init }
    return sse([delta('Hello'), usageLine(12, 2, 7), DONE])
  }
  const { provider } = streamProvider({ owner: 'chat-a', fetch })
  const { text } = await provider.ask('lane-test', askOf('hi', 96), new AbortController().signal)
  assert.equal(text, 'Hello')
  assert.equal(seen!.url, TEST_CHAT)
  assert.equal(seen!.init.redirect, 'manual')
  const headers = seen!.init.headers as Record<string, string>
  assert.equal(headers['x-gw-agent'], 'chat-a')
  const body = JSON.parse(String(seen!.init.body))
  assert.equal(body.model, 'lane-test')
  assert.equal(body.max_tokens, 96)
  assert.equal(body.temperature, 0)
  assert.equal(body.reasoning_effort, 'none')
  assert.equal(body.stream, true)
  assert.deepEqual(body.stream_options, { include_usage: true })
  assert.deepEqual(body.messages, askOf('hi', 96).messages)
})

test('records first content, the longest gap and cache usage beside the call, and keeps no answer text', async () => {
  const fetch: Fetch = async () => sse([delta('Hel'), delta('lo'), usageLine(12, 2, 7), DONE], { delays: [0, 20, 0, 0] })
  const { provider, calls } = streamProvider({ owner: 'chat-a', fetch })
  const reply: any = await provider.ask('lane-test', askOf(), new AbortController().signal)
  assert.equal(reply.text, 'Hello')
  assert.deepEqual(reply.usage, { input: 12, output: 2 })
  const rec = calls[0]
  assert.deepEqual(rec.usage, { input: 12, output: 2, cached: 7 })
  assert.ok(rec.firstContentAt !== null && rec.lastContentAt !== null)
  assert.ok(rec.longestGapMs !== null && rec.longestGapMs >= 15, String(rec.longestGapMs))
  assert.equal(rec.digest, sha('Hello'))
  assert.equal(rec.bytes, 5)
  assert.equal(rec.empty, false)
  assert.equal((rec as any).text, undefined)
  assert.deepEqual(rec.events.map((e) => e.kind), ['send', 'content', 'content', 'usage', 'done'])
})

test('refuses a redirect instead of following it', async () => {
  const fetch: Fetch = async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1:8099/v1/chat/completions' } })
  const { provider, calls } = streamProvider({ owner: 'chat-a', fetch })
  await assert.rejects(provider.ask('lane-test', askOf(), new AbortController().signal), (e: any) => e.code === 'redirect')
  assert.equal(calls[0].error, 'redirect')
  assert.equal(calls[0].digest, null)
})

test('refuses an HTTP failure without keeping its body', async () => {
  const fetch: Fetch = async () => new Response('secret upstream detail', { status: 500 })
  const { provider, calls } = streamProvider({ owner: 'chat-a', fetch })
  await assert.rejects(provider.ask('lane-test', askOf(), new AbortController().signal), (e: any) => e.code === 'status')
  assert.equal(calls[0].error, 'status')
  assert.ok(!JSON.stringify(calls[0]).includes('secret'))
})

test('a malformed stream is cancelled even when the server stays open', async () => {
  let cancelled = false
  const fetch: Fetch = async () => new Response(new ReadableStream({
    start(c) { c.enqueue(enc.encode(delta('partial') + 'data: not-json\n\n')) },
    cancel() { cancelled = true },
  }))
  const p = streamProvider({ owner: 'sample', fetch })
  await assert.rejects(p.provider.ask('test', askOf(), new AbortController().signal), (e: any) => e.code === 'bad_stream')
  assert.equal(cancelled, true)
  assert.equal(p.calls[0].digest, null)
})

test('a truncated answer cannot pass, even with usage and correct text', async () => {
  const fetch: Fetch = async () => sse([delta('depth += 2'), usageLine(4, 4, 0)])
  const p = streamProvider({ owner: 'editor', fetch })
  await assert.rejects(p.provider.ask('test', askOf(), new AbortController().signal), (e: any) => e.code === 'truncated')
  assert.equal(p.calls[0].digest, null)
})

test('an empty stream fails instead of counting as a fast answer', async () => {
  const fetch: Fetch = async () => sse([delta(''), usageLine(9, 0), DONE])
  const { provider, calls } = streamProvider({ owner: 'chat-a', fetch })
  await assert.rejects(provider.ask('lane-test', askOf(), new AbortController().signal), (e: any) => e.code === 'empty')
  assert.equal(calls[0].empty, true)
  assert.equal(calls[0].digest, null)
  assert.deepEqual(calls[0].usage, { input: 9, output: 0 })
})

test('an abort ends the call and is recorded as one', async () => {
  const fetch: Fetch = async () => sse([], { never: true })
  const { provider, calls } = streamProvider({ owner: 'chat-a', fetch })
  const abort = new AbortController()
  setTimeout(() => abort.abort(), 10)
  await assert.rejects(provider.ask('lane-test', askOf(), abort.signal), (e: any) => e.code === 'aborted')
  assert.equal(calls[0].aborted, true)
  assert.equal(calls[0].error, 'aborted')
})

test('a missing provider count stays unknown rather than becoming zero', async () => {
  const fetch: Fetch = async () => sse([delta('Hello'), DONE])
  const { provider, calls } = streamProvider({ owner: 'chat-a', fetch })
  const reply: any = await provider.ask('lane-test', askOf(), new AbortController().signal)
  assert.deepEqual(reply.usage, { input: undefined, output: undefined })
  assert.deepEqual(calls[0].usage, {})
})

test('Tessera’s kernel and model deliver the streamed text under a grant, and settle the meter to the count', async () => {
  const t = await loadTessera()
  const fetch: Fetch = async () => sse([delta('Hello'), usageLine(12, 2, 7), DONE])
  const { provider } = streamProvider({ owner: 'chat-a', fetch })
  const k = t.kernel()
  k.service('model', t.model({ models: { 'chat-a': { provider, id: 'lane-test', price: 2, tokens_per_byte: 1 } } }))
  const g = k.grant('model', ['chat-a'], { label: 'chat-a', meter: { units: 100_000 } })
  const { text, used } = await k.send(g, 'chat-a', askOf('hi', 16))
  assert.equal(text, 'Hello')
  assert.deepEqual(used, { input: 12, output: 2 })
  assert.equal(k.left(g).units, 100_000 - 14 * 2)
})

test('finds Tessera through TESSERA_ROOT or a sibling checkout, never a fixed home path', () => {
  const sibling = tesseraRoot({ env: {} })
  assert.ok(existsSync(join(sibling, 'kernel/cap.ts')))
  const explicit = tesseraRoot({ env: { TESSERA_ROOT: sibling } })
  assert.equal(explicit, sibling)
  assert.ok(existsSync(join(sibling, 'services/model/model.ts')))
  assert.throws(() => tesseraRoot({ env: { TESSERA_ROOT: '/nonexistent/tessera' } }), (e: any) => e.code === 'bad_tessera_root')
})
