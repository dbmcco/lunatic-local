// night-queue.ts - offline single-executor timing sweep. Pure arithmetic over relative arrival times: no clock,
// no request content, no service, no file or network I/O. Wording and accounting follow
// design/shadow-cache/night/essence.md; night-queue.test.ts fixes the exact semantics.

export type Policy = 'blocking' | 'background' | 'fair'
export type Scenario = 'observed' | 'burst' | 'overload'
export type QueueRow = {
  scenario: Scenario
  policy: Policy
  chunk: number
  shortMs: number
  switchMs: number
  baseMs: number
  longMs: number
  remainingMs: number
  p95WaitMs: number | null
  p95CloseMs: number | null
  shortCount: number
  drainMs: number
  transitions: number
  idleMs: number
}
type Work = Pick<QueueRow, 'longMs' | 'remainingMs' | 'p95WaitMs' | 'p95CloseMs' | 'shortCount' | 'drainMs' | 'transitions' | 'idleMs'>

const UNITS = 200000 // one anchored 200k first-content read, in reader work units
const DEADLINE = 300000 // five minutes from the start, ms
const CHUNKS = [1024, 2048] as const
const SWITCHES = [0, 10, 20] as const
const SHORTS = [250, 2000] as const
const BASES = [213518, 266898, 281249] as const // 25% faster counterfactual, then two historical anchors
const POLICIES = ['blocking', 'background', 'fair'] as const
const SCENARIOS = ['observed', 'burst', 'overload'] as const
// Seven short jobs at +1..7 s, the matched burst the essence example names.
const BURST = [1000, 2000, 3000, 4000, 5000, 6000, 7000]
// Sustained pressure: one short job every half short job, i.e. twice one executor's capacity.
const overload = (shortMs: number): number[] =>
  Array.from({ length: Math.ceil(DEADLINE / (shortMs / 2)) }, (_, i) => i * (shortMs / 2))

/** Arrival times are relative ms inside the observed window and ascend; equal times are two jobs in one ms. */
const check = (arrivalsMs: readonly number[]): void => {
  if (!Array.isArray(arrivalsMs)) throw new Error('arrivals must be an array of relative ms')
  let prev = 0
  for (const at of arrivalsMs) {
    if (typeof at !== 'number' || !Number.isFinite(at)) throw new Error('arrival must be a finite relative ms')
    if (at < 0 || at >= DEADLINE) throw new Error('arrival must fall inside the first five minutes')
    if (at < prev) throw new Error('arrivals must ascend by relative ms')
    prev = at
  }
}

const p95 = (values: readonly number[]): number | null => {
  if (values.length === 0) return null
  const sorted = [...values].sort((x, y) => x - y)
  return sorted[Math.ceil(0.95 * sorted.length) - 1]
}

/**
 * One executor serves one 200k read in `chunk`-sized slices and a FIFO queue of short jobs. Slicing only fixes when
 * the reader may yield, so the read always costs `baseMs` in total. `blocking` never yields until the read is done;
 * `background` yields at every boundary where shorts wait; `fair` yields at such a boundary but then runs one slice
 * before it may yield again, so each short group is followed by guaranteed reader progress. Start counts as such a
 * boundary: a queue already waiting at t=0 keeps a yielding reader from reading at all until that queue drains.
 * Every transition between the reader and the short queue is charged `switchMs`; a transition out of an idle gap is
 * not, because nothing was running. Waits, closes and the read are measured from `now`, so no time is created or lost.
 */
const simulate = (
  policy: Policy,
  arrivals: readonly number[],
  chunk: number,
  shortMs: number,
  switchMs: number,
  baseMs: number,
): Work => {
  const slices = Math.ceil(UNITS / chunk)
  const sliceMs = Math.floor((baseMs * chunk) / UNITS)
  const lastSliceMs = baseMs - sliceMs * (slices - 1)
  const queue: number[] = []
  const waits: number[] = []
  const closes: number[] = []
  let transitions = 0, idleMs = 0
  let now = 0
  let next = 0
  let done = 0
  let kind: 'none' | 'reader' | 'short' = 'none'
  let justServed = false
  let readerBeforeDeadline = 0
  let longMs = 0
  // Each pass either serves a whole waiting group, runs one slice, or jumps to the next arrival, so the schedule
  // settles in well under this bound; the bound keeps a bad input from spinning.
  for (let pass = 0; ; pass++) {
    if (pass > 4 * (arrivals.length + slices) + 8) throw new Error('executor schedule did not settle')
    while (next < arrivals.length && arrivals[next] <= now) queue.push(arrivals[next++])
    const reading = done < slices
    if (!reading && queue.length === 0) {
      if (next === arrivals.length) break
      idleMs += arrivals[next]-now
      now = arrivals[next]
      kind = 'none' // an idle gap ends the previous context
      continue
    }
    const yieldNow = reading && queue.length > 0 && policy !== 'blocking' && (policy === 'background' || !justServed)
    if (yieldNow || (!reading && queue.length > 0)) {
      if (kind !== 'none' && kind !== 'short') { now += switchMs; transitions++ }
      kind = 'short'
      // An unbounded batch would let a flood consume the entire budget.
      // Target one reader slice per three slices' worth of FIFO work.
      const cap = reading && policy==='fair' ? Math.max(1,Math.floor(3*sliceMs/shortMs)) : queue.length
      for (const at of queue.splice(0, cap)) {
        waits.push(now - at)
        now += shortMs
        closes.push(now - at)
      }
      justServed = true
      continue
    }
    if (kind !== 'none' && kind !== 'reader') { now += switchMs; transitions++ }
    kind = 'reader'
    const start = now
    now += done === slices - 1 ? lastSliceMs : sliceMs
    readerBeforeDeadline += Math.max(0, Math.min(now, DEADLINE) - start)
    done++
    justServed = false
    if (done === slices) longMs = now
  }
  return {
    longMs,
    remainingMs: Math.max(0, baseMs - readerBeforeDeadline),
    p95WaitMs: p95(waits),
    p95CloseMs: p95(closes),
    shortCount: arrivals.length,
    drainMs: now, transitions, idleMs,
  }
}

/**
 * Sweeps three scenarios (the caller's observed window, the matched seven-job burst, sustained overload) against
 * three disciplines, two slice sizes, three switch costs, two short durations and the counterfactual and two prior read anchors. Rows are
 * paired aggregates in a fixed order; no arrival time is copied into them.
 */
export function queueSweep(arrivalsMs: number[]): QueueRow[] {
  check(arrivalsMs)
  const rows: QueueRow[] = []
  for (const scenario of SCENARIOS)
    for (const policy of POLICIES)
      for (const chunk of CHUNKS)
        for (const switchMs of SWITCHES)
          for (const shortMs of SHORTS)
            for (const baseMs of BASES) {
              const arrivals =
                scenario === 'observed' ? arrivalsMs : scenario === 'burst' ? BURST : overload(shortMs)
              rows.push({
                scenario,
                policy,
                chunk,
                shortMs,
                switchMs,
                baseMs,
                ...simulate(policy, arrivals, chunk, shortMs, switchMs, baseMs),
              })
            }
  return rows
}
