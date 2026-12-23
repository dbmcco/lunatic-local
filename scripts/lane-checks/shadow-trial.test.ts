import test from 'node:test'
import assert from 'node:assert/strict'
import { compare } from './shadow-trial.ts'

const full = [1,2,3,4,5,6,7,8].map(id => [[id,200000] as const])
const scan = [[[9,1736] as const]]
const ninth = [[[10,200000] as const]]

test('same warm start: the sign flips when a newcomer becomes the new working set', () => {
  assert.deepEqual(compare(8,full,[...scan,full[0]]), {always:201736,repeat:1736})
  assert.deepEqual(compare(8,full,[...ninth,...ninth]), {always:200000,repeat:400000})
  assert.deepEqual(compare(9,full,[...scan,full[0]]), {always:1736,repeat:1736})
})

test('warm-up is replayed, not scored, and a reset defeats both policies', () => {
  assert.deepEqual(compare(8,[],full), {always:1600000,repeat:1600000})
  assert.deepEqual(compare(8,full,[]), {always:0,repeat:0})
  assert.deepEqual(compare(8,[...full,'reset',full[0]],['reset',full[0]]),
    {always:200000,repeat:200000})
})
