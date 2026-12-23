// Synthetic admission sensitivity. Counts are input tokens without a restore, not latency.
import { replay, type Snapshot } from './shadow.ts'

type Arrival = Snapshot | 'reset'

export function compare(banks:number, warm:readonly Arrival[], score:readonly Arrival[]) {
  const trace = [...warm,...score]
  const skip = warm.filter(x => x!=='reset').length
  function uncovered(policy:'always'|'repeat') {
    return replay(banks,policy,trace).slice(skip)
      .reduce((n,r) => n+r.missing+r.reset+r.unknown,0)
  }
  return {always:uncovered('always'),repeat:uncovered('repeat')}
}

if (import.meta.main) {
  const old = [[1,200000]] as const, next = [[2,200000]] as const
  const desks = Array.from({length:7},(_,i) => [[10+i,1736]] as const)
  const warm = [old,...desks]
  const burst = Array.from({length:7},(_,i) => [[20+i,1736]] as const)
  const cases: Record<string,readonly Arrival[]> = {
    steady:[old,...desks],
    transient:[burst[0],old],
    scan:[...burst,old,...desks],
    switch:[next,next],
    reset:['reset',old],
  }
  for (const banks of [7,8,9]) {
    for (const [name,score] of Object.entries(cases)) {
      console.log(JSON.stringify({banks,name,...compare(banks,warm,score)}))
    }
  }
}
