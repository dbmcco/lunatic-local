"""Show all six comparisons without treating simulation as a hardware result."""
from statistics import median

from night_report import local_stamp


def coverage(hours):
    def total(key):
        return sum(h['counts'][key] for h in hours)
    return (f"Observed {total('request')} arrivals; separate terminals: {total('done')} done, "
            f"{total('served')} served, {total('dropped')} dropped. Among done: {total('gone')} gone, "
            f"{total('noWall')} without wall time, {total('invalid')} invalid. Not a delivery count.")


def summarize(hours):
    if len(hours)!=6 or len({h['seed'] for h in hours})!=6:
        raise ValueError('not six independent rounds')

    def select(arm,**filters):
        return [r for h in hours for r in h[arm] if all(r[k]==v for k,v in filters.items())]

    lines=['# Six companion experiments',
           f"{local_stamp(hours[0]['start'])} to {local_stamp(hours[-1]['start']+3600000)}.",
           coverage(hours),'No live model calls.',
           '','## Measured CPU and file work','',
           'Real Qwen tokenizer and prefix check. The device delay is a sleep, not GPU time.',
           'Medians per four-request set; positive paired delta favors overlap.','',
           '| Segment cache | Delay per item ms | CPU prep ms | Serial ms | Pipeline ms | Paired saving ms |',
           '|---|---:|---:|---:|---:|---:|']
    for segment in ('warm','displaced'):
        for delay in (0,20):
            rows=select('pipeline',segment=segment,delayMs=delay)
            values=[median(r[k] for r in rows) for k in ('prepUs','serialUs','pipelineUs')]
            values.append(median(r['serialUs']-r['pipelineUs'] for r in rows))
            lines.append(f'| {segment} | {delay} | '+' | '.join(f'{v/1000:.2f}' for v in values)+' |')
    lines+=['','Synthetic 8 MiB state. Timed file write + fsync + read + exact restore; OS caching may apply.',
            'RAM copy excludes integrity check. No scaling to real checkpoints.','',
            '| Pattern | Codec | Stored % | RAM copy ms | Read + check ms | Round trip ms |',
            '|---|---|---:|---:|---:|---:|']
    for pattern in ('noise','repeated'):
        for codec in ('raw','zlib'):
            rows=select('tier',pattern=pattern,codec=codec,bytes=8<<20)
            pct=100*median(r['stored']/r['bytes'] for r in rows)
            vals=[median(r[k] for r in rows) for k in ('copyUs','restoreUs','roundTripUs')]
            lines.append(f'| {pattern} | {codec} | {pct:.1f} | '+' | '.join(f'{x/1000:.2f}' for x in vals)+' |')

    lines+=['','## Modeled work','',
            'Speculative prefill: independent adjacent arrivals. Each follows 250 ms of assumed foreground work.',
            'Elapsed gaps are not evidence of idle time. Positive saving reduces next-turn wait. No forced eviction modeled.','',
            '| Common tokens | Chunk | Pairs | Wasted tokens | Extra busy ms | Mean wait saved ms | Max block ms |',
            '|---:|---:|---:|---:|---:|---:|---:|']
    for common in (0,99896,200000):
        for chunk in (1024,2048):
            rows=select('prefill',shortMs=250,chunk=chunk,common=common)
            pairs=sum(r['pairs'] for r in rows)
            busy=sum(r['extraBusyMs'] for r in rows)
            waste=sum(r['wasted'] for r in rows)
            delta=sum(r['deltaMs'] for r in rows)/pairs if pairs else None
            lines.append(f'| {common} | {chunk} | {pairs} | {waste} | {busy} | '
                         f'{round(delta,1) if pairs else "—"} | {max(r["maxBlockMs"] for r in rows)} |')
    lines+=['','Continuous decode: synthetic output lengths. Cost per additional sequence is a fraction of a 16 ms tick.',
            'Maxima of per-window p95s, not pooled percentiles. Same arrivals and token counts within pairs.','',
            '| Traffic | Width | Fraction | Total busy ms | Worst p95 first ms | Worst p95 close ms |',
            '|---|---:|---:|---:|---:|---:|']
    for scenario in ('observed','burst','sparse'):
        for width in (1,2,4,8):
            for f in (.25,1):
                rows=[r for r in select('batch',scenario=scenario,width=width,factor=f,quantum=0) if r['jobs']]
                if rows:
                    lines.append(f'| {scenario} | {width} | {f} | {sum(r["busyMs"] for r in rows)} | '
                                 f'{max(r["p95FirstMs"] for r in rows)} | {max(r["p95CloseMs"] for r in rows)} |')
        for q in (1,16):
            rows=[r for r in select('batch',scenario=scenario,quantum=q) if r['jobs']]
            if rows:
                lines.append(f'| {scenario} | 1, rotate every {q} | 1 | {sum(r["busyMs"] for r in rows)} | '
                             f'{max(r["p95FirstMs"] for r in rows)} | {max(r["p95CloseMs"] for r in rows)} |')
    lines+=['','Rotating controls assume zero switch overhead; a best case for single-sequence service.']
    lines+=['','Admission: fitted on earlier synthetic histories. Eight banks; median paired uncovered tokens avoided.',
            'Positive favors learned admission. These are not live identities.','',
            '| Workload | Against LRU | Against repeat | Wins / ties / losses vs repeat |',
            '|---|---:|---:|---|']
    for case in sorted({r['scenario'] for r in select('admission')}):
        rows=select('admission',scenario=case,banks=8)
        d=[r['repeat']-r['learned'] for r in rows]
        lines.append(f'| {case} | {median(r["always"]-r["learned"] for r in rows):g} | {median(d):g} | '
                     f'{sum(x>0 for x in d)} / {d.count(0)} / {sum(x<0 for x in d)} |')
    lines+=['','Speculative decode: exact greedy toy output; not Qwen accuracy or device speed.',
            'Median modeled speed ratio vs serial at draft cost 0.10 and verifier extra cost 0.15.','',
            '| Proposal agreement | Width 2 | Width 4 | Width 8 |','|---:|---:|---:|---:|']
    for p in (0,.5,.9,1):
        ratios=[median(r['speedup'] for r in select('decode',width=k,agree=p,draftCost=.1,verifyExtra=.15))
                for k in (2,4,8)]
        lines.append(f'| {p} | '+' | '.join(f'{n:.2f}x' for n in ratios)+' |')
    return '\n'.join(lines)+'\n'
