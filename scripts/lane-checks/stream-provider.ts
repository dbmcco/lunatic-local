// stream-provider.ts - a test-only Tessera model provider. It streams one chat completion from the fixed loopback
// test server, records event times and the reported usage beside the call, and returns only the text and the counts.
// It refuses every other destination and every redirect, and keeps no answer text in its records.
// Tessera's kernel and model service call it; this file reads no secret and cannot reason about the request.
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const TEST_PORT = 18099
export const TEST_BASE = `http://127.0.0.1:${TEST_PORT}`
export const TEST_CHAT = `${TEST_BASE}/v1/chat/completions`

export type Role = 'system' | 'user' | 'assistant'
export type Message = { role: Role; content: string }
export type Ask = { messages: Message[]; max_tokens: number }
export type Usage = { input?: number; output?: number; cached?: number }
/** What Tessera's model service calls, structurally. */
export type Provider = { ask(id: string, req: Ask, signal: AbortSignal): Promise<{ text: unknown; usage: unknown }> }
export type Fetch = (url: string, init: RequestInit) => Promise<Response>

export type StreamEvent =
  | { kind: 'send'; at: number }
  | { kind: 'content'; at: number; bytes: number }
  | { kind: 'usage'; at: number; usage: Usage }
  | { kind: 'done'; at: number }
  | { kind: 'error'; at: number; error: string }

/** What was observed beside one call: times, counts and a digest, never the text. */
export type CallRecord = {
  owner: string
  model: string
  events: StreamEvent[]
  bytes: number
  usage: Usage
  digest: string | null
  empty: boolean
  aborted: boolean
  error: string | null
  firstContentAt: number | null
  lastContentAt: number | null
  doneAt: number | null
  longestGapMs: number | null
}

/** A refusal with a stable code, so a caller can say why it stopped without quoting a body. */
export class Refused extends Error {
  code: string
  constructor(code: string, why: string) {
    super(`${code}: ${why}`)
    this.name = 'Refused'
    this.code = code
  }
}

const utf8 = new TextEncoder()
const digestOf = (text: string) => createHash('sha256').update(text).digest('hex')
const isTessera = (dir: string) => existsSync(join(dir, 'kernel/cap.ts')) && existsSync(join(dir, 'services/model/model.ts'))

/** The Tessera checkout: TESSERA_ROOT when set, otherwise a `tessera` sibling of this file's ancestors. */
export function tesseraRoot(o: { env?: Record<string, string | undefined>; here?: string } = {}): string {
  const env = o.env ?? process.env
  const explicit = env.TESSERA_ROOT
  if (explicit) {
    if (isTessera(explicit)) return resolve(explicit)
    throw new Refused('bad_tessera_root', `TESSERA_ROOT ${explicit} has no kernel/cap.ts and services/model/model.ts`)
  }
  let dir = dirname(fileURLToPath(o.here ?? import.meta.url))
  for (;;) {
    const sibling = join(dirname(dir), 'tessera')
    if (isTessera(sibling)) return sibling
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  throw new Refused('no_tessera_root', 'Set TESSERA_ROOT to the tessera checkout, or keep it beside this repo')
}

/** Tessera's own kernel and model service, loaded from the resolved checkout. */
export async function loadTessera(o: { env?: Record<string, string | undefined> } = {}) {
  const root = tesseraRoot(o)
  const cap: any = await import(pathToFileURL(join(root, 'kernel/cap.ts')).href)
  const model: any = await import(pathToFileURL(join(root, 'services/model/model.ts')).href)
  return { root, kernel: cap.kernel, Denied: cap.Denied, model: model.model, METER: model.METER }
}

/**
 * One streaming provider per owner. `calls` holds one record for every ask, in order, so a runner can read the
 * timings of the call it just made without the answer travelling through it.
 */
export function streamProvider(o: {
  owner: string
  fetch?: Fetch
  endpoint?: string
  now?: () => number
  onFirstContent?: () => void
}): { provider: Provider; calls: CallRecord[] } {
  const owner = o.owner
  if (typeof owner !== 'string' || !owner) throw new Refused('bad_owner', 'a provider needs the owner it sends as')
  const endpoint = o.endpoint ?? TEST_CHAT
  if (endpoint !== TEST_CHAT) throw new Refused('unsafe_destination', `only ${TEST_CHAT} is allowed, not ${endpoint}`)
  const fetchImpl: Fetch = o.fetch ?? ((url, init) => globalThis.fetch(url, init))
  const now = o.now ?? (() => performance.now())
  const calls: CallRecord[] = []

  const provider: Provider = {
    async ask(id, req, signal) {
      const rec: CallRecord = {
        owner,
        model: id,
        events: [],
        bytes: 0,
        usage: {},
        digest: null,
        empty: false,
        aborted: false,
        error: null,
        firstContentAt: null,
        lastContentAt: null,
        doneAt: null,
        longestGapMs: null,
      }
      calls.push(rec)
      const fail = (code: string, why: string): never => {
        rec.error = code
        if (code === 'aborted') rec.aborted = true
        rec.events.push({ kind: 'error', at: now(), error: code })
        throw new Refused(code, why)
      }
      const body = {
        model: id,
        messages: req.messages,
        max_tokens: req.max_tokens,
        temperature: 0,
        reasoning_effort: 'none',
        stream: true,
        stream_options: { include_usage: true },
      }
      rec.events.push({ kind: 'send', at: now() })
      let res: Response
      try {
        res = await fetchImpl(endpoint, {
          method: 'POST',
          redirect: 'manual',
          signal,
          headers: {
            'content-type': 'application/json',
            accept: 'text/event-stream',
            'x-gw-agent': owner,
          },
          body: JSON.stringify(body),
        })
      } catch (e) {
        if (signal?.aborted) return fail('aborted', 'the caller ended the call before the provider answered')
        return fail('transport', `the provider could not be reached (${(e as any)?.name ?? 'error'})`)
      }
      if (signal?.aborted) return fail('aborted', 'the caller ended the call before the stream was read')
      if (res.status >= 300 && res.status < 400) return fail('redirect', `the provider redirected (${res.status}); redirects are refused`)
      if (res.url && res.url !== endpoint) return fail('redirect', 'the provider moved the answer to another address; redirects are refused')
      if (!res.ok) return fail('status', `the provider answered ${res.status}`)
      if (!res.body) return fail('no_body', 'the provider answered without a stream')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let text = ''
      let sawDone = false
      const onAbort = () => void reader.cancel().catch(() => {})
      signal?.addEventListener('abort', onAbort, { once: true })

      const readLine = (line: string) => {
        if (!line.startsWith('data:')) return
        const data = line.slice(5).trim()
        if (!data) return
        if (data === '[DONE]') {
          sawDone = true
          return
        }
        let chunk: any
        try {
          chunk = JSON.parse(data)
        } catch {
          throw new Refused('bad_stream', 'the provider sent a line that is not a chat completion chunk')
        }
        if (chunk?.error) throw new Refused('stream_error', 'the server reported a generation error')
        const at = now()
        const usage = chunk?.usage
        if (usage && typeof usage === 'object') {
          const seen: Usage = {}
          if (Number.isInteger(usage.prompt_tokens)) seen.input = usage.prompt_tokens
          if (Number.isInteger(usage.completion_tokens)) seen.output = usage.completion_tokens
          if (Number.isInteger(usage.prompt_tokens_details?.cached_tokens)) seen.cached = usage.prompt_tokens_details.cached_tokens
          rec.usage = seen
          rec.events.push({ kind: 'usage', at, usage: seen })
        }
        const choices = Array.isArray(chunk?.choices) ? chunk.choices : []
        for (const choice of choices) {
          const piece = choice?.delta?.content
          if (typeof piece !== 'string' || !piece) continue
          if (rec.firstContentAt === null) {
            rec.firstContentAt = at
            o.onFirstContent?.()
          } else if (rec.lastContentAt !== null) {
            const gap = at - rec.lastContentAt
            if (rec.longestGapMs === null || gap > rec.longestGapMs) rec.longestGapMs = gap
          }
          rec.lastContentAt = at
          text += piece
          rec.bytes += utf8.encode(piece).length
          rec.events.push({ kind: 'content', at, bytes: rec.bytes })
        }
      }

      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          for (;;) {
            const nl = buffer.indexOf('\n')
            if (nl < 0) break
            const line = buffer.slice(0, nl).replace(/\r$/, '')
            buffer = buffer.slice(nl + 1)
            try {
              readLine(line)
            } catch (e) {
              return fail((e as any)?.code ?? 'bad_stream', (e as any)?.message ?? 'the provider sent an unreadable line')
            }
            if (sawDone) break
          }
          if (sawDone) break
        }
      } catch (e) {
        if (e instanceof Refused) throw e
        if (signal?.aborted) return fail('aborted', 'the caller ended the call while the answer streamed')
        return fail('transport', `the stream ended early (${(e as any)?.name ?? 'error'})`)
      } finally {
        signal?.removeEventListener('abort', onAbort)
        // Stop the producer on parse errors too; a rejected answer must
        // not leave work running into the next measurement.
        await reader.cancel().catch(() => {})
        reader.releaseLock()
      }
      rec.doneAt = now()
      if (signal?.aborted) return fail('aborted', 'the caller ended the call while the answer streamed')
      rec.events.push({ kind: 'done', at: rec.doneAt })
      if (!sawDone) return fail('truncated', 'the stream ended without [DONE]')
      if (!text.trim()) {
        rec.empty = true
        return fail('empty', 'the stream produced no content')
      }
      rec.digest = digestOf(text)
      return { text, usage: { input: rec.usage.input, output: rec.usage.output } }
    },
  }
  return { provider, calls }
}
