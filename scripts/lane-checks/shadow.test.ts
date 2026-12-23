import test from 'node:test'
import assert from 'node:assert/strict'
import { replay, type Snapshot } from './shadow.ts'

const a = [[1,4000],[2,12000]] as const
const b = [[1,4000],[3,8000]] as const
const c = [[4,12000]] as const

test('count only the missing suffix beyond a surviving compatible checkpoint', () => {
  const rows = replay(1, 'always', [a,b,a,c])
  assert.deepEqual(rows.map(r => [r.restored,r.missing,r.reset,r.unknown]), [
    [0,0,0,12000],[4000,0,0,4000],[4000,8000,0,0],[0,0,0,12000],
  ])
})

test('reset and displacement can both contribute, without double counting', () => {
  const rows = replay(1, 'always', [a,'reset',b,c,a])
  assert.deepEqual(rows.map(r => [r.restored,r.missing,r.reset,r.unknown]), [
    [0,0,0,12000],[0,0,4000,4000],[0,0,0,12000],[0,4000,8000,0],
  ])
})

test('full hits refresh recency, not arrival order; two banks stay bounded', () => {
  assert.deepEqual(replay(2, 'always', [a,b,a,c,a,b]).map(r => r.restored),
    [0,4000,12000,0,12000,4000])
})

test('prior terminal sight, not a shared base or the current request, permits admission', () => {
  const rows = replay(1, 'repeat', [a,b,a,b,b,'reset',a,b])
  assert.deepEqual(rows.map(r => r.action), ['admit','bypass','hit','admit','hit','admit','bypass'])
  assert.equal(rows[3].missing,4000)
  assert.equal(rows[3].restored,4000)
  assert.equal(rows[6].reset,4000)
})

test('same ID cannot describe a different offset or lineage', () => {
  for (const bad of [[],[[0,3]],[[1,0]],[[1,4000],[2,4000]],[[2,12000]],[[1,5000]],
    [[9,4000],[2,12000]],[[1,4000,123]],[[1.5,33]],[[1,Infinity]]]) {
    assert.throws(() => replay(1,'always',[a,bad as unknown as Snapshot]))
  }
  assert.throws(() => replay(0,'always',[]))
  assert.throws(() => replay(1.5,'always',[]))
  assert.throws(() => replay(1,'unknown' as 'always',[a]))
})

test('finite exhaustive traces conserve tokens and do not peek at future arrivals', () => {
  for (const policy of ['repeat','always'] as const) {
    for (let bits=0;bits<1024;bits++) {
      const trace = Array.from({length:5},(_,i) => ([a,b,c,'reset'] as const)[(bits >> (2*i)) & 3])
      const rows = replay(2,policy,trace)
      const prefix = replay(2,policy,trace.slice(0,4))
      assert.deepEqual(rows.slice(0,prefix.length),prefix)
      const reads = trace.filter(x => x!=='reset')
      assert.equal(reads.length,rows.length)
      rows.forEach(({restored,missing,reset,unknown},i) => {
        assert.ok(Math.min(restored,missing,reset,unknown)>=0)
        assert.equal(restored+missing+reset+unknown,reads[i].at(-1)![1])
      })
    }
  }
})

test('a shorter full hit refreshes the longer backing bank without displacing its tail', () => {
  for (const policy of ['always','repeat'] as const) {
    const head = [[1,4000]] as const
    const rows = replay(2,policy,[a,c,head,[[5,5000]],a])
    assert.equal(rows[2].action,'hit')
    assert.equal(rows[4].restored,12000)
  }
})

test('prior sight of an inner checkpoint is not a repeat of that terminal request', () => {
  const rows = replay(1,'repeat',[a,c,c,[[1,4000]]])
  assert.equal(rows[3].action,'bypass')
})
