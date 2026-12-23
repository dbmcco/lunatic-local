import test from 'node:test'
import assert from 'node:assert/strict'
import { replay, type ReplayRow, type Snapshot } from './shadow.ts'
import { traceFor, type Scenario } from './night-cache.ts'
import {
  admissionSweep, CUTOFFS, fitReuseModel, heldOutSeeds, replayLearned, reuseFeatures, REUSE_FEATURES,
  TRAIN_SEEDS, type AdmissionRow, type ReuseModel,
} from './extra_admission.ts'

const scenarios: Scenario[] = ['bursty one-offs', 'phase switch', 'branching returns', 'resets', 'mixed 200k', 'retired readers']
const keys = ['seed', 'scenario', 'banks', 'input', 'always', 'repeat', 'learned']
type Arrival = Snapshot | 'reset'

// Trace-local chains: ID k sits at 4000*k, so shorter snapshots are prefixes of longer ones.
const chainAt = (...ids: number[]): Snapshot => ids.map((id, i) => [id, 4000 * (i + 1)] as const)
const feature = (v: readonly number[], name: (typeof REUSE_FEATURES)[number]): number => {
  const at = REUSE_FEATURES.indexOf(name)
  assert.ok(at >= 0, `unknown feature ${name}`)
  return v[at]!
}
const uncoveredOf = (rows: readonly ReplayRow[]): number => rows.reduce((n, r) => n + r.missing + r.reset + r.unknown, 0)
const laneRow = (rows: AdmissionRow[], seed: number, scenario: Scenario, banks: number): AdmissionRow => {
  const row = rows.find(r => r.seed === seed && r.scenario === scenario && r.banks === banks)
  if (row === undefined) throw new Error(`missing lane ${scenario}/${banks}`)
  return row
}
const allAdmit: ReuseModel = { weights: [100, 0, 0, 0, 0, 0], cutoff: 0.5 }
const allBypass: ReuseModel = { weights: [-100, 0, 0, 0, 0, 0], cutoff: 0.5 }
const actions = (rows: readonly ReplayRow[]): string => rows.map(r => r.action).join(',')

test('sweep returns 216 flat rows with the documented keys', () => {
  const rows = admissionSweep(2)
  assert.equal(rows.length, scenarios.length * 3 * 12)
  assert.deepEqual([...new Set(rows.map(r => r.scenario))].sort(), [...scenarios].sort())
  assert.deepEqual([...new Set(rows.map(r => r.banks))].sort(), [7, 8, 9])
  assert.deepEqual([...new Set(rows.map(r => r.seed))].sort((a, b) => a - b), [...heldOutSeeds(2)])
  for (const row of rows) {
    const lane = `${row.seed}/${row.scenario}/${row.banks}`
    assert.deepEqual(Object.keys(row), keys, lane)
    for (const field of ['seed', 'scenario', 'banks', 'input', 'always', 'repeat', 'learned'] as const) {
      if (typeof row[field] === 'number') assert.ok(Number.isSafeInteger(row[field]), `${lane} ${field}`)
    }
    assert.ok(row.input > 0, lane)
    for (const policy of ['always', 'repeat', 'learned'] as const) {
      assert.ok(row[policy] >= 0 && row[policy] <= row.input, `${lane} ${policy}`)
    }
  }
  assert.deepEqual(JSON.parse(JSON.stringify(rows)), rows)
})

test('training seeds are earlier, disjoint and fixed while held-out seed blocks never repeat', () => {
  assert.equal(heldOutSeeds(1).length, 12)
  assert.equal(new Set(heldOutSeeds(1)).size, 12)
  const train = new Set(TRAIN_SEEDS)
  assert.ok(TRAIN_SEEDS.every(seed => Number.isSafeInteger(seed) && seed > 0))
  for (const base of [1, 2, 3, 40]) {
    const held = heldOutSeeds(base)
    assert.ok(held.every(seed => !train.has(seed)), `base ${base} overlaps training`)
    assert.ok(held.every(seed => seed > Math.max(...TRAIN_SEEDS)), `base ${base} is not later than training`)
    assert.deepEqual(held, held.map((_, k) => held[0]! + k), `base ${base} is not one block`)
    const earlier = Math.max(...(base === 1 ? TRAIN_SEEDS : heldOutSeeds(base - 1)))
    assert.ok(held[0]! > earlier, `base ${base} reuses earlier seeds`)
  }
  assert.throws(() => heldOutSeeds(0))
  assert.throws(() => heldOutSeeds(1.5))
})

test('the fitted model reads training traces only', () => {
  const fitted = fitReuseModel()
  assert.equal(fitted.weights.length, REUSE_FEATURES.length)
  assert.ok(fitted.weights.every(w => Number.isFinite(w)))
  assert.ok(CUTOFFS.includes(fitted.cutoff), 'the cutoff must come from the fitted grid')
  assert.deepEqual(fitReuseModel(TRAIN_SEEDS), fitted, 'the default fit is the documented training seeds')
  assert.deepEqual(fitReuseModel(), fitted, 'the fit is deterministic')
  assert.notDeepEqual(fitReuseModel(heldOutSeeds(1)), fitted, 'the fit depends on which traces were fitted')
})

test('admit-everywhere learned matches the shared always lane and each lane charges every token once', () => {
  const model = fitReuseModel()
  for (const seed of [1, 13]) {
    for (const scenario of scenarios) {
      for (const banks of [7, 8, 9]) {
        const { trace, warm } = traceFor(seed, scenario)
        const skip = trace.slice(0, warm).filter(event => event !== 'reset').length
        assert.deepEqual(replayLearned(banks, trace, allAdmit), replay(banks, 'always', trace), `${scenario}/${banks}`)
        const lengths = replay(banks, 'always', trace).map(row => row.restored + row.missing + row.reset + row.unknown)
        for (const rows of [replay(banks, 'repeat', trace), replayLearned(banks, trace, model)]) {
          assert.deepEqual(rows.map(row => row.restored + row.missing + row.reset + row.unknown), lengths, `${scenario}/${banks}`)
          assert.ok(Number.isSafeInteger(uncoveredOf(rows.slice(skip))))
        }
      }
    }
  }
})

test('the learned gate really decides, and earlier decisions ignore later arrivals', () => {
  const head: Arrival[] = [chainAt(1, 2), chainAt(1, 2), chainAt(3), chainAt(4), chainAt(5), chainAt(1, 6), chainAt(7), chainAt(1, 2)]
  const tail: Arrival[] = [chainAt(1, 2), chainAt(8), chainAt(1, 2), chainAt(9), chainAt(8), chainAt(1, 2), chainAt(10), chainAt(11)]
  const other: Arrival[] = [chainAt(1, 2), chainAt(12), chainAt(13), chainAt(14), chainAt(15), 'reset', chainAt(16)]
  const headRows = head.filter(e => e !== 'reset').length
  for (const model of [allBypass, allAdmit]) {
    const full = replayLearned(3, [...head, ...tail], model)
    const changed = replayLearned(3, [...head, ...other], model)
    assert.deepEqual(changed.slice(0, headRows), full.slice(0, headRows), 'a later arrival changed an earlier decision')
    assert.notEqual(full.length, changed.length, 'the mutation removed no work')
    assert.notDeepEqual(changed.slice(headRows), full.slice(headRows), 'the mutation changed no later row')
  }
  assert.notEqual(actions(replayLearned(3, [...head, ...tail], allBypass)), actions(replayLearned(3, [...head, ...tail], allAdmit)),
    'the gate never changed a decision, so the causality check proves nothing')
})

test('a reset clears reuse evidence so a post-reset read looks like a first sight', () => {
  const first = chainAt(7), second = chainAt(7), sibling = chainAt(8)
  const fresh = reuseFeatures([first, sibling])
  const firstFresh = fresh.get(first)!
  assert.equal(feature(firstFresh, 'returning'), 0)
  assert.equal(feature(firstFresh, 'novel'), 1)
  assert.equal(feature(firstFresh, 'crowd'), 0)
  const repeat = reuseFeatures([chainAt(7), chainAt(7), sibling])
  assert.equal(feature(repeat.get([...repeat.keys()][1]!)!, 'returning'), 1)
  assert.ok(feature(repeat.get([...repeat.keys()][1]!)!, 'gap') < 1)
  // After a reset an old read must look exactly like a first sight in the current epoch.
  const afterReset = reuseFeatures([chainAt(7), chainAt(8), chainAt(9), 'reset', second])
  assert.deepEqual(afterReset.get(second), firstFresh)
  assert.equal(afterReset.size, 4)
})

test('renaming checkpoint IDs changes neither decisions nor costs', () => {
  const model = fitReuseModel()
  const trace: Arrival[] = [chainAt(1, 2), chainAt(1, 2), chainAt(1, 2), chainAt(3), chainAt(4), chainAt(1, 5), chainAt(3), chainAt(1, 2), chainAt(4), chainAt(6), chainAt(1, 5)]
  const renamed: Arrival[] = trace.map(event => event === 'reset' ? 'reset' : event.map(([id, pos]) => [id + 100000, pos] as const))
  for (const banks of [2, 3, 5]) {
    assert.deepEqual(replayLearned(banks, renamed, model), replayLearned(banks, trace, model), `banks ${banks}`)
  }
})

test('the fitted gate is not a copy of repeat, even though the six scenario traces tie it', () => {
  const model = fitReuseModel()
  const calm: Arrival[] = [chainAt(1), chainAt(2), chainAt(3), chainAt(4)]
  assert.notDeepEqual(replayLearned(2, calm, model).map(row => row.action), replay(2, 'repeat', calm).map(row => row.action))
})

test('controls in the sweep are the shared replay lanes over the same post-warm reads', () => {
  const rows: AdmissionRow[] = admissionSweep(1)
  for (const scenario of scenarios) {
    for (const banks of [7, 8, 9]) {
      const seed = heldOutSeeds(1)[3]!
      const row = laneRow(rows, seed, scenario, banks)
      const { trace, warm } = traceFor(seed, scenario)
      const skip = trace.slice(0, warm).filter(event => event !== 'reset').length
      assert.equal(row.always, uncoveredOf(replay(banks, 'always', trace).slice(skip)), `${scenario}/${banks} always`)
      assert.equal(row.repeat, uncoveredOf(replay(banks, 'repeat', trace).slice(skip)), `${scenario}/${banks} repeat`)
      assert.equal(row.input, replay(banks, 'always', trace).slice(skip).reduce((n, r) => n + r.restored, 0) + row.always)
    }
  }
})

test('novelty is an unseen token fraction, not checkpoint count divided by length',()=>{
  const a = [[1,4000],[2,8000]] as const
  const b = [[1,4000],[3,16000]] as const
  const c = [[1,4000],[3,16000]] as const
  const fields=reuseFeatures([a,b,c])
  assert.equal(feature(fields.get(b)!,'novel'),.75)
  assert.equal(feature(fields.get(c)!,'novel'),0)
})
