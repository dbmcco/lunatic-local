// shadow.ts - offline replay of checkpoint arrival traces. Pure TypeScript over fixed synthetic events: no
// prompts, tokens, agent names, network, config, service or file I/O. Accounting and wording follow
// design/shadow-cache/essence.md; shadow.test.ts fixes the exact semantics.
export type Pair = readonly [id: number, position: number]
export type Snapshot = readonly Pair[]
export type Policy = 'always' | 'repeat'
export type Action = 'admit' | 'bypass' | 'hit'
export type ReplayRow = { restored: number; missing: number; reset: number; unknown: number; action: Action }

type Parentage = Map<number, { parent: number | null; at: number }>

const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0
/**
 * One snapshot is one ascending chain of [ID, position] pairs ending at the input length. IDs are trace-local,
 * so an ID keeps the same parent and position wherever it appears; a fresh ID takes the pair before it here.
 * A shorter snapshot cannot skip a known ancestor, and length or recency never imply compatibility.
 */
const check = (s: Snapshot, known: Parentage): void => {
  if (!Array.isArray(s) || s.length === 0) throw new Error('snapshot must list at least one checkpoint')
  let parent: number | null = null
  let at = 0
  for (const pair of s) {
    if (!Array.isArray(pair) || pair.length !== 2) throw new Error('checkpoint must be [ID, position]')
    const [id, pos] = pair
    if (!count(id)) throw new Error('checkpoint ID must be a positive integer')
    if (!count(pos) || pos <= at) throw new Error('checkpoint positions must ascend')
    const seen = known.get(id)
    if (seen === undefined) known.set(id, { parent, at: pos })
    else if (seen.parent !== parent || seen.at !== pos) throw new Error('ID cannot change parent or position')
    parent = id
    at = pos
  }
}

/**
 * Replays ordered arrivals against `banks` resident snapshots. Each read is charged
 * restored + missing + reset + unknown = input length: restored is the longest resident chain prefix,
 * missing was known since the last reset, reset was known only before it, unknown was never seen.
 * A reset clears epoch and residents, never the evidence behind `ever`. Only a full hit refreshes recency.
 */
export function replay(banks: number, policy: Policy, trace: readonly (Snapshot | 'reset')[]): ReplayRow[] {
  if (!count(banks)) throw new Error('banks must be a positive integer')
  if (policy !== 'always' && policy !== 'repeat') throw new Error('unknown admission policy')
  return replayWith(banks, trace, (_,__,repeat) => policy === 'always' || repeat ? 0 : null)
}

// Experimental controls see only the current arrival, prior terminal sight and
// current occupants, oldest first. Return a victim index or null to bypass.
type Bank = {snapshot:Snapshot; points:Set<number>; hits:number}
type Select = (banks:readonly Readonly<Bank>[],arrival:Snapshot,repeat:boolean) => number | null
export function replayWith(banks:number, trace:readonly (Snapshot|'reset')[], select:Select):ReplayRow[] {
  if (!count(banks)) throw new Error('banks must be a positive integer')
  const known: Parentage = new Map()
  // Ghosts are checkpoint IDs, not a second copy of every arrival. The
  // parentage invariant makes an ID match a witness for its entire prefix.
  const ever = new Set<number>()
  const epoch = new Set<number>()
  const terminals = new Set<number>()
  const residents = new Map<number,Bank>() // oldest first
  const rows: ReplayRow[] = []
  for (const event of trace) {
    if (event === 'reset') {
      residents.clear()
      epoch.clear()
      terminals.clear()
      continue
    }
    check(event, known)
    const [end,length] = event[event.length-1]
    let restored = 0, seen = 0, everSeen = 0
    let source: number | undefined
    for (const [id,pos] of event) {
      if (ever.has(id)) everSeen = pos
      if (epoch.has(id)) seen = pos
      // If multiple snapshots back a full hit, refresh the most recent.
      for (const [bank,{points}] of residents) {
        if (points.has(id)) { restored = pos; source = bank }
      }
    }
    let action: Action = 'bypass'
    if (restored === length && source !== undefined) {
      const hit = residents.get(source)!
      hit.hits++
      residents.delete(source)
      residents.set(source,hit)
      action = 'hit'
    } else {
      const full = residents.size === banks
      const victim = full ? select([...residents.values()],event,terminals.has(end)) : 0
      if (victim !== null) {
        if (!Number.isInteger(victim) || victim<0 || victim>=banks) throw Error('invalid victim')
        if (full) residents.delete([...residents.keys()][victim])
        residents.set(end,{snapshot:event,points:new Set(event.map(([id])=>id)),hits:0})
        action = 'admit'
      }
    }
    rows.push({restored, missing:seen-restored, reset:everSeen-seen, unknown:length-everSeen, action})
    terminals.add(end)
    for (const [id] of event) { epoch.add(id); ever.add(id) }
  }
  return rows
}
