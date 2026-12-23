// extra_admission.ts — learned reuse admission against fixed controls, on the night-cache scenarios. Seeded,
// CPU-only, no prompts, clock, file or network. Costs are uncovered input tokens, not latency.
// design/shadow-cache/plus/essence.md fixes the question: does a small statistical reuse estimate beat a fixed
// policy at equal budgets? The predictor is fitted on earlier, disjoint seeds and sees only already-observed
// arrivals when it scores, so `always` (LRU) and `repeat` are the admission-only control for the same eviction.
import { replay, replayWith, type ReplayRow, type Snapshot } from './shadow.ts'
import { traceFor, type Scenario } from './night-cache.ts'

type Arrival = Snapshot | 'reset'

/** The six existing scenarios. Every one is scored; none is dropped for being unflattering. */
const scenarios: readonly Scenario[] = ['bursty one-offs', 'phase switch', 'branching returns', 'resets', 'mixed 200k', 'retired readers']
const budgets = [7, 8, 9] as const

/** Fixed earliest block: training never sees a seed that a round scores. */
export const TRAIN_SEEDS: readonly number[] = Array.from({ length: 12 }, (_, k) => k + 1)
/** Round `base` scores its own twelve seeds, all later than and disjoint from every training seed. */
export const heldOutSeeds = (base: number): readonly number[] => {
  if (!Number.isSafeInteger(base) || base < 1) throw new Error('base must be a positive integer')
  return Array.from({ length: 12 }, (_, k) => 12 * base + k + 1)
}

export type AdmissionRow = {
  seed: number
  scenario: Scenario
  banks: number
  input: number
  always: number
  repeat: number
  learned: number
}

/** Feature order of the fitted reuse estimate. Names are the only contract; nothing here is a checkpoint ID. */
export const REUSE_FEATURES = ['bias', 'returning', 'loglen', 'gap', 'crowd', 'novel'] as const
const CROWD_WINDOW = 8

/** One arrival per object, so an occurrence repeated in a trace stays addressable. Replay keys on IDs only. */
const fresh = (trace: readonly Arrival[]): Arrival[] =>
  trace.map(event => event === 'reset' ? 'reset' : event.map(([id, pos]) => [id, pos] as const))

/**
 * Reuse features of each arrival, computed in trace order from what an operator has already seen at that point.
 * `returning`, `gap`, `crowd` and `novel` are scoped to the current epoch, because a reset drops residents and
 * terminal evidence; `ever` survives a reset in replay, but using it would make a post-reset read look cheaper
 * than the epoch it belongs to, so it is deliberately unused.
 */
export function reuseFeatures(trace: readonly Arrival[]): Map<Snapshot, readonly number[]> {
  const sinceReset = new Set<number>()
  const terminals = new Map<number, number>()
  const recent: number[] = []
  const out = new Map<Snapshot, readonly number[]>()
  let at = 0
  for (const event of trace) {
    if (event === 'reset') {
      sinceReset.clear()
      terminals.clear()
      recent.length = 0
      continue
    }
    const [end, length] = event[event.length - 1]!
    const known = event.findLast(([id]) => sinceReset.has(id))?.[1] ?? 0
    const last = terminals.get(end)
    out.set(event, [
      1,
      last === undefined ? 0 : 1,
      Math.min(1, Math.log2(1 + length) / 18),
      last === undefined ? 0 : 1 / (1 + at - last),
      new Set(recent).size / CROWD_WINDOW,
      1 - known / length,
    ])
    for (const [id] of event) sinceReset.add(id)
    terminals.set(end, at)
    recent.push(end)
    if (recent.length > CROWD_WINDOW) recent.shift()
    at++
  }
  return out
}

/** Does this arrival's terminal checkpoint come back before the next reset? A training label, never a feature. */
const returnLabels = (trace: readonly Arrival[]): Map<Snapshot, number> => {
  const out = new Map<Snapshot, number>()
  const waiting = new Map<number, Snapshot[]>()
  for (const event of trace) {
    if (event === 'reset') { waiting.clear(); continue }
    const end = event[event.length - 1]![0]
    const returned = waiting.get(end)
    if (returned) for (const earlier of returned) out.set(earlier, 1)
    waiting.set(end, [...(returned ?? []), event])
  }
  return out
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z))
const dot = (weights: readonly number[], x: readonly number[]): number => {
  let z = 0
  for (let f = 0; f < weights.length; f++) z += weights[f]! * x[f]!
  return z
}

/** The fitted reuse estimate: feature weights plus the admission cutoff they are scored against. */
export type ReuseModel = { weights: readonly number[]; cutoff: number }
/** Admitting an arrival spends a bank on an eviction, so an even-odds cutoff is a guess the fit is allowed to move. */
export const CUTOFFS: readonly number[] = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]

const uncovered = (rows: readonly ReplayRow[]): number => rows.reduce((n, row) => n + row.missing + row.reset + row.unknown, 0)
const charged = (rows: readonly ReplayRow[]): number =>
  rows.reduce((n, row) => n + row.restored + row.missing + row.reset + row.unknown, 0)

/** Prepare one trace for the learned lane: unique arrival objects plus their already-observed features. */
const observed = (trace: readonly Arrival[]): { copy: Arrival[]; features: Map<Snapshot, readonly number[]> } => {
  const copy = fresh(trace)
  return { copy, features: reuseFeatures(copy) }
}

const learnedRows = (
  banks: number, copy: readonly Arrival[], features: Map<Snapshot, readonly number[]>, model: ReuseModel,
): ReplayRow[] => {
  const { weights, cutoff } = model
  if (weights.length !== REUSE_FEATURES.length || !weights.every(w => Number.isFinite(w))) {
    throw new Error(`weights must be ${REUSE_FEATURES.length} finite values`)
  }
  return replayWith(banks, copy, (_, arrival) => {
    const x = features.get(arrival)
    if (x === undefined) throw new Error('arrival was never observed before scoring')
    // Victim 0 is the oldest resident: the same LRU eviction `always` and `repeat` use.
    return sigmoid(dot(weights, x)) >= cutoff ? 0 : null
  })
}

/** The learned lane over a whole trace: admission learned, eviction shared with the controls. */
export function replayLearned(banks: number, trace: readonly Arrival[], model: ReuseModel): ReplayRow[] {
  const { copy, features } = observed(trace)
  return learnedRows(banks, copy, features, model)
}

/**
 * Fitted on `trainSeeds` alone: logistic weights by fixed-step gradient descent, then the cutoff that spends the
 * fewest uncovered tokens on those same traces. Deterministic, and no scored seed is ever read here.
 */
export function fitReuseModel(trainSeeds: readonly number[] = TRAIN_SEEDS): ReuseModel {
  if (trainSeeds.length === 0) throw new Error('need at least one training seed')
  if (new Set(trainSeeds).size !== trainSeeds.length) throw new Error('training seeds must be distinct')
  const samples: { x: readonly number[]; y: number }[] = []
  const lanes: { copy: Arrival[]; features: Map<Snapshot, readonly number[]>; banks: number; skip: number }[] = []
  for (const seed of trainSeeds) {
    for (const scenario of scenarios) {
      const { trace, warm } = traceFor(seed, scenario)
      const { copy, features } = observed(trace)
      const labels = returnLabels(copy)
      for (const [event, x] of features) samples.push({ x, y: labels.get(event) ?? 0 })
      const skip = trace.slice(0, warm).filter(event => event !== 'reset').length
      for (const banks of budgets) lanes.push({ copy, features, banks, skip })
    }
  }
  const weights = new Array<number>(REUSE_FEATURES.length).fill(0)
  for (let step = 0; step < 300; step++) {
    const gradient = new Array<number>(weights.length).fill(0)
    for (const { x, y } of samples) {
      const error = sigmoid(dot(weights, x)) - y
      for (let f = 0; f < weights.length; f++) gradient[f] = gradient[f]! + error * x[f]!
    }
    for (let f = 0; f < weights.length; f++) weights[f] = weights[f]! - (0.5 * gradient[f]!) / samples.length
  }
  let best: { cutoff: number; cost: number } | undefined
  for (const cutoff of CUTOFFS) {
    const model = { weights, cutoff }
    let cost = 0
    for (const lane of lanes) cost += uncovered(learnedRows(lane.banks, lane.copy, lane.features, model).slice(lane.skip))
    if (best === undefined || cost < best.cost) best = { cutoff, cost }
  }
  return { weights, cutoff: best!.cutoff }
}

/**
 * One row per scenario × fixed budget (7, 8, 9) × the twelve held-out seeds of this round, over the scored part
 * of each trace only: the warm prefix is identical for every lane, so it is replayed but never summed. `input` is
 * every post-warm input token and is policy-independent; the three columns are the uncovered part of it.
 */
export function admissionSweep(base: number): AdmissionRow[] {
  const seeds = heldOutSeeds(base)
  const model = fitReuseModel()
  const rows: AdmissionRow[] = []
  for (const scenario of scenarios) {
    for (const banks of budgets) {
      for (const seed of seeds) {
        const { trace, warm } = traceFor(seed, scenario)
        const skip = trace.slice(0, warm).filter(event => event !== 'reset').length
        const always = replay(banks, 'always', trace).slice(skip)
        rows.push({
          seed, scenario, banks,
          input: charged(always),
          always: uncovered(always),
          repeat: uncovered(replay(banks, 'repeat', trace).slice(skip)),
          learned: uncovered(replayLearned(banks, trace, model).slice(skip)),
        })
      }
    }
  }
  return rows
}

if (import.meta.main) {
  const base = Number(process.argv[2] ?? Number.NaN)
  if (!Number.isSafeInteger(base) || base < 1) {
    process.stderr.write('usage: node extra_admission.ts <base positive integer>\n')
    process.exit(1)
  }
  process.stdout.write(`${JSON.stringify(admissionSweep(base))}\n`)
}
