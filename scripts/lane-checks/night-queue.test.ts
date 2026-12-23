// night-queue.test.ts - fixes the sweep's identity, conservation, boundary and starvation claims. Local arithmetic
// only: no clock, no service, no request content. Keys, order and the 324-cell grid are part of the contract.
import test from 'node:test'
import assert from 'node:assert/strict'
import { queueSweep } from './night-queue.ts'

const KEYS = ['scenario', 'policy', 'chunk', 'shortMs', 'switchMs', 'baseMs',
  'longMs', 'remainingMs', 'p95WaitMs', 'p95CloseMs', 'shortCount', 'drainMs', 'transitions', 'idleMs']
const SCENARIOS = ['observed', 'burst', 'overload']
const POLICIES = ['blocking', 'background', 'fair']
const DEADLINE = 300000
const BURST = [1000, 2000, 3000, 4000, 5000, 6000, 7000]

type Match = Partial<Record<(typeof KEYS)[number], string | number>>

const pick = (rows: ReturnType<typeof queueSweep>, where: Match) => {
  const hits = rows.filter(row => Object.entries(where).every(([k, v]) => row[k as keyof typeof row] === v))
  assert.equal(hits.length, 1, `expected exactly one row for ${JSON.stringify(where)}`)
  return hits[0]
}
const order = (row: ReturnType<typeof queueSweep>[number]) =>
  [SCENARIOS.indexOf(row.scenario), POLICIES.indexOf(row.policy), row.chunk, row.switchMs, row.shortMs, row.baseMs]

test('every row names exactly the aggregate keys and stays flat, integer and JSON-safe', () => {
  const rows = queueSweep([1000, 2500])
  assert.equal(rows.length, SCENARIOS.length * POLICIES.length * 2 * 3 * 2 * 3)
  for (const row of rows) {
    assert.deepEqual(Object.keys(row), KEYS)
    assert.ok(SCENARIOS.includes(row.scenario), `unexpected scenario ${row.scenario}`)
    assert.ok(POLICIES.includes(row.policy), `unexpected policy ${row.policy}`)
    for (const key of ['chunk', 'shortMs', 'switchMs', 'baseMs', 'longMs', 'remainingMs', 'shortCount'] as const) {
      assert.ok(Number.isSafeInteger(row[key]), `${key} must be a whole number of ms`)
    }
    assert.ok(row.longMs > 0, 'completion is always reported')
    assert.ok(row.remainingMs >= 0 && row.remainingMs <= row.baseMs, 'remaining work is bounded by the read')
    for (const key of ['p95WaitMs', 'p95CloseMs'] as const) {
      const value = row[key]
      assert.ok(value === null || Number.isSafeInteger(value), `${key} must be a whole number of ms or null`)
      assert.equal(value === null, row.shortCount === 0, `${key} is null exactly when no short job exists`)
    }
    assert.deepEqual(JSON.parse(JSON.stringify(row)), row)
  }
})

test('rows ascend by scenario, policy, chunk, switch cost, short duration and anchor', () => {
  const rows = queueSweep([])
  for (let i = 1; i < rows.length; i++) {
    const before = order(rows[i - 1])
    const now = order(rows[i])
    const differs = before.findIndex((v, d) => v !== now[d])
    assert.ok(differs >= 0, `row ${i} repeats row ${i - 1}`)
    assert.ok(now[differs] > before[differs], `row ${i} must follow row ${i - 1}`)
  }
  assert.deepEqual([...new Set(rows.map(r => r.chunk))], [1024, 2048])
  assert.deepEqual([...new Set(rows.map(r => r.switchMs))], [0, 10, 20])
  assert.deepEqual([...new Set(rows.map(r => r.shortMs))], [250, 2000])
  assert.deepEqual([...new Set(rows.map(r => r.baseMs))], [213518, 266898, 281249])
})

test('an empty window is reported, not dropped: no shorts, no percentiles, the whole read', () => {
  const observed = queueSweep([]).filter(row => row.scenario === 'observed')
  assert.ok(observed.length > 0)
  for (const row of observed) {
    assert.equal(row.shortCount, 0)
    assert.equal(row.p95WaitMs, null)
    assert.equal(row.p95CloseMs, null)
    assert.equal(row.longMs, row.baseMs)
    assert.equal(row.remainingMs, 0)
  }
})

test('the observed scenario uses the caller window as arrivals and copies no time into the rows', () => {
  const arrivals = [12345, 54321, 234567]
  const rows = queueSweep(arrivals)
  for (const row of rows.filter(r => r.scenario === 'observed')) assert.equal(row.shortCount, arrivals.length)
  const text = JSON.stringify(rows.filter(r => r.scenario === 'observed'))
  for (const at of arrivals) assert.ok(!text.includes(String(at)), `arrival ${at} leaked into the rows`)
})

test('the burst is seven short jobs in the first seven seconds; overload arrives past capacity', () => {
  const rows = queueSweep([])
  for (const row of rows.filter(r => r.scenario === 'burst')) assert.equal(row.shortCount, BURST.length)
  for (const row of rows.filter(r => r.scenario === 'overload')) {
    assert.ok(row.shortCount >= 300, 'sustained pressure spreads across the whole window')
  }
})

test('a blocking executor finishes the read at exactly baseMs and pays one switch per waiting group', () => {
  const rows = queueSweep(BURST)
  for (const row of rows.filter(r => r.policy === 'blocking')) {
    assert.equal(row.longMs, row.baseMs, 'no preemption means the read ends at its anchor')
    assert.equal(row.remainingMs, 0, 'the read is finished before the five-minute deadline')
  }
  const at = (chunk: number, shortMs: number, baseMs: number, switchMs: number) =>
    pick(rows, { scenario: 'burst', policy: 'blocking', chunk, shortMs, baseMs, switchMs })
  for (const chunk of [1024, 2048] as const)
    for (const shortMs of [250, 2000] as const)
      for (const baseMs of [213518, 266898, 281249] as const) {
        const free = at(chunk, shortMs, baseMs, 0)
        for (const switchMs of [10, 20] as const) {
          assert.equal(at(chunk, shortMs, baseMs, switchMs).p95WaitMs, free.p95WaitMs! + switchMs,
            'one transition, charged once, before the first short job')
        }
      }
})

test('a yielding executor spends exactly the reader, the shorts and whole round trips', () => {
  for (const row of queueSweep(BURST).filter(r => r.scenario === 'burst' && r.policy !== 'blocking')) {
    const extra = row.longMs - (row.baseMs + row.shortCount * row.shortMs)
    assert.ok(extra >= 0, 'shorts served ahead of the read cannot shorten it')
    if (row.switchMs === 0) assert.equal(extra, 0, 'with no switch cost the read ends at baseMs + n * shortMs')
    else {
      assert.equal(extra % row.switchMs, 0, 'time beyond work is whole switch costs')
      assert.equal((extra / row.switchMs) % 2, 0, 'a preemption leaves and returns')
    }
  }
})

test('waiting and closing stay distinct: closing is waiting plus the short job itself', () => {
  for (const row of queueSweep([1500, 2000])) {
    if (row.p95WaitMs === null) continue
    assert.equal(row.p95WaitMs + row.shortMs, row.p95CloseMs, `${row.scenario}/${row.policy}`)
  }
})

test('one short job arriving at 1.5 s starves under blocking and is picked up at a chunk boundary', () => {
  const rows = queueSweep([1500])
  const both = { scenario: 'observed', chunk: 2048, switchMs: 0, shortMs: 250, baseMs: 266898 } as const
  const blocked = pick(rows, { ...both, policy: 'blocking' })
  assert.equal(blocked.p95WaitMs, both.baseMs - 1500)
  const background = pick(rows, { ...both, policy: 'background' })
  const wait = background.p95WaitMs ?? -1
  assert.ok(wait > 0 && wait < 3000, 'the first chunk boundary is under three seconds away')
  assert.equal(background.p95CloseMs, wait + 250, 'it then closes one short job later')
  assert.equal(background.longMs, both.baseMs + 250, 'and the read resumes and ends one job later')
})

test('chunk size interacts with fair group rounding; it is not a monotonic improvement', () => {
  const rows = queueSweep(BURST)
  for (const policy of ['background', 'fair'] as const)
    for (const shortMs of [250, 2000])
      for (const baseMs of [213518, 266898, 281249]) {
        const fine = pick(rows, { scenario: 'burst', policy, chunk: 1024, switchMs: 0, shortMs, baseMs })
        const coarse = pick(rows, { scenario: 'burst', policy, chunk: 2048, switchMs: 0, shortMs, baseMs })
        if (policy==='fair' && baseMs===213518 && shortMs===2000) {
          assert.equal(fine.p95WaitMs,12651)
          assert.equal(coarse.p95WaitMs,11558)
          continue
        }
        assert.ok(fine.p95WaitMs! <= coarse.p95WaitMs!, `${policy}/${shortMs}/${baseMs}`)
      }
})

test('overload: blocking finishes the read and starves shorts, the yielding policies reverse it', () => {
  const rows = queueSweep(BURST)
  for (const row of rows.filter(r => r.scenario === 'overload')) {
    assert.ok(row.p95WaitMs! > row.baseMs / 4, 'no single executor clears twice its capacity')
    if (row.policy === 'blocking') {
      assert.equal(row.remainingMs, 0)
      assert.ok(row.p95WaitMs! > 200000, 'shorts wait behind the whole read')
    } else {
      assert.ok(row.remainingMs > 0, 'the reader is still unfinished at the five-minute deadline')
      assert.ok(row.longMs > DEADLINE, 'completion past the deadline is reported, not censored')
      // The read is charged the transitions around its own work: one departure and no return is total starvation.
      const spare = row.drainMs - (row.baseMs + row.shortCount * row.shortMs)
      if (row.switchMs === 0) assert.equal(spare, 0)
      else if (row.policy === 'background') assert.equal(spare, row.switchMs, 'the read never starts before the queue drains')
      else assert.ok(spare / row.switchMs > 1, 'fairness returns the reader to work between groups')
    }
  }
})

test('under overload fairness leaves the reader further along than pure yielding at the same cost', () => {
  const rows = queueSweep(BURST)
  for (const chunk of [1024, 2048] as const)
    for (const switchMs of [0, 10, 20] as const)
      for (const shortMs of [250, 2000] as const)
        for (const baseMs of [213518, 266898, 281249] as const) {
          const cell = { scenario: 'overload', chunk, switchMs, shortMs, baseMs } as const
          const fair = pick(rows, { ...cell, policy: 'fair' })
          const background = pick(rows, { ...cell, policy: 'background' })
          assert.ok(fair.remainingMs < background.remainingMs, `fair/${chunk}/${switchMs}/${shortMs}/${baseMs}`)
          assert.ok(fair.drainMs >= background.drainMs, 'charging extra switches cannot reduce total busy work')
        }
})

test('the window is bounded at both ends and must ascend', () => {
  assert.doesNotThrow(() => queueSweep([0, 0, 299999]))
  for (const bad of [[-1], [DEADLINE], [0, 1000, 999], [Number.NaN], [Number.POSITIVE_INFINITY], [0.5, 0.25]]) {
    assert.throws(() => queueSweep(bad), `expected rejection of ${bad.join()}`)
  }
  assert.throws(() => queueSweep('nope' as unknown as number[]))
})

test('the sweep is deterministic and bounded', () => {
  const first = queueSweep([1000, 2000, 3000])
  assert.deepEqual(queueSweep([1000, 2000, 3000]), first)
  assert.equal(first.length, 324)
})

test('fair keeps making progress even behind a simultaneous flood',()=>{
  for(const r of queueSweep(Array(500).fill(0))) {
    if(r.scenario==='observed' && r.policy==='fair' && r.shortMs===2000)
      assert.ok(r.baseMs-r.remainingMs>=70000, 'reader completes at least 70s of service by 300s')
  }
})

test('a hypothetical 25% faster read can change deadline outcome at the same load',()=>{
  const rows = queueSweep(Array.from({length:25},(_,i)=>1000+i*4000))
  const key = {scenario:'observed',policy:'background',chunk:1024,switchMs:10,shortMs:2000}
  assert.ok(pick(rows,{...key,baseMs:266898}).longMs > DEADLINE)
  assert.ok(pick(rows,{...key,baseMs:Math.round(266898/1.25)}).longMs < DEADLINE)
})

test('all reader, short, transition and idle time reconciles to final drain, not reader finish',()=>{
  for (const arrivals of [[],[299999],[0,0,2,10572,299990],Array(300).fill(1)])
    for(const r of queueSweep(arrivals)){
      assert.ok(r.longMs<=r.drainMs)
      assert.equal(r.drainMs,r.baseMs+r.shortCount*r.shortMs+r.transitions*r.switchMs+r.idleMs)
    }
})
