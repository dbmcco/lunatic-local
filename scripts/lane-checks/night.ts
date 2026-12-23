// stdin protocol for night.py. No raw service log or identities here.
import { readFileSync } from 'node:fs'
import { cacheSweep } from './night-cache.ts'
import { queueSweep } from './night-queue.ts'

export function evaluate(input: unknown) {
  if (!input || typeof input !== 'object' || Object.keys(input).sort().join(',') !== 'seed,windows')
    throw Error('expected seed and windows only')
  const {seed,windows} = input as {seed:number,windows:number[][]}
  if (!Number.isSafeInteger(seed) || seed<=0 || seed>0x7fffffff-12 ||
      !Array.isArray(windows) || windows.length!==12) throw Error('invalid round')
  for (const w of windows) {
    if (!Array.isArray(w) || w.length>10000 ||
        w.some((ms,i)=>!Number.isInteger(ms)||ms<0||ms>=300000||(i>0&&ms<w[i-1])))
      throw Error('invalid arrivals')
  }
  const cache = windows.flatMap((_,i)=>cacheSweep(seed+i).map(row=>({...row,seed:seed+i})))
  const queue = windows.flatMap((w,bucket)=>queueSweep(w)
    .filter(r=>r.scenario==='observed' || bucket===0)
    .map(row=>({...row,bucket:row.scenario==='observed'?bucket:-1})))
  if (!cache.length || !queue.length || [...cache,...queue].some(row=>
    Object.values(row).some(v=>v!==null && typeof v!=='string' && !Number.isFinite(v))))
    throw Error('invalid output')
  return {cache,queue}
}

if (import.meta.main) {
  process.stdout.write(JSON.stringify(evaluate(JSON.parse(readFileSync(0,'utf8')))))
}
