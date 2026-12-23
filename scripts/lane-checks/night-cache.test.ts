import test from 'node:test'
import assert from 'node:assert/strict'
import { replay, type Snapshot } from './shadow.ts'
import { cacheSweep, marginalLost, replaySelect, traceFor, type CacheRow, type Scenario, type SelectPolicy } from './night-cache.ts'

const scenarios: Scenario[] = ['bursty one-offs', 'phase switch', 'branching returns', 'resets', 'mixed 200k', 'retired readers']
const policies: SelectPolicy[] = ['always', 'repeat', 'lfu', 'cost', 'random']
const keys = ['scenario', 'banks', 'policy', 'reads', 'input', 'restored', 'uncovered', 'missing', 'reset', 'unknown']
const at = (rows: CacheRow[], scenario: Scenario, banks: number, policy: SelectPolicy) => {
  const row = rows.find(r => r.scenario === scenario && r.banks === banks && r.policy === policy)
  assert.ok(row, `missing lane ${scenario}/${banks}/${policy}`)
  return row
}
const readsUpTo = (trace: readonly (Snapshot | 'reset')[], warm: number) =>
  trace.slice(0, warm).filter(event => event !== 'reset').length

const a: Snapshot = [[1, 4000], [2, 12000]]
const b: Snapshot = [[1, 4000], [3, 8000]]
const c: Snapshot = [[4, 12000]]
const d: Snapshot = [[1, 4000]]

test('every lane charges each post-warm input token exactly once', () => {
  for (const seed of [1, 4, 9]) {
    const rows = cacheSweep(seed)
    assert.equal(rows.length, scenarios.length * 3 * policies.length)
    for (const row of rows) {
      const lane = `${row.scenario}/${row.banks}/${row.policy}`
      for (const field of ['reads', 'input', 'restored', 'uncovered', 'missing', 'reset', 'unknown'] as const) {
        assert.ok(Number.isSafeInteger(row[field]) && row[field] >= 0, `${lane} ${field}`)
      }
      assert.ok(row.reads > 0, lane)
      assert.equal(row.restored + row.missing + row.reset + row.unknown, row.input, lane)
      assert.equal(row.uncovered, row.input - row.restored, lane)
      assert.equal(row.uncovered, row.missing + row.reset + row.unknown, lane)
    }
  }
})

test('rows are flat JSON-safe records carrying the documented keys', () => {
  const rows = cacheSweep(5)
  assert.deepEqual(JSON.parse(JSON.stringify(rows)), rows)
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), [...keys].sort())
    for (const value of Object.values(row)) {
      assert.ok(typeof value === 'string' || Number.isSafeInteger(value), `${row.scenario} value`)
    }
    assert.ok(scenarios.includes(row.scenario))
    assert.ok(policies.includes(row.policy))
  }
})

test('a seed is reproducible and budgets are compared on identical traces', () => {
  assert.deepEqual(cacheSweep(7), cacheSweep(7))
  const rows = cacheSweep(7)
  for (const scenario of scenarios) {
    for (const policy of policies) {
      const lane = rows.filter(r => r.scenario === scenario && r.policy === policy)
      assert.deepEqual(lane.map(r => r.banks), [7, 8, 9])
      assert.equal(new Set(lane.map(r => r.reads)).size, 1, `${scenario}/${policy} reads`)
      assert.equal(new Set(lane.map(r => r.input)).size, 1, `${scenario}/${policy} input`)
    }
  }
  assert.notDeepEqual(cacheSweep(7).map(r => r.uncovered), cacheSweep(8).map(r => r.uncovered))
})

test('always and repeat rows are shadow replay of the same warm and scored trace', () => {
  const rows = cacheSweep(3)
  for (const scenario of scenarios) {
    const { trace, warm } = traceFor(3, scenario)
    for (const banks of [7, 8, 9]) {
      for (const policy of ['always', 'repeat'] as const) {
        const sum = { reads: 0, input: 0, missing: 0, reset: 0, unknown: 0 }
        for (const row of replay(banks, policy, trace).slice(readsUpTo(trace, warm))) {
          sum.reads++
          sum.input += row.restored + row.missing + row.reset + row.unknown
          sum.missing += row.missing
          sum.reset += row.reset
          sum.unknown += row.unknown
        }
        const lane = at(rows, scenario, banks, policy)
        assert.deepEqual(
          [lane.reads, lane.input, lane.missing, lane.reset, lane.unknown],
          [sum.reads, sum.input, sum.missing, sum.reset, sum.unknown],
          `${scenario}/${banks}/${policy}`,
        )
      }
    }
  }
})

test('the selector reproduces shadow for both existing controls and rejects the same traces', () => {
  const alphabet = [a, b, c, d, 'reset'] as const
  for (const policy of ['always', 'repeat'] as const) {
    for (let banks = 1; banks <= 3; banks++) {
      for (let n = 0; n < 625; n++) {
        const trace = Array.from({ length: 4 }, (_, i) => alphabet[Math.floor(n / 5 ** i) % 5])
        assert.deepEqual(replaySelect(banks, policy, trace, 11), replay(banks, policy, trace))
      }
    }
  }
  for (const bad of [[], [[0, 3]], [[1, 0]], [[1, 4000], [2, 4000]], [[1, 4000, 123]], [[1.5, 33]], [[1, Infinity]]]) {
    for (const policy of policies) assert.throws(() => replaySelect(1, policy, [bad as unknown as Snapshot]))
  }
  for (const [seen, bad] of [[a, [[1, 5000]]], [a, [[2, 12000]]], [a, [[9, 4000], [2, 12000]]]] as [Snapshot, Snapshot][]) {
    for (const policy of policies) assert.throws(() => replaySelect(1, policy, [seen, bad]))
  }
  assert.throws(() => replaySelect(0, 'cost', []))
  assert.throws(() => replaySelect(1.5, 'cost', []))
  assert.throws(() => replaySelect(1, 'evict' as SelectPolicy, []))
  assert.throws(() => cacheSweep(0))
  assert.throws(() => cacheSweep(1.5))
  assert.throws(() => traceFor(0, 'resets'))
  assert.throws(() => traceFor(1, 'unknown' as Scenario))
})

test('no arrival depends on an event that has not happened yet', () => {
  for (const scenario of scenarios) {
    const { trace } = traceFor(4, scenario)
    for (const policy of policies) {
      const full = replaySelect(7, policy, trace, 21)
      for (let end = 1; end <= trace.length; end++) {
        const part = replaySelect(7, policy, trace.slice(0, end), 21)
        assert.deepEqual(part, full.slice(0, part.length), `${scenario}/${policy} @${end}`)
      }
    }
  }
})

test('a new branch replaces the shared base, not unrelated state', () => {
  assert.deepEqual(marginalLost([d, c], a), [0, 12000])
  assert.deepEqual(marginalLost([a, b], d), [8000, 4000])
  assert.deepEqual(marginalLost([c], a), [12000])
  assert.deepEqual(marginalLost([], a), [])
})

test('a flood of one-off reads costs always the whole working set', () => {
  const rows = cacheSweep(2)
  for (const banks of [7, 8, 9]) {
    const always = at(rows, 'bursty one-offs', banks, 'always')
    const cost = at(rows, 'bursty one-offs', banks, 'cost')
    const lfu = at(rows, 'bursty one-offs', banks, 'lfu')
    assert.ok(cost.uncovered < always.uncovered, `${banks}: cost ${cost.uncovered} vs always ${always.uncovered}`)
    assert.ok(lfu.uncovered < always.uncovered, `${banks}: lfu ${lfu.uncovered} vs always ${always.uncovered}`)
    assert.ok(always.missing > 0, `${banks}: always pays for displaced text`)
    assert.equal(cost.missing, 0, `${banks}: cost keeps the repeated set`)
    assert.equal(cost.reset, 0)
  }
})

test('phase changes can penalize repeat admission but cannot change unseen input', () => {
  const rows = cacheSweep(2)
  for (const banks of [7, 8, 9]) {
    const always = at(rows, 'phase switch', banks, 'always')
    assert.ok(always.unknown > 0)
    for (const policy of policies) {
      const lane = at(rows, 'phase switch', banks, policy)
      assert.equal(lane.unknown,always.unknown)
      assert.equal(lane.reset,always.reset)
    }
    assert.ok(at(rows,'phase switch',banks,'repeat').missing>always.missing)
  }
})

test('cost alone can hoard stale long reads',()=>{
  const rows = cacheSweep(12)
  assert.ok(at(rows,'retired readers',8,'cost').missing > at(rows,'retired readers',8,'always').missing)
})

test('keeping a redundant trunk out of the budget beats counting its hits', () => {
  const rows = cacheSweep(2)
  const cost = at(rows, 'branching returns', 7, 'cost')
  const lfu = at(rows, 'branching returns', 7, 'lfu')
  const always = at(rows, 'branching returns', 7, 'always')
  assert.ok(cost.uncovered < lfu.uncovered, `cost ${cost.uncovered} vs lfu ${lfu.uncovered}`)
  assert.ok(lfu.uncovered < always.uncovered, `lfu ${lfu.uncovered} vs always ${always.uncovered}`)
  for (const policy of policies) {
    const wide = at(rows, 'branching returns', 9, policy)
    assert.ok(wide.uncovered < always.uncovered || policy === 'always', `${policy} gains from 9 banks`)
  }
})

test('a reset is charged as reset and unseen text stays unknown', () => {
  const rows = cacheSweep(6)
  for (const policy of policies) {
    for (const banks of [7, 8, 9]) {
      const lane = at(rows, 'resets', banks, policy)
      assert.ok(lane.reset > 0, `${policy} reset`)
      assert.ok(lane.unknown > 0, `${policy} unknown`)
      assert.equal(lane.missing + lane.reset + lane.unknown, lane.uncovered)
    }
    assert.ok(at(rows, 'resets', 7, policy).uncovered >= at(rows, 'resets', 9, policy).uncovered)
  }
  const bursty = at(rows, 'bursty one-offs', 8, 'cost')
  assert.equal(bursty.reset, 0)
  assert.ok(bursty.unknown > 0)
})

test('the seeded random control is live and reproducible', () => {
  const rows = cacheSweep(9)
  const other = cacheSweep(10)
  const lanes = (all: CacheRow[], policy: SelectPolicy) => all.filter(r => r.policy === policy).map(r => r.uncovered)
  assert.notDeepEqual(lanes(rows, 'random'), lanes(other, 'random'))
  assert.notDeepEqual(lanes(rows, 'random'), lanes(rows, 'cost'))
  assert.notDeepEqual(lanes(rows, 'random'), lanes(rows, 'always'))
  assert.deepEqual(lanes(rows, 'cost'), lanes(cacheSweep(9), 'cost'))
})

test('reuse, not budget, separates the branching and phase workloads', () => {
  const rows = cacheSweep(6)
  for (const scenario of ['branching returns', 'phase switch'] as const) {
    for (const banks of [7, 8, 9]) {
      for (const policy of policies) {
        const lane = at(rows, scenario, banks, policy)
        assert.ok(lane.restored > 0, `${scenario}/${banks}/${policy} reuses a surviving prefix`)
        assert.ok(lane.uncovered > 0, `${scenario}/${banks}/${policy} still pays for text it lost`)
      }
    }
  }
})

test('frequency and cost isolate replacement, not admission; a cold newcomer can become hot',()=>{
  for(const p of ['lfu','cost'] as const) {
    const r=replaySelect(2,p,[a,a,b,c,c])
    assert.equal(r[3].action,'admit')
    assert.equal(r[4].restored,12000)
  }
})

test('cost prices the surviving fallback for each resident, including the incoming snapshot',()=>{
  const deep:Snapshot=[[1,4000],[2,12000],[8,16000]]
  assert.deepEqual(marginalLost([deep,b,c],a),[4000,4000,12000])
})

test('changing the seed changes the order of mixed long and short returns',()=>{
  const first=traceFor(1,'mixed 200k'), other=traceFor(2,'mixed 200k')
  assert.ok(first.trace.some(s=>s!=='reset' && s.at(-1)![1]===200000))
  assert.notDeepEqual(first.trace,other.trace)
})
