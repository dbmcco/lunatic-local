// The runner's Forbids, tried with fakes only: an unsafe destination or redirect, an empty or wrong answer counted as
// work, a late or dropped turn hidden, a cancellation counted as completion, and any fixture or answer text kept.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildScenario,
  compareDigests,
  digestRows,
  failedTrial,
  parseCli,
  printReport,
  proveIsolated,
  runScenario,
  TEST_BASE,
  TEST_CHAT,
  type Report,
} from './mixed.ts'
import type { Fetch } from './stream-provider.ts'

const enc = new TextEncoder()
const line = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`
const delta = (content: string) => line({ choices: [{ delta: { content } }] })
const DONE = 'data: [DONE]\n\n'

function answerFor(body: any) {
  const system = String(body.messages?.[0]?.content ?? '')
  const last = String(body.messages?.at(-1)?.content ?? '')
  if (/passphrase alone/i.test(last)) return /Passphrase for this desk: (\S+?)\./.exec(system)?.[1] ?? 'no-passphrase'
  if (/replacement line/i.test(last)) return 'depth += 2'
  if (/final owner/i.test(last)) return 'Priya Raman | 2031-02-17'
  if (/decision and its reversal/i.test(last)) return 'Dana Whitfield was replaced by Priya Raman.'
  if (/water cycle/i.test(last)) return 'Evaporation, condensation, precipitation, collection. '.repeat(40)
  return 'ready'
}

// One fake model server: the isolation probe, then SSE answers derived from the request. It records bodies, never
// text. `delayFor` lets one owner hold its answer so a later turn on that owner becomes late.
function fake(o: { wrong?: boolean; empty?: boolean; exact?: boolean; delayFor?: (owner: string) => number; chunkDelayMs?: number } = {}) {
  const bodies: { owner: string; body: any; url: string }[] = []
  const fetch: Fetch = async (url, init) => {
    if (url === TEST_BASE + '/v1/models')
      return Response.json({
        object: 'list',
        data: [{ id: 'lane-test', object: 'model', owned_by: 'lunatic-local', max_model_len: 131072 }],
      })
    assert.equal(url, TEST_CHAT)
    const body = JSON.parse(String(init.body))
    const owner = String((init.headers as Record<string, string>)['x-gw-agent'])
    bodies.push({ owner, body, url })
    const delay = o.delayFor?.(owner) ?? 0
    if (delay) await new Promise((r) => setTimeout(r, delay))
    const words = o.empty ? [] : (o.wrong ? 'wrong answer' : answerFor(body)).split(' ')
    const parts = [delta(''), ...words.map((w: string, i) => delta(o.exact && i === words.length - 1 ? w : w + ' ')), line({ choices: [], usage: { prompt_tokens: 12, completion_tokens: words.length, prompt_tokens_details: { cached_tokens: 0 } } }), DONE]
    return new Response(
      new ReadableStream({
        async start(c) {
          for (const p of parts) {
            if (o.chunkDelayMs) await new Promise((r) => setTimeout(r, o.chunkDelayMs))
            c.enqueue(enc.encode(p))
          }
          c.close()
        },
      }),
      { status: 200 },
    )
  }
  return { fetch, bodies }
}

const deps = (fetch: Fetch, extra: any = {}) => ({
  fetch,
  isolation: { expectModel: 'lane-test', expectCtx: 131072 },
  options: { offsetsMs: [1, 3, 6], ...(extra.options ?? {}) },
  limits: { requestMs: 60, conditionMs: 400, ...(extra.limits ?? {}) },
})

const text = (r: Report) => JSON.stringify(r)

test('proves the isolated instance and refuses a redirect, a different model, an extra model or a foreign owner', async () => {
  const ok = fake()
  const seen = await proveIsolated(ok.fetch, { expectModel: 'lane-test', expectCtx: 131072 })
  assert.equal(seen.model, 'lane-test')
  for (const [why, fetch] of [
    ['redirect', (async () => new Response(null, { status: 307, headers: { location: 'http://127.0.0.1:8099/v1/models' } })) as Fetch],
    ['wrong model', (async () => Response.json({ data: [{ id: 'other', owned_by: 'lunatic-local', max_model_len: 131072 }] })) as Fetch],
    ['two models', (async () => Response.json({ data: [{ id: 'lane-test', owned_by: 'lunatic-local', max_model_len: 131072 }, { id: 'x', owned_by: 'lunatic-local', max_model_len: 1 }] })) as Fetch],
    ['foreign owner', (async () => Response.json({ data: [{ id: 'lane-test', owned_by: 'lunatic', max_model_len: 131072 }] })) as Fetch],
    ['wrong ctx', (async () => Response.json({ data: [{ id: 'lane-test', owned_by: 'lunatic-local', max_model_len: 8192 }] })) as Fetch],
  ] as [string, Fetch][])
    await assert.rejects(proveIsolated(fetch, { expectModel: 'lane-test', expectCtx: 131072 }), (e: any) => e.code === 'not_isolated' || e.code === 'redirect', why)
})

test('the CLI takes one condition per invocation, a named test model, and no destination', () => {
  const cli = parseCli(['--condition', 'short', '--expect-model', 'lane-test'])
  assert.equal(cli.condition, 'short')
  assert.equal(cli.edit, 'cold')
  assert.throws(() => parseCli([]), /condition/i)
  assert.throws(() => parseCli(['--condition', 'short', '--condition', 'mixed', '--expect-model', 'x']), /condition/i)
  assert.throws(() => parseCli(['--condition', 'short']), /expect-model/i)
  assert.throws(() => parseCli(['--condition', 'nope', '--expect-model', 'x']), /condition/i)
  assert.throws(() => parseCli(['--condition', 'short', '--expect-model', 'x', '--endpoint', 'http://127.0.0.1:8099']), /endpoint/i)
  assert.throws(() => parseCli(['--condition', 'short', '--expect-model', 'x', '--edit', 'tepid']), /edit/i)
})

test('the same four prefixes are warm in both controls and the mixed run; never pre-answer a turn', () => {
  for (const name of ['control', 'short', 'mixed'] as const) {
    const s = buildScenario(name)
    assert.deepEqual(s.primes.map(p => p.owner), ['chat-a', 'chat-b', 'chat-c', 'editor'])
    for (const p of s.primes) {
      const first = s.stages.flatMap(stage => stage.owners).find(o => o.owner === p.owner)!.turns[0]
      assert.deepEqual(p.messages[0], first.messages[0])
      assert.notDeepEqual(p.messages.at(-1), first.messages.at(-1))
    }
  }
})

test('source padding samples complete words, not characters from a coerced array', () => {
  const source = buildScenario('mixed', { sizes: { chats: [2000, 4000, 12000] } }).stages[0].owners[1].turns[0].messages[0].content
  const pad = source.split('Background:\n')[1].split('\n')[0].split(' ')
  assert.equal(pad.length, 2000)
  assert.ok(pad.every(word => /^[a-z]{3,}$/.test(word)))
  assert.ok(new Set(pad).size > 10)
})

test('collision replay uses each observed arrival, rejecting unknown rows', () => {
  const args = ['--condition', 'collision', '--expect-model', 'lane-test', '--row']
  for (const [i, at] of [40570, 18487, 19783, 38300].entries()) {
    const { row } = parseCli([...args, String(i + 1)])
    assert.equal(buildScenario('collision', { row }).stages[0].owners[1].turns[0].atMs, at)
  }
  assert.throws(() => parseCli([...args, '5']), /row/)
})

test('parity cannot pass with empty, unrelated or missing candidate rows', () => {
  const row = { owner: 'editor', index: 0, kind: 'edit' as const, digest: 'a'.repeat(64), bytes: 7 }
  assert.ok(compareDigests([row], []).length)
  assert.ok(compareDigests([], [row]).length)
  assert.ok(compareDigests([{ ...row, index: 1 }], [row]).length)
  assert.ok(compareDigests([row], [row, { ...row, index: 1 }]).length)
  assert.ok(compareDigests([row, { ...row, index: 1 }], [row]).length)
  assert.ok(compareDigests([row], [row, row]).length)
})

test('the model probe carries an abort deadline even before priming', async () => {
  const f = fake()
  let bounded = false
  const fetch: Fetch = async (url, init) => {
    bounded = init.signal instanceof AbortSignal
    return f.fetch(url, init)
  }
  await proveIsolated(fetch, { expectModel: 'lane-test', expectCtx: 131072 })
  assert.equal(bounded, true)
})

test('the condition deadline includes priming', async () => {
  const f = fake({ delayFor: () => 15 })
  const r = await runScenario('mixed', deps(f.fetch, { limits: { requestMs: 200, conditionMs: 9 } }))
  assert.equal(f.bodies.length, 1)
  assert.equal(r.turns.filter(t => t.missed).length, 13)
  assert.deepEqual(r.turns.filter(t => t.owner === 'editor').map(t => t.intendedMs), [1, 3, 6])
})

test('one stream that failed, or a failed parity check, cannot produce a successful trial', async () => {
  const r = await runScenario('mixed', deps(fake().fetch))
  assert.equal(failedTrial(r, null), false)
  assert.equal(failedTrial(r, ['mismatch']), true)
  assert.ok(r.owners.every(o => o.correctPerMinute === o.correct / (r.elapsedMs / 60000)))
  assert.ok(r.turns.every(t => t.uncached === 12))
  r.primes[0].correct = false
  assert.equal(failedTrial(r, null), true)
  const bad = await runScenario('mixed', deps(fake({ empty: true }).fetch))
  assert.equal(failedTrial(bad, null), true)
  assert.equal(bad.turns.find(t => t.kind === 'chat')!.readerPhase, 'unknown')
})

test('the explicit plain edit is a separate fixture with byte-exact output', () => {
  const cli = parseCli(['--condition', 'mixed', '--expect-model', 'lane-test', '--plain-edit'])
  assert.equal(cli.plainEdit, true)
  assert.throws(() => buildScenario('collision', { plainEdit: true }), /plain-edit/)
  for (const name of ['control', 'short', 'mixed'] as const) {
    const editor = (plainEdit: boolean) => buildScenario(name, { plainEdit }).stages
      .flatMap(s => s.owners).find(o => o.owner === 'editor')!.turns
    const original = editor(false)
    const plain = editor(true)
    for (const [i, t] of plain.entries()) {
      assert.deepEqual(t.messages[0], original[i].messages[0])
      assert.equal(t.messages.at(-1)!.content, original[i].messages.at(-1)!.content +
        ' Return plain text without Markdown, backticks, indentation or explanation.')
      assert.equal(t.check('depth += 2'), true)
      for (const wrong of ['\x60depth += 2\x60', 'depth += 2\n', ' depth += 2']) assert.equal(t.check(wrong), false)
    }
  }
})

test('plain and original edit controls cannot certify one another even with identical bytes', async () => {
  const r = await runScenario('short', deps(fake().fetch, { options: { plainEdit: true } }))
  assert.equal(r.plainEdit, true)
  assert.equal(failedTrial(r, null), true) // fake adds a trailing space
  const control = await runScenario('control', deps(fake({ exact: true }).fetch, { options: { plainEdit: true } }))
  const mixed = await runScenario('mixed', deps(fake({ exact: true }).fetch, { options: { plainEdit: true } }))
  assert.equal(failedTrial(control, null), false)
  assert.equal(failedTrial(mixed, compareDigests(digestRows(mixed), digestRows(control))), false)
  const plain = digestRows(mixed)
  const original = digestRows({ ...mixed, plainEdit: false })
  assert.deepEqual(compareDigests(plain, plain), [])
  assert.equal(compareDigests(plain, original).length, 3)
  assert.equal(compareDigests(original, plain).length, 3)
})

test('a correct value embedded in a contradictory or unrelated answer is not an exact fixture match', () => {
  const s = buildScenario('mixed')
  assert.equal(s.stages[0].owners[0].turns[0].check('NOT Priya Raman | 2031-02-17'), false)
  assert.equal(s.stages[0].owners[1].turns[0].check('wrong: LANE-CHAT-A-1000'), false)
})

test('control runs the five owners one at a time, with no two owners overlapping', async () => {
  const f = fake()
  const r = await runScenario('control', deps(f.fetch))
  const owners = new Set(r.turns.map((t) => t.owner))
  assert.deepEqual([...owners].sort(), ['chat-a', 'chat-b', 'chat-c', 'editor', 'reader'])
  assert.equal(r.turns.filter((t) => t.kind === 'chat').length, 9)
  assert.equal(r.turns.filter((t) => t.kind === 'edit').length, 3)
  assert.equal(r.turns.filter((t) => t.kind === 'reader').length, 1)
  assert.equal(r.turns.every((t) => t.correct === true), true)
  const span = (o: string) => {
    const ts = r.turns.filter((t) => t.owner === o)
    return [Math.min(...ts.map((t) => t.sentMs!)), Math.max(...ts.map((t) => t.sentMs! + t.doneMs!))]
  }
  const blocks = [...owners].map(span).sort((a, b) => a[0] - b[0])
  for (let i = 1; i < blocks.length; i++) assert.ok(blocks[i][0] >= blocks[i - 1][1], 'two owners shared the engine in control')
  assert.ok(r.correctPerMinute > 0)
  assert.equal(r.primes.length, 4)
})

test('declared arrival offsets survive an absolute clock crossing a power of two', async () => {
  // Subtracting the epoch after adding six milliseconds loses a bit at 256.
  // The schedule is known, not a measured timestamp.
  const r = await runScenario('mixed', { ...deps(fake().fetch), now: () => 250.001 })
  assert.deepEqual(r.turns.filter(t => t.owner === 'editor').map(t => t.intendedMs), [1, 3, 6])
})

test('mixed starts the reader at zero and each short owner at its offset', async () => {
  const f = fake()
  const r = await runScenario('mixed', deps(f.fetch))
  const reader = r.turns.filter((t) => t.kind === 'reader')
  assert.equal(reader.length, 1)
  assert.equal(reader[0].intendedMs, 0)
  assert.deepEqual(r.turns.filter((t) => t.owner === 'chat-a').map((t) => t.intendedMs), [1, 3, 6])
  assert.equal(r.turns.length, 13)
  assert.ok(r.turns.every((t) => t.firstContentMs !== null))
  assert.equal(r.turns.filter((t) => t.correct).length, 13)
})

test('a short turn that arrives while the reader is still reading is marked as overlap with the read', async () => {
  const f = fake({ delayFor: (o) => (o === 'reader' ? 40 : 0) })
  const r = await runScenario('mixed', deps(f.fetch))
  const early = r.turns.find((t) => t.owner === 'chat-a' && t.index === 0)!
  assert.equal(early.readerPhase, 'read')
  assert.equal(r.turns.find((t) => t.kind === 'reader')!.readerPhase, 'none')
})

test('a turn made late by its owner’s own earlier turn is recorded, not hidden', async () => {
  const f = fake({ delayFor: (o) => (o === 'chat-a' ? 40 : 0) })
  const r = await runScenario('short', deps(f.fetch))
  const second = r.turns.find((t) => t.owner === 'chat-a' && t.index === 1)!
  assert.ok(second.lateMs >= 20, String(second.lateMs))
  assert.equal(second.missed, false)
})

test('a turn still unsent at the deadline is counted as missed', async () => {
  const f = fake({ delayFor: () => 25 })
  const r = await runScenario('short', deps(f.fetch, { options: { offsetsMs: [1, 80, 160] }, limits: { requestMs: 20, conditionMs: 60 } }))
  assert.ok(r.turns.some((t) => t.missed), 'nothing was missed')
  assert.ok(r.turns.every((t) => t.missed || t.aborted || t.error !== null))
})

test('a condition timeout cannot pass as the requested cancellation', async () => {
  const f = fake({ delayFor: () => 65 })
  const r = await runScenario('cancel', deps(f.fetch, {
    options: { cancelAtMs: 250 }, limits: { requestMs: 400, conditionMs: 20 },
  }))
  assert.equal(failedTrial(r, null), true)
  assert.equal(r.turns[0].timedOut, true)
})

test('a cancellation is a failure, never a completion', async () => {
  const f = fake({ delayFor: () => 200 })
  const r = await runScenario('cancel', deps(f.fetch, { options: { cancelAtMs: 5 }, limits: { requestMs: 400, conditionMs: 300 } }))
  const t = r.turns.find((x) => x.kind === 'reader')!
  assert.equal(t.aborted, true)
  assert.equal(failedTrial(r, null), false)
  assert.equal(failedTrial(r, ['missing reference']), true)
  assert.equal(t.correct, false)
  assert.equal(r.owners.find((o) => o.owner === 'reader')!.correct, 0)
})

test('an empty stream and a wrong answer are failures, not fast work', async () => {
  const empty = await runScenario('mixed', deps(fake({ empty: true }).fetch))
  assert.equal(empty.turns.filter((t) => t.correct).length, 0)
  assert.ok(empty.turns.every((t) => t.error === 'empty' || t.empty))
  const wrong = await runScenario('mixed', deps(fake({ wrong: true }).fetch))
  assert.equal(wrong.turns.filter((t) => t.correct).length, 0)
  assert.equal(wrong.owners.find((o) => o.owner === 'chat-a')!.correct, 0)
})

test('every request carries its owner, its cap and the fixed test destination', async () => {
  const f = fake()
  await runScenario('mixed', deps(f.fetch))
  assert.ok(f.bodies.length >= 13)
  for (const b of f.bodies) {
    assert.equal(b.url, TEST_CHAT)
    assert.ok([1, 64, 96, 128, 512].includes(b.body.max_tokens), String(b.body.max_tokens))
    assert.ok(['chat-a', 'chat-b', 'chat-c', 'editor', 'reader'].includes(b.owner))
  }
})

test('gaps and digests come from the stream, and no fixture or answer text is kept in the report', async () => {
  const f = fake({ chunkDelayMs: 8 })
  const r = await runScenario('mixed', deps(f.fetch))
  const chat = r.turns.find((t) => t.kind === 'chat')!
  assert.ok(r.turns.some((t) => (t.longestGapMs ?? 0) >= 5), 'no stream gap was recorded')
  assert.equal(typeof chat.digest, 'string')
  assert.match(chat.digest!, /^[0-9a-f]{64}$/)
  const kept = text(r)
  for (const secret of ['depth += 2', 'Priya Raman', 'Dana Whitfield', 'Passphrase for this desk', 'LANE-CHAT'])
    assert.ok(!kept.includes(secret), 'report kept ' + secret)
  printReport(r, [], () => {})
})

test('collision warms the edit prefix before the read starts and counts it apart', async () => {
  const f = fake()
  const warm = await runScenario('collision', deps(f.fetch, { options: { edit: 'warm', collisionAtMs: 30 } }))
  assert.equal(warm.primes.length, 1)
  assert.equal(warm.primes[0].kind, 'prime')
  assert.ok(warm.primes[0].doneMs !== null)
  assert.ok(warm.primedMs >= warm.primes[0].doneMs!, 'the prime did not finish before the stages')
  assert.equal(warm.turns.filter((t) => t.missed).length, 0, 'a turn was missed before its edit arrived')
  const cold = await runScenario('collision', deps(f.fetch, { options: { edit: 'cold', collisionAtMs: 30 } }))
  assert.deepEqual(cold.primes, [])
  assert.equal(cold.turns.find((t) => t.kind === 'edit')!.cached, 0)
})

test('the writer trial triggers a short turn on first content and shows output after it', async () => {
  const f = fake()
  const r = await runScenario('writer', deps(f.fetch))
  const long = r.turns.find((t) => t.kind === 'write')!
  const short = r.turns.find((t) => t.owner === 'chat-a')!
  assert.ok(short.sentMs! >= long.sentMs!)
  assert.ok(short.sentMs! <= long.sentMs! + (long.doneMs ?? 0))
  assert.equal(r.writer!.followed, true)
})

test('alone and mixed digests compare byte-for-byte without keeping the bytes', async () => {
  const a = await runScenario('collision-edit', deps(fake().fetch))
  const b = await runScenario('collision', deps(fake().fetch, { options: { collisionAtMs: 30 } }))
  assert.deepEqual(compareDigests(digestRows(b), digestRows(a)), [])
  const c = await runScenario('collision', deps(fake({ wrong: true }).fetch, { options: { collisionAtMs: 30 } }))
  assert.ok(compareDigests(digestRows(c), digestRows(a)).length > 0)
})
