"""Paired comparisons, no winner selection. All dates local to the experiment."""
from collections import defaultdict
from itertools import product
import datetime as dt
from statistics import median
from zoneinfo import ZoneInfo


def local_stamp(ms):
    local = dt.datetime.fromtimestamp(ms/1000,ZoneInfo('America/New_York'))
    offset = local.strftime('%z')
    return f'{local:%Y-%m-%d %H:%M} ET (UTC{offset[:3]}:{offset[3:]})'


def cache_pairs(rows):
    cells = {}
    inputs = {}
    for r in rows:
        key = (r['scenario'],r['banks'],r['seed'])
        if inputs.setdefault(key,r.get('input')) != r.get('input'):
            raise ValueError('unequal demand in matched cache controls')
        cell = cells.setdefault(key,{})
        if r['policy'] in cell:
            raise ValueError('duplicate cache control')
        cell[r['policy']] = r['uncovered']
    policies = {r['policy'] for r in rows}
    out = defaultdict(list)
    for (name,banks,seed),cell in sorted(cells.items()):
        if set(cell)!=policies or 'always' not in cell:
            raise ValueError('unpaired cache controls')
        for policy,n in sorted(cell.items()):
            if policy!='always':
                out[name,banks,policy].append(cell['always']-n)
    return out


def timing(rows):
    active = [x for x in rows if x['shortCount']>0]
    return (len(active),sum(x['longMs']>300000 for x in active),
            max((x['p95WaitMs'] for x in active),default=None),
            max((x['p95CloseMs'] for x in active),default=None),
            max((x['longMs'] for x in active),default=None))


def speed(rows):
    groups = defaultdict(list)
    for r in rows:
        if (r['scenario']=='observed' and r['shortCount'] and r['policy']=='background'
                and r['chunk']==1024 and r['switchMs']==10):
            groups[r['shortMs'],r['baseMs']].append(r['longMs'])
    return {k:(sum(t>300000 for t in xs),len(xs)) for k,xs in groups.items()}


def summarize(hours):
    lines=['# Overnight replay','','## Observed server events','',
           'Each row covers one hour starting at the displayed time.',
           'Arrivals and terminals count separately. Done includes clients gone. Wall p95 covers only rows with wall time.',
           'A drop is not a measured cache miss. Empty windows have no evidence of demand.','',
           '| Start | Arrivals | Done | Served | Drops | Gone among done | Invalid done | No wall | Wall p95 ms | Cached / input (valid done) |',
           '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|']
    for h in hours:
        label=local_stamp(h['start'])
        lines.append(('| '+label+' | {request} | {done} | {served} | {dropped} | {gone} | {invalid} | '
                      '{noWall} | {wallP95Ms} | {cached} / {prompt} |').format(**h['counts']))
    cache=[x for h in hours for x in h['cache']]
    lines+=['','## Synthetic cache comparisons','',
            'Input tokens avoided vs always-admit LRU at the same seed and budget; negative means worse.',
            'Eight banks shown. Fixed-size serial snapshots only; no live checkpoint IDs or elapsed time inferred.','',
            '| Workload | Policy | Seeds | Positive | Median | Min | Max |',
            '|---|---|---:|---:|---:|---:|---:|']
    for (name,banks,policy),delta in sorted(cache_pairs(cache).items()):
        if banks==8:
            lines.append(f'| {name} | {policy} | {len(delta)} | {sum(d>0 for d in delta)} | '
                         f'{median(delta):g} | {min(delta)} | {max(delta)} |')
    lines+=['','## Simulated background work','',
            'Each active five-minute bucket starts a hypothetical 200k reader. Only arrival timing is observed.',
            'Every arrival becomes a short job of the stated cost; no live caller was classified or timed by this model.',
            'Base 266898 ms; 10 ms per switch. Deadline misses are completion beyond 300000 ms.',
            'Maxima of per-bucket p95s are not pooled percentiles. Empty buckets excluded.','',
            '| Scenario | Policy | Chunk | Cost ms | Active | Misses | Worst p95 wait ms | Worst p95 close ms | Worst reader ms |',
            '|---|---|---:|---:|---:|---:|---:|---:|---:|']
    groups=defaultdict(list)
    for i,h in enumerate(hours):
        for x in h['queue']:
            if x['baseMs']!=266898 or x['switchMs']!=10 or (i and x['scenario']!='observed'):
                continue
            groups[x['scenario'],x['policy'],x['chunk'],x['shortMs']].append(x)
    for key,rows in sorted(groups.items()):
        lines.append('| '+' | '.join('—' if x is None else str(x) for x in (*key,*timing(rows)))+' |')
    lines+=['','## Reader speed sensitivity','',
            'Background, 1024-token chunks, 10 ms switches. The 213518 ms row is a **hypothetical** 25% faster reader.',
            '266898 and 281249 ms are two prior isolated observations, not an uncertainty interval.','',
            '| Short cost ms | Base ms | Reader misses / active buckets |','|---|---|---|']
    for (cost,base),(miss,n) in sorted(speed(x for h in hours for x in h['queue']).items()):
        lines.append(f'| {cost} | {base} | {miss} / {n} |')
    lines+=['','Round JSON includes the other bank budgets and timing sensitivities. No production changes.']
    return '\n'.join(lines)+'\n'


def validate(result,seed,windows):
    """An absent arm, an unmatched workload or impossible arithmetic is not evidence."""
    cache = set(product(range(seed,seed+12),['bursty one-offs','phase switch','branching returns','resets','mixed 200k','retired readers'],
                        [7,8,9],['always','repeat','lfu','cost','random']))
    queue = set(product([('observed',i) for i in range(12)]+[('burst',-1),('overload',-1)],
                        ['blocking','background','fair'],[1024,2048],[250,2000],[0,10,20],[213518,266898,281249]))
    for r in result['cache']:
        cell = (r['seed'],r['scenario'],r['banks'],r['policy'])
        if cell not in cache or r['uncovered']!=r['input']-r['restored'] or (
                r['uncovered']!=r['missing']+r['reset']+r['unknown']):
            raise ValueError('invalid cache comparison')
        cache.remove(cell)
    cache_pairs(result['cache'])
    for r in result['queue']:
        case = (r['scenario'],r['bucket'])
        cell = (case,r['policy'],r['chunk'],r['shortMs'],r['switchMs'],r['baseMs'])
        if cell not in queue or r['longMs']<r['baseMs'] or (
                (r['remainingMs']>0)!=(r['longMs']>300000)):
            raise ValueError('invalid scheduling comparison')
        if r['drainMs'] != r['baseMs']+r['shortCount']*r['shortMs']+r['transitions']*r['switchMs']+r['idleMs']:
            raise ValueError('unreconciled work')
        if case[0]=='observed' and r['shortCount']!=len(windows[case[1]]):
            raise ValueError('unmatched arrival count')
        queue.remove(cell)
    if cache or queue:
        raise ValueError('missing controls')
