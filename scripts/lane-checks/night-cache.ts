// night-cache.ts - paired cache-budget sweep over fixed synthetic workloads. Seeded, CPU-only, no prompts,
// clock, file or network; every row is a local aggregate. Accounting and wording follow shadow.ts:
// always/repeat lanes call its replay unchanged, and night-cache.test.ts proves the local selector matches it.
// design/shadow-cache/night/essence.md fixes the questions; the test file fixes the exact semantics.
import { replay, replayWith, type Policy, type ReplayRow, type Snapshot } from './shadow.ts'

export type SelectPolicy = Policy | 'lfu' | 'cost' | 'random'
export type Scenario = 'bursty one-offs' | 'phase switch' | 'branching returns' | 'resets' | 'mixed 200k' | 'retired readers'
export type CacheRow = {
  scenario: Scenario
  banks: number
  policy: SelectPolicy
  reads: number
  input: number
  restored: number
  uncovered: number
  missing: number
  reset: number
  unknown: number
}

const scenarios: readonly Scenario[] = ['bursty one-offs', 'phase switch', 'branching returns', 'resets', 'mixed 200k', 'retired readers']
const policies: readonly SelectPolicy[] = ['always', 'repeat', 'lfu', 'cost', 'random']
const budgets = [7, 8, 9] as const

const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0

const mulberry = (seed: number): (() => number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
/** Lane-local seed: a lane's draws must not depend on which other lanes ran first. */
const mix = (seed: number, tag: string, salt = 0): number => {
  let h = seed >>> 0
  for (let i = 0; i < tag.length; i++) h = Math.imul(h ^ tag.charCodeAt(i), 0x01000193) >>> 0
  return (h ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0
}

/**
 * Chains of one trace-local lineage: ID k sits at 4000*k, and the odd IDs from 3 up are sibling branches of 2,
 * so branches share a 8000-token trunk but not their tail. `session` chains share nothing and start at 200.
 */
const chain = (...ids: number[]): Snapshot => ids.map((id, i) => [id, 4000 * (i + 1)] as const)
const TRUNK = chain(1) // 4000
const BASE = chain(1, 2) // 8000
const BRANCH_A = chain(1, 2, 3, 4) // 16000
const BRANCH_B = chain(1, 2, 5, 6) // 16000, sibling of BRANCH_A below 2
const branch = (id: number): Snapshot => chain(1, 2, id)
const session = (root: number, depth: number): Snapshot => chain(root, root + 1, root + 2).slice(0, depth)
const BRANCHES = [3, 5, 7, 9, 11, 13, 15].map(branch)

/**
 * One workload per scenario, shared by every policy and budget (matched warm), split into a serial warm prefix
 * and the scored part that follows it. Only the scored part is summed, so a cold start cannot vote twice.
 */
export function traceFor(seed: number, scenario: Scenario): { trace: readonly (Snapshot | 'reset')[]; warm: number } {
  if (!count(seed)) throw new Error('seed must be a positive integer')
  if (!scenarios.includes(scenario)) throw new Error('unknown scenario')
  const draw = mulberry(mix(seed, scenario))
  const warm: (Snapshot | 'reset')[] = []
  const scored: (Snapshot | 'reset')[] = []
  let nextId = 101
  const oneoff = (): Snapshot => [[nextId++, [4000, 8000, 12000, 20000][Math.floor(draw() * 4)]!]]
  const noise = (n: number): Snapshot[] => Array.from({ length: n }, oneoff)
  // One pass of the branching workload: return to a long branch and to the inner checkpoint that the branch
  // already covers, reach a sibling branch that restores only the shared trunk, then overflow the budget with
  // cold branches and re-read the sibling and the inner checkpoint.
  const returnBlock = (): (Snapshot | 'reset')[] =>
    [BRANCH_A, BRANCH_A, BASE, BASE, BRANCH_B, ...BRANCHES.slice(2), BRANCH_B, BASE]
  switch (scenario) {
    case 'retired readers': {
      // The old deep readers never return. A pure cost estimate can hoard them.
      const old:Snapshot[] = Array.from({length:3},(_,i)=>[[300+i,200000]])
      const active:Snapshot[] = Array.from({length:7},(_,i)=>[[310+i,1736]])
      warm.push(...old,...old)
      for(let round=0;round<5;round++) {
        const first=Math.floor(draw()*active.length)
        scored.push(...active.slice(first),...active.slice(0,first))
      }
      break
    }
    case 'mixed 200k': {
      // One reader, a middle edit, seven small histories and a phase change.
      const reader: Snapshot = [[400,98317],[401,200000]]
      const edit: Snapshot = [[400,98317],[402,200000]]
      const desks: Snapshot[] = Array.from({length:7},(_,i)=>[[410+i,1736]])
      warm.push(reader,...desks)
      for (let block=0;block<8;block++) {
        scored.push(...noise(Math.floor(draw()*5)))
        for(let i=0;i<7;i++) scored.push(desks[Math.floor(draw()*7)])
        scored.push(block<4 ? reader : edit)
      }
      break
    }
    case 'bursty one-offs':
      // Warm: one admission and one hit. Scored: each block re-reads the working set, then floods more
      // one-off reads than any budget can hold, so every admission policy has to choose what to keep.
      warm.push(BRANCH_A, BRANCH_A)
      for (let block = 0; block < 3; block++) {
        scored.push(BRANCH_A, ...noise(9 + Math.floor(draw() * 3)))
      }
      break
    case 'phase switch':
      // Warm establishes a nine-chain phase-one set. The scored part switches to five chains that share no
      // checkpoint ID with it, then returns to phase one: whichever set was kept is what gets charged.
      for (const held of [...BRANCHES, BASE, TRUNK]) warm.push(held, held)
      for (const fresh of [session(200, 3), session(210, 3), session(220, 2), session(230, 3), session(240, 2)]) {
        scored.push(fresh, fresh, fresh, oneoff())
      }
      for (const held of [...BRANCHES, BASE, TRUNK]) scored.push(held, held)
      break
    case 'branching returns':
      // Warm keeps the inner checkpoint. Each block returns to a long branch and to that inner checkpoint,
      // reaches a sibling branch that restores only the shared trunk, then adds more cold branches than a
      // budget can hold, and finally re-reads what survived.
      warm.push(BASE, BASE)
      for (let block = 0; block < 3; block++) scored.push(...returnBlock(), ...noise(1 + Math.floor(draw() * 2)))
      break
    case 'resets':
      // The same block twice with a reset between. Known text read after a reset belongs to reset, never-seen
      // text stays unknown, and nothing kept before the reset can serve the second block.
      warm.push(BASE, BASE)
      scored.push(...returnBlock(), ...noise(1), 'reset', ...returnBlock(), ...noise(1))
      break
  }
  return { trace: [...warm, ...scored], warm: warm.length }
}

// If each existing history returned once after this admission, what prefix
// would be lost by replacing it? Incoming and surviving banks are fallbacks.
// This is a token-cost proxy, not a forecast or an elapsed time estimate.
export function marginalLost(residents:readonly Snapshot[], arrival:Snapshot):number[] {
  const copies = new Map<number,number>()
  for(const s of [...residents,arrival]) for(const [id] of s)
    copies.set(id,(copies.get(id)??0)+1)
  return residents.map(s=>{
    let fallback = 0
    for(const [id,pos] of s) if(copies.get(id)!>1) fallback=pos
    return s[s.length-1][1]-fallback
  })
}

// Hold admission constant for LFU and cost. Random flips a fair coin on
// admission only; it uses the same LRU eviction as always and repeat.
export function replaySelect(banks:number,policy:SelectPolicy,trace:readonly (Snapshot|'reset')[],seed=1):ReplayRow[] {
  if (!policies.includes(policy)) throw Error('unknown policy')
  if (!Number.isSafeInteger(seed)) throw Error('invalid seed')
  if (policy==='always' || policy==='repeat') return replay(banks,policy,trace)
  const draw=mulberry(seed)
  return replayWith(banks,trace,(occupied,arrival)=>{
    if (policy==='random') return draw()<0.5 ? 0 : null
    const loss=policy==='lfu' ? occupied.map(b=>b.hits)
      : marginalLost(occupied.map(b=>b.snapshot),arrival)
    return loss.indexOf(Math.min(...loss))
  })
}

const sumLane = (scenario: Scenario, banks: number, policy: SelectPolicy, rows: readonly ReplayRow[]): CacheRow => {
  let restored = 0, missing = 0, reset = 0, unknown = 0
  for (const row of rows) {
    restored += row.restored
    missing += row.missing
    reset += row.reset
    unknown += row.unknown
  }
  return {
    scenario, banks, policy, reads: rows.length,
    input: restored + missing + reset + unknown, restored,
    uncovered: missing + reset + unknown, missing, reset, unknown,
  }
}

/**
 * One row per scenario × fixed budget (7, 8, 9) × policy, over the scored part of that scenario's trace only.
 * `input` is every post-warm input token; `uncovered` is the part of it that had to be read again because it
 * was missing since the last reset, only known before a reset, or never seen.
 */
export function cacheSweep(seed: number): CacheRow[] {
  if (!count(seed)) throw new Error('seed must be a positive integer')
  const rows: CacheRow[] = []
  for (const scenario of scenarios) {
    const { trace, warm } = traceFor(seed, scenario)
    const scored = trace.slice(0, warm).filter(event => event !== 'reset').length
    for (const banks of budgets) {
      for (const policy of policies) {
        const lane = policy === 'always' || policy === 'repeat'
          ? replay(banks, policy, trace)
          : replaySelect(banks, policy, trace, mix(seed, scenario, banks))
        rows.push(sumLane(scenario, banks, policy, lane.slice(scored)))
      }
    }
  }
  return rows
}
