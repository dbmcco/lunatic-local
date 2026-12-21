// mixed.ts - the controlled mixed-lane trial. One condition per invocation, fixed synthetic fixtures, the fixed
// loopback test server only, through Tessera's kernel and model service. It prints event times, counts and digests,
// never a prompt or an answer. See design/mixed-lane/trial.md for what each condition is for.
// One condition per invocation, for example:
//   node scripts/lane-checks/mixed.ts --condition mixed --expect-model <id> --ctx 131072
//   node scripts/lane-checks/mixed.ts --condition collision --edit cold --row 2 --expect-model <id>
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  streamProvider,
  loadTessera,
  Refused,
  TEST_BASE,
  TEST_CHAT,
  type Fetch,
  type Message,
  type Provider,
} from './stream-provider.ts'

export { TEST_BASE, TEST_CHAT }

/** 90 s per request and 180 s per condition, priming included. */
export const LIMITS = { requestMs: 90_000, conditionMs: 180_000 }
export const CAPS = { chat: 96, edit: 64, reader: 128, write: 512, prime: 1 }
/** The short owners ask at +1 s, +5 s and +9 s, in the controls at the same offsets. */
export const OFFSETS_MS = [1000, 5000, 9000]
// Only the numeric workload shape is reused. No logged prompt enters a fixture.
const collisions = readFileSync(new URL('../../design/mixed-lane/overlaps.csv', import.meta.url), 'utf8')
  .trim().split(/\r?\n/).slice(1).map(line => {
    const [, editTokens, , , , readTokens, , , atMs] = line.split(',').map(Number)
    return { editTokens, readTokens, atMs }
  })

export type Condition = 'control' | 'short' | 'mixed' | 'collision' | 'collision-edit' | 'writer' | 'cancel'
export const CONDITIONS: Condition[] = ['control', 'short', 'mixed', 'collision', 'collision-edit', 'writer', 'cancel']
export type EditMode = 'cold' | 'warm'
export type TurnKind = 'chat' | 'edit' | 'reader' | 'write' | 'prime'

export type Turn = {
  owner: string
  index: number
  kind: TurnKind
  atMs: number
  cap: number
  messages: Message[]
  check: (text: string) => boolean
}
export type OwnerPlan = { owner: string; turns: Turn[] }
export type Stage = { owners: OwnerPlan[] }
export type Scenario = {
  name: Condition
  stages: Stage[]
  primes: Turn[]
  cancelAtMs: number | null
  trigger: { owner: string; turn: Turn } | null
}
export type ScenarioOptions = {
  offsetsMs?: number[]
  row?: number
  collisionAtMs?: number
  cancelAtMs?: number
  edit?: EditMode
  plainEdit?: boolean
  sizes?: Partial<{ chats: number[]; edit: number; reader: number; collisionRead: number; collisionEdit: number }>
}

// Fixed synthetic fixtures. Words stand in for tokens: the server's own counts decide what the prompt really was,
// so the fixture sizes are an input budget, not a claim about tokens.
const VOCAB = (
  'water paper music dinner river city store green light house plant train hotel table window ' +
  'open white west page room story road garden blue clear metal stone cloud north space field ' +
  'note warm full long tree book winter school park spring time apple land ocean small world'
).split(' ')

function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function prose(words: number, seed: number): string {
  const r = rng(seed)
  const out: string[] = []
  for (let i = 0; i < words; i++) out.push(VOCAB[(r() * VOCAB.length) | 0])
  return out.join(' ')
}

const BEFORE = 'depth += 1'
const AFTER = 'depth += 2'
const FINAL_OWNER = 'Priya Raman'
const FIRST_OWNER = 'Dana Whitfield'
const FINAL_DATE = '2031-02-17'

function history(system: string, question: string, index: number, reply: string): Message[] {
  const messages: Message[] = [{ role: 'system', content: system }]
  for (let i = 0; i < index; i++) messages.push({ role: 'user', content: question }, { role: 'assistant', content: reply })
  messages.push({ role: 'user', content: question })
  return messages
}

function chatPlans(sizes: number[], offsets: number[]): OwnerPlan[] {
  const owners = ['chat-a', 'chat-b', 'chat-c']
  const markers: Record<string, string> = {}
  owners.forEach((owner, i) => (markers[owner] = `LANE-${owner.toUpperCase()}-${1000 + i}`))
  return owners.map((owner, i) => {
    const system =
      `Answer only from the background below.\n\nBackground:\n${prose(sizes[i], 11 + i)}\n\n` +
      `Passphrase for this desk: ${markers[owner]}.`
    const question = "Reply with this desk's passphrase alone."
    const turns: Turn[] = offsets.map((atMs, index) => ({
      owner,
      index,
      kind: 'chat',
      atMs,
      cap: CAPS.chat,
      messages: history(system, question, index, 'ready'),
      check: (text: string) => text.trim() === markers[owner],
    }))
    return { owner, turns }
  })
}

function editPlan(owner: string, words: number, seed: number, offsets: number[], plain = false): OwnerPlan {
  const system =
    `You are a careful editor. Reply with the replacement line and nothing else.\n\n` +
    `Source:\n${prose(words, seed)}\n    ${BEFORE}\n`
  const question =
    `In the source, replace the line \`${BEFORE}\` with \`${AFTER}\`. ` +
    'Reply with the replacement line and nothing else.' +
    (plain ? ' Return plain text without Markdown, backticks, indentation or explanation.' : '')
  const turns: Turn[] = offsets.map((atMs, index) => ({
    owner,
    index,
    kind: 'edit',
    atMs,
    cap: CAPS.edit,
    messages: history(system, question, index, AFTER),
    check: (text: string) => (plain ? text : text.trim()) === AFTER,
  }))
  return { owner, turns }
}

function notesSystem(words: number, seed: number, mailbox = false): string {
  const head = mailbox ? 'synthetic inbox' : 'synthetic meeting notes'
  return (
    `You read ${head} and answer only from them.\n\nNotes:\n${prose(words, seed)}\n\n` +
    `Decision: the launch owner is ${FIRST_OWNER}.\nReversal: the final owner is ${FINAL_OWNER}.\n` +
    `Final date: ${FINAL_DATE}.\n`
  )
}

function readerPlan(owner: string, words: number, seed: number, atMs: number): OwnerPlan {
  const question = 'Who is the final owner and on what date? Reply exactly "<owner> | <date>".'
  return {
    owner,
    turns: [
      {
        owner,
        index: 0,
        kind: 'reader',
        atMs,
        cap: CAPS.reader,
        messages: history(notesSystem(words, seed), question, 0, `${FINAL_OWNER} | ${FINAL_DATE}`),
        check: (text: string) => text.trim() === `${FINAL_OWNER} | ${FINAL_DATE}`,
      },
    ],
  }
}

function collisionReadPlan(words: number, atMs: number): OwnerPlan {
  const question = 'Summarize the decision and its reversal in one sentence.'
  return {
    owner: 'reader',
    turns: [
      {
        owner: 'reader',
        index: 0,
        kind: 'reader',
        atMs,
        cap: CAPS.reader,
        messages: history(notesSystem(words, 77), question, 0, `${FIRST_OWNER} became ${FINAL_OWNER}`),
        check: (text: string) => text.includes(FIRST_OWNER) && text.includes(FINAL_OWNER),
      },
    ],
  }
}

function writePlan(): OwnerPlan {
  return {
    owner: 'writer',
    turns: [
      {
        owner: 'writer',
        index: 0,
        kind: 'write',
        atMs: 0,
        cap: CAPS.write,
        messages: [
          { role: 'system', content: 'You explain processes clearly.' },
          { role: 'user', content: 'Describe the water cycle in numbered steps, at least 300 words.' },
        ],
        check: (text: string) => text.trim().split(/\s+/).length >= 100,
      },
    ],
  }
}

function triggerTurn(): Turn {
  return {
    owner: 'chat-a',
    index: 0,
    kind: 'chat',
    atMs: 0,
    cap: CAPS.chat,
    messages: [
      { role: 'system', content: 'Reply with one word.' },
      { role: 'user', content: 'Reply with the single word ready.' },
    ],
    check: (text: string) => text.trim().toLowerCase() === 'ready',
  }
}

function primeOf(plan: OwnerPlan): Turn {
  const turn = plan.turns[0]
  return { ...turn, index: 0, kind: 'prime', atMs: 0, cap: CAPS.prime, check: () => true,
    messages: [turn.messages[0], { role: 'user', content: 'Reply with one word: ready.' }] }
}

/** The declared workload for one condition. Sizes and offsets are overridable so the unit tests stay quick. */
export function buildScenario(name: Condition, o: ScenarioOptions = {}): Scenario {
  const offsets = o.offsetsMs ?? OFFSETS_MS
  const collision = collisions[(o.row ?? 2) - 1]
  if (!collision) throw new Error('unknown collision row')
  // Qwen4's own chat renderer measured this many extra first-turn tokens
  // for each fixed template. Server usage remains authoritative.
  const sizes = {
    chats: [2000, 4000, 12_000].map(n => n - 65), edit: 1400 - 83, reader: 24_000 - 104,
    collisionRead: collision.readTokens - 97, collisionEdit: collision.editTokens - 84,
    ...o.sizes,
  }
  const chats = chatPlans(sizes.chats, offsets)
  if (o.plainEdit && !['control', 'short', 'mixed'].includes(name))
    throw new Error('--plain-edit is only for control, short or mixed; collision lengths are fixed')
  const editor = editPlan('editor', sizes.edit, 51, offsets, o.plainEdit)
  const one = (plan: OwnerPlan): Stage => ({ owners: [plan] })
  const warm = { primes: [...chats, editor].map(primeOf), cancelAtMs: null, trigger: null }
  switch (name) {
    case 'control':
      return { name, stages: [one(chats[0]), one(chats[1]), one(chats[2]), one(editor), one(readerPlan('reader', sizes.reader, 77, 0))], ...warm }
    case 'short':
      return { name, stages: [{ owners: [...chats, editor] }], ...warm }
    case 'mixed':
      return { name, stages: [{ owners: [readerPlan('reader', sizes.reader, 77, 0), ...chats, editor] }], ...warm }
    case 'collision': {
      const alone = editPlan('editor', sizes.collisionEdit, 53, [o.collisionAtMs ?? collision.atMs])
      return {
        name,
        stages: [{ owners: [collisionReadPlan(sizes.collisionRead, 0), alone] }],
        primes: o.edit === 'warm' ? [primeOf(alone)] : [],
        cancelAtMs: null,
        trigger: null,
      }
    }
    case 'collision-edit': {
      const alone = editPlan('editor', sizes.collisionEdit, 53, [0])
      return { name, stages: [one(alone)], primes: o.edit === 'warm' ? [primeOf(alone)] : [], cancelAtMs: null, trigger: null }
    }
    case 'writer':
      return { name, stages: [one(writePlan())], primes: [], cancelAtMs: null, trigger: { owner: 'chat-a', turn: triggerTurn() } }
    case 'cancel':
      return { name, stages: [one(readerPlan('reader', sizes.reader, 77, 0))], primes: [], cancelAtMs: o.cancelAtMs ?? 3000, trigger: null }
  }
}

export type TurnReport = {
  owner: string
  index: number
  kind: TurnKind
  cap: number
  intendedMs: number
  sentMs: number | null
  firstContentMs: number | null
  lastContentMs: number | null
  doneMs: number | null
  longestGapMs: number | null
  lateMs: number
  input: number | null
  output: number | null
  cached: number | null
  uncached: number | null
  digest: string | null
  bytes: number
  correct: boolean
  missed: boolean
  aborted: boolean
  timedOut: boolean
  empty: boolean
  error: string | null
  /** Client-observed overlap with the reader: its read phase, its write phase, none, or too little evidence. */
  readerPhase: 'read' | 'write' | 'none' | 'unknown'
}
export type OwnerSummary = {
  owner: string
  attempted: number
  correctPerMinute: number
  correct: number
  incorrect: number
  missed: number
  aborted: number
  empty: number
  errors: number
}
export type Report = {
  condition: Condition
  plainEdit?: boolean
  model: string
  ctx: number
  elapsedMs: number
  primedMs: number
  turns: TurnReport[]
  primes: TurnReport[]
  owners: OwnerSummary[]
  correctPerMinute: number
  cancelIssued: boolean
  writer: { followed: boolean } | null
}
export type DigestRow = { owner: string; index: number; kind: TurnKind; digest: string; bytes: number; plainEdit?: boolean }

/** Prove the answer came from the declared test model on the fixed port, before any trial request is sent. */
export async function proveIsolated(
  fetch: Fetch,
  o: { expectModel: string; expectCtx: number },
  timeoutMs = LIMITS.requestMs,
): Promise<{ model: string; ctx: number }> {
  let res: Response
  try {
    res = await fetch(TEST_BASE + '/v1/models', { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) })
  } catch (e) {
    throw new Refused('not_isolated', `the test server could not be reached (${(e as any)?.name ?? 'error'})`)
  }
  if (res.status >= 300 && res.status < 400) throw new Refused('redirect', `the test server redirected (${res.status}); redirects are refused`)
  if (!res.ok) throw new Refused('not_isolated', `the test server answered ${res.status} for /v1/models`)
  let body: any
  try {
    body = await res.json()
  } catch {
    throw new Refused('not_isolated', 'the test server answered without JSON')
  }
  const data = Array.isArray(body?.data) ? body.data : []
  if (data.length !== 1) throw new Refused('not_isolated', `expected one model, saw ${data.length}`)
  const model = data[0]
  if (model?.id !== o.expectModel) throw new Refused('not_isolated', `expected model ${o.expectModel}, saw ${String(model?.id)}`)
  if (model?.owned_by !== 'lunatic-local') throw new Refused('not_isolated', 'the model is not owned by lunatic-local')
  if (model?.max_model_len !== o.expectCtx)
    throw new Refused('not_isolated', `expected max_model_len ${o.expectCtx}, saw ${String(model?.max_model_len)}`)
  return { model: model.id, ctx: model.max_model_len }
}

export type RunDeps = {
  fetch: Fetch
  isolation: { expectModel: string; expectCtx: number }
  options?: ScenarioOptions
  limits?: { requestMs?: number; conditionMs?: number }
  now?: () => number
}

function sleepUntil(abs: number, now: () => number, signal: AbortSignal): Promise<void> {
  return new Promise((done) => {
    if (signal.aborted) return done()
    const finish = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      done()
    }
    const timer = setTimeout(finish, Math.max(0, abs - now()))
    signal.addEventListener('abort', finish, { once: true })
  })
}

const blank = (turn: Turn, intendedMs: number): TurnReport => ({
  owner: turn.owner,
  index: turn.index,
  kind: turn.kind,
  cap: turn.cap,
  intendedMs,
  sentMs: null,
  firstContentMs: null,
  lastContentMs: null,
  doneMs: null,
  longestGapMs: null,
  lateMs: 0,
  input: null,
  output: null,
  cached: null,
  uncached: null,
  digest: null,
  bytes: 0,
  correct: false,
  missed: true,
  aborted: false,
  timedOut: false,
  empty: false,
  error: null,
  readerPhase: 'none',
})

/** Run one declared condition against the fixed test endpoint, through Tessera's kernel and model service. */
export async function runScenario(condition: Condition, deps: RunDeps): Promise<Report> {
  const scenario = buildScenario(condition, deps.options)
  const now = deps.now ?? (() => performance.now())
  const limits = { ...LIMITS, ...deps.limits }
  const isolation = await proveIsolated(deps.fetch, deps.isolation, limits.requestMs)
  const t = await loadTessera()

  const turns: TurnReport[] = []
  const primes: TurnReport[] = []
  const providers = new Map<string, ReturnType<typeof streamProvider>>()
  const owners = new Set<string>(scenario.primes.map((p) => p.owner))
  for (const stage of scenario.stages) for (const plan of stage.owners) owners.add(plan.owner)
  if (scenario.trigger) owners.add(scenario.trigger.owner)

  const k = t.kernel()
  const writeOwner = scenario.stages.flatMap((stage) => stage.owners).find((plan) => plan.turns.some((turn) => turn.kind === 'write'))?.owner
  const models: Record<string, unknown> = {}
  let triggerFired = false
  let triggerPromise: Promise<void> | null = null
  for (const owner of owners) {
    const onFirstContent =
      scenario.trigger && owner === writeOwner
        ? () => {
            if (triggerFired) return
            triggerFired = true
            triggerPromise = runTurn(scenario.trigger!.owner, scenario.trigger!.turn, now() - zero, turns)
          }
        : undefined
    const p = streamProvider({ owner, fetch: deps.fetch, now, onFirstContent })
    providers.set(owner, p)
    models[owner] = { provider: p.provider as Provider, id: isolation.model, price: 1, tokens_per_byte: 1 }
  }
  k.service('model', t.model({ models }))
  const grants = new Map<string, any>(owners.size ? [...owners].map((o) => [o, k.grant('model', [o], { label: o, meter: { units: 4_000_000 } })]) : [])

  const conditionAbort = new AbortController()
  const live = new Set<any>()
  const primeStart = now()
  let zero = primeStart // priming is timed from its own start; the stages re-zero below
  const deadline = setTimeout(
    () => {
      conditionAbort.abort()
      for (const g of live) k.revoke(g)
    },
    limits.conditionMs,
  )
  for (const turn of scenario.primes) await runTurn(turn.owner, turn, 0, primes)
  const primedMs = now() - primeStart
  zero = now()
  let cancelIssued = false
  let cancel: ReturnType<typeof setTimeout> | null = null
  if (scenario.cancelAtMs !== null)
    cancel = setTimeout(() => {
      cancelIssued = live.size > 0 && !conditionAbort.signal.aborted
      for (const g of live) k.revoke(g)
    }, scenario.cancelAtMs)

  async function runTurn(owner: string, turn: Turn, intendedMs: number, into: TurnReport[]): Promise<void> {
    if (conditionAbort.signal.aborted) {
      into.push(blank(turn, intendedMs))
      return
    }
    const sentAbs = now()
    const report: TurnReport = {
      ...blank(turn, intendedMs),
      sentMs: sentAbs - zero,
      lateMs: Math.max(0, sentAbs - zero - intendedMs),
      missed: false,
    }
    into.push(report)
    const child = k.derive(grants.get(owner), { label: `${owner}#${turn.index}` })
    live.add(child)
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      report.timedOut = true
      k.revoke(child)
    }, limits.requestMs)
    const provider = providers.get(owner)!
    const callIndex = provider.calls.length
    try {
      const { text } = await k.send(child, owner, { messages: turn.messages, max_tokens: turn.cap })
      report.correct = turn.check(text)
    } catch (e) {
      report.correct = false
      report.error = (e as any)?.error ?? (e as any)?.code ?? (e as any)?.name ?? 'error'
    } finally {
      clearTimeout(timer)
      const call = provider.calls[callIndex]
      if (call) {
        report.digest = call.digest
        report.bytes = call.bytes
        report.empty = call.empty
        report.aborted = report.aborted || call.aborted
        if (call.firstContentAt !== null) report.firstContentMs = call.firstContentAt - sentAbs
        if (call.lastContentAt !== null) report.lastContentMs = call.lastContentAt - sentAbs
        if (call.doneAt !== null) report.doneMs = call.doneAt - sentAbs
        report.longestGapMs = call.longestGapMs
        if (call.usage.input !== undefined) report.input = call.usage.input
        if (call.usage.output !== undefined) report.output = call.usage.output
        if (call.usage.cached !== undefined) report.cached = call.usage.cached
        if (report.input !== null && report.cached !== null) report.uncached = report.input - report.cached
        if (call.error) report.error = call.error
      }
      report.timedOut = timedOut || conditionAbort.signal.aborted
      live.delete(child)
      k.revoke(child)
    }
  }

  let stageIndex = 0
  for (const stage of scenario.stages) {
    // Keep declared offsets relative. Only the timer needs an absolute target.
    const base = stageIndex++ === 0 ? 0 : now() - zero
    if (conditionAbort.signal.aborted) {
      for (const plan of stage.owners) for (const turn of plan.turns) turns.push(blank(turn, base + turn.atMs))
      continue
    }
    const waits: Promise<void>[] = []
    for (const plan of stage.owners) {
      let queue: Promise<void> = Promise.resolve()
      for (const turn of plan.turns) {
        const intended = base + turn.atMs
        queue = queue.then(() => sleepUntil(zero + intended, now, conditionAbort.signal)).then(() => runTurn(plan.owner, turn, intended, turns))
      }
      waits.push(queue)
    }
    await Promise.all(waits)
  }
  if (triggerPromise) await triggerPromise
  clearTimeout(deadline)
  if (cancel) clearTimeout(cancel)

  // Overlap is only what the client saw. Server yield events are needed to call it preemption rather than waiting.
  const reader = turns.find((x) => x.kind === 'reader')
  for (const t of turns) {
    if (!reader || t === reader || t.sentMs === null) continue
    if (reader.sentMs === null) {
      t.readerPhase = 'unknown'
      continue
    }
    const first = reader.firstContentMs === null ? null : reader.sentMs + reader.firstContentMs
    const end = reader.doneMs === null ? null : reader.sentMs + reader.doneMs
    t.readerPhase = reader.aborted || reader.error !== null || first === null
      ? 'unknown'
      : t.sentMs < reader.sentMs || (end !== null && t.sentMs >= end)
        ? 'none'
        : first !== null && t.sentMs >= first
          ? 'write'
          : 'read'
  }

  const endedAt = Math.max(0, ...turns.map((x) => (x.sentMs === null ? 0 : x.sentMs + (x.doneMs ?? 0))), now() - zero)
  const correct = turns.filter((x) => x.correct).length
  const summaries: OwnerSummary[] = [...owners].map((owner) => {
    const mine = turns.filter((x) => x.owner === owner)
    const count = mine.filter(x => x.correct).length
    return {
      owner,
      attempted: mine.filter((x) => !x.missed).length,
      correct: count,
      correctPerMinute: endedAt > 0 ? count / (endedAt / 60_000) : 0,
      incorrect: mine.filter((x) => !x.correct && !x.missed).length,
      missed: mine.filter((x) => x.missed).length,
      aborted: mine.filter((x) => x.aborted).length,
      empty: mine.filter((x) => x.empty).length,
      errors: mine.filter((x) => x.error !== null && x.error !== 'empty' && x.error !== 'aborted').length,
    }
  })
  let writer: Report['writer'] = null
  if (scenario.trigger) {
    const call = providers.get(writeOwner ?? 'writer')?.calls[0]
    const chunks = call ? call.events.filter((e) => e.kind === 'content').length : 0
    writer = { followed: triggerFired && chunks > 1 }
  }
  return {
    condition,
    plainEdit: Boolean(deps.options?.plainEdit),
    model: isolation.model,
    ctx: isolation.ctx,
    elapsedMs: endedAt,
    primedMs,
    turns,
    primes,
    owners: summaries,
    correctPerMinute: endedAt > 0 ? correct / (endedAt / 60_000) : 0,
    writer,
    cancelIssued,
  }
}

/** What may be written down for a later parity check: digests and sizes, never the answer. */
export function digestRows(report: Report): DigestRow[] {
  return report.turns
    .filter((t) => t.digest !== null)
    .map((t) => ({
      owner: t.owner, index: t.index, kind: t.kind, digest: t.digest!, bytes: t.bytes,
      ...(t.kind === 'edit' && report.plainEdit ? { plainEdit: true } : {}),
    }))
}

/** Byte parity: equal digests mean equal answers, so a greedy mismatch blocks adoption without keeping either text. */
export function compareDigests(current: DigestRow[], prior: DigestRow[]): string[] {
  const key = (r: DigestRow) => `${r.owner}#${r.index}`
  if (!prior.length) return ['empty reference']
  const was = new Map(prior.map((r) => [key(r), r]))
  if (was.size !== prior.length) return ['duplicate reference turn']
  const failures: string[] = []
  // A collision-edit control has just one edit. The added reader has
  // no counterpart; all other comparison sets must match in full.
  const editOnly = prior.length === 1 && prior[0].kind === 'edit' &&
    current.length === 2 && current.some(r => r.kind === 'reader')
  for (const row of current) {
    if (editOnly && row.kind === 'reader') continue
    const before = was.get(key(row))
    was.delete(key(row))
    if (!before || before.kind !== row.kind) failures.push('no reference for ' + key(row))
    else if (Boolean(before.plainEdit) !== Boolean(row.plainEdit)) failures.push('different edit fixture for ' + key(row))
    else if (before.digest !== row.digest) failures.push(`${key(row)} ${before.digest.slice(0, 12)} -> ${row.digest.slice(0, 12)}`)
  }
  for (const missing of was.keys()) failures.push('missing ' + missing)
  return failures
}

export function failedTrial(report: Report, parity: string[] | null): boolean {
  if (parity?.length) return true
  if (report.condition === 'cancel')
    return !report.cancelIssued || report.turns.length !== 1 || !report.turns[0].aborted || report.turns[0].timedOut
  return report.writer?.followed === false ||
    [...report.primes, ...report.turns].some(t => !t.correct || t.missed || t.timedOut || t.aborted || t.error !== null)
}

export function printReport(report: Report, parity: string[] | null = null, log: (line: string) => void = console.log): void {
  const ms = (n: number | null) => (n === null ? '-' : `${n.toFixed(0)}`)
  log(
    `condition=${report.condition}${report.plainEdit ? ' plain-edit' : ''} model=${report.model} ctx=${report.ctx} elapsed=${report.elapsedMs.toFixed(0)}ms ` +
      `primed=${report.primedMs.toFixed(0)}ms correct/min=${report.correctPerMinute.toFixed(2)}`,
  )
  for (const t of report.turns)
    log(
      `turn owner=${t.owner} #${t.index} kind=${t.kind} cap=${t.cap} intended=${t.intendedMs.toFixed(0)}ms sent=${ms(t.sentMs)}ms late=${ms(t.lateMs)}ms ` +
        `first=${ms(t.firstContentMs)}ms done=${ms(t.doneMs)}ms gap=${ms(t.longestGapMs)}ms in=${t.input ?? '?'} ` +
        `cached=${t.cached ?? '?'} new=${t.uncached ?? '?'} out=${t.output ?? '?'} digest=${t.digest?.slice(0, 12) ?? '-'} ` +
        `correct=${t.correct ? 'yes' : 'no'}${t.missed ? ' MISSED' : ''}${t.aborted ? ' ABORTED' : ''}` +
        `${t.timedOut ? ' TIMEOUT' : ''}${t.error ? ' error=' + t.error : ''} phase=${t.readerPhase}`,
    )
  for (const p of report.primes) log(`prime owner=${p.owner} cap=${p.cap} done=${ms(p.doneMs)}ms error=${p.error ?? '-'}`)
  for (const o of report.owners)
    log(
      `owner=${o.owner} correct/min=${o.correctPerMinute.toFixed(2)} attempted=${o.attempted} correct=${o.correct} incorrect=${o.incorrect} missed=${o.missed} ` +
        `aborted=${o.aborted} empty=${o.empty} errors=${o.errors}`,
    )
  if (parity !== null) log(`parity=${parity.length ? 'fail ' + parity.join('; ') : 'pass'}`)
  if (report.writer) log(`writer followed=${report.writer.followed}`)
}

export type Cli = {
  condition: Condition
  expectModel: string
  expectCtx: number
  edit: EditMode
  plainEdit: boolean
  row: number
  digests?: string
  compare?: string
  json: boolean
}

/** One condition per invocation: the only way to be sure every cache started empty. */
export function parseCli(argv: string[]): Cli {
  const times = (name: string) => argv.filter((a) => a === `--${name}` || a.startsWith(`--${name}=`)).length
  if (times('condition') !== 1) throw new Error('exactly one --condition per invocation')
  if (times('expect-model') !== 1) throw new Error('exactly one --expect-model per invocation')
  const { values } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      condition: { type: 'string' },
      'expect-model': { type: 'string' },
      ctx: { type: 'string' },
      row: { type: 'string' },
      edit: { type: 'string' },
      'plain-edit': { type: 'boolean' },
      digests: { type: 'string' },
      compare: { type: 'string' },
      json: { type: 'boolean' },
    },
  })
  const condition = values.condition as Condition
  if (!CONDITIONS.includes(condition)) throw new Error(`--condition is one of ${CONDITIONS.join(', ')}, not ${String(condition)}`)
  const row = Number(values.row ?? 2)
  if (!collisions[row - 1]) throw new Error('--row must name a row of overlaps.csv (1–4)')
  const edit = (values.edit ?? 'cold') as EditMode
  if (edit !== 'cold' && edit !== 'warm') throw new Error(`--edit is cold or warm, not ${edit}`)
  const expectCtx = values.ctx === undefined ? 131_072 : Number(values.ctx)
  if (!Number.isInteger(expectCtx) || expectCtx < 1) throw new Error('--ctx is a whole number of tokens')
  return {
    condition,
    expectModel: values['expect-model']!,
    expectCtx,
    edit,
    plainEdit: Boolean(values['plain-edit']),
    row,
    digests: values.digests,
    compare: values.compare,
    json: Boolean(values.json),
  }
}

async function main(): Promise<void> {
  const cli = parseCli(process.argv.slice(2))
  const report = await runScenario(cli.condition, {
    fetch: (url, init) => globalThis.fetch(url, init),
    isolation: { expectModel: cli.expectModel, expectCtx: cli.expectCtx },
    options: { edit: cli.edit, row: cli.row, plainEdit: cli.plainEdit },
  })
  let parity: string[] | null = null
  if (cli.compare) {
    const prior = JSON.parse(readFileSync(cli.compare, 'utf8'))
    if (!Array.isArray(prior)) throw new Error(`${cli.compare} is not a digests file from this runner`)
    parity = compareDigests(digestRows(report), cli.condition === 'short' ? prior.filter(r => r.kind !== 'reader') : prior)
  }
  if (failedTrial(report, parity)) process.exitCode = 1
  else if (cli.digests) writeFileSync(cli.digests, JSON.stringify(digestRows(report), null, 2) + '\n', { flag: 'wx' })
  if (cli.json) console.log(JSON.stringify({ ...report, parityFailures: parity }))
  else printReport(report, parity)
}

const invokedDirectly = (() => {
  try {
    return Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  } catch {
    return false
  }
})()
if (invokedDirectly) main().catch((e) => (console.error(e?.message ?? String(e)), (process.exitCode = 1)))
