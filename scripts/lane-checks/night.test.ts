import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate } from './night.ts'

const windows = Array.from({length:12},(_,i) => i===2 ? [0,1001,299999] : [])
test('runner accepts only bounded sorted five-minute relative timestamps',()=>{
  for(const bad of [[-1],[300000],[9,7],[.5],[NaN],['text'],[1,'2']]) {
    assert.throws(()=>evaluate({seed:1,windows:[bad,...windows.slice(1)]}))
  }
  assert.throws(()=>evaluate({seed:1,windows:[]}))
  assert.throws(()=>evaluate({seed:-1,windows}))
  assert.throws(()=>evaluate({seed:1,windows,agent:'no'}))
})

test('one run includes all twelve seeds and windows, matched controls and no arrival list',()=>{
  const out=evaluate({seed:500,windows})
  assert.deepEqual([...new Set(out.cache.map(x=>x.seed))],Array.from({length:12},(_,i)=>500+i))
  assert.ok(new Set(out.cache.map(x=>x.policy)).size>=5)
  assert.equal(new Set(out.queue.map(x=>x.policy)).size,3)
  const actual=out.queue.filter(x=>x.scenario==='observed')
  assert.equal(new Set(actual.map(x=>x.bucket)).size,12)
  assert.ok(actual.every(x=>x.shortCount===(x.bucket===2?3:0)))
  for(const row of [...out.cache,...out.queue])
    assert.ok(Object.values(row).every(v=>v===null||typeof v==='string'||Number.isFinite(v)))
})
