# One small edit behind a big read • 21 Dec 2026

**The slowest paired Tessera card took 34.973 s from server receipt to the done event. The server reported 2.020 s of execution.** The other 32.953 s are outside that timer. This isn't a measurement of client first text or of pure queue time.

Source: the outer repo's `runs/lunatic/server.log`, [08:31:15, 12:04:00) ET (UTC-05:00). Read only request timing and usage metadata. This is an observation, not a controlled benchmark.

- 600 done events (including disconnected clients) and 55 dropped events. Of these, 188 done and zero dropped were labelled Tessera card. All 188 generated tokens; correctness and delivery are unknown.
- 179 unambiguous receipt/completion pairs had a median elapsed time of 878 ms. Nine calls in overlapping or same-millisecond groups were excluded, not guessed. The service has no unique correlation key in these lines.
- Four pairs overlapped another reported execution window with at least 20k uncached prompt tokens. All four cards had **zero** cached prompt tokens and needed 1,109–1,121 prompt tokens. None overlapped the morning's 76–83k reads. See [overlaps.csv](overlaps.csv); other windows are estimated as [done − total_ms, done]. No claim of cause, origin or identity.
- On the slowest pair, the 35,441-token request's estimated execution ended 32.953 s after the card arrived (51.440 − 18.487). That's exactly the gap in the card timer. These events are consistent with waiting behind another request; the logs don't give a full scheduling trace.

## Why the proposed change could miss it

At `9b18f0a`, `crates/serve/src/slice.rs:8,60–68` counts ≤1,024 uncached tokens as ready within the top class. Every one of the four cold cards falls outside that definition at its first recorded cache check. We don't know whether it was already cold on arrival. Simply applying that same cutoff to readers could still miss the delay. The current reader rule is class-based, not this cutoff.

The next comparison must include a **cold short edit** as well as a warm one. Test relative work remaining and progress for both callers before changing a universal threshold. Don't add an exception for Tessera.

`crates/serve/src/http.rs:404–411,448–461`: a displayed name may be a User-Agent fallback; don't treat a nonempty log label as a forwarded owner. `crates/serve/src/lib.rs:3415,3463–3484,3518–3535`: the execution timer excludes initial waiting and can omit earlier yielded reads.

## Reproduce from the original local log

Run this read-only extract with Python 3.10+ and the original log on standard input. It prints the summary and four rows. The count checks identify a rotated or mismatched source. No service calls.

```python
import collections, re, statistics, sys
from datetime import datetime, timezone, timedelta
zone = timezone(timedelta(hours=-5))
def stamp(ms):
    return datetime.fromtimestamp(ms/1000,zone).isoformat(timespec="milliseconds")
a,b = 1797859875000,1797872640000  # 21 Dec, 08:31:15 to 12:04:00 ET (UTC-05:00)
events, done, drops = [], [], 0
for line in sys.stdin:
    m = re.search(r'lunatic: (request|done|dropped) (\d+) (.*)', line)
    if not m or not a <= (t := int(m[2])) < b:
        continue
    fields = dict(re.findall(r'(\w+)=(\S+)',m[3]))
    card = fields['agent'] == 'tessera-card'
    if m[1] == 'dropped':
        drops += 1
        assert not card
    elif m[1] == 'request':
        if card: events.append((t,0))
    else:
        p,c,d = (int(fields[k]) for k in ('prompt','cached','total_ms'))
        done.append((t,card,p,c,d))
        if card:
            assert 'gone' not in fields and int(fields['gen'])>0
            events.append((t,1))
cards = {t:(p,c,d) for t,card,p,c,d in done if card}
assert (len(done),drops,len(cards),len(events)) == (600,55,188,376)
# At an equal millisecond, count arrivals first so touching calls remain ambiguous.
pairs,depth,n = [],0,0
for t,end in sorted(events):
    if not depth: start,n=t,0
    if not end: n+=1
    depth += 1-2*end
    assert depth>=0
    if depth==0 and n==1: pairs.append((start,t))
assert depth==0 and len(pairs)==179
print('paired',len(pairs),'median_ms',statistics.median(t-s for s,t in pairs))
print('start_et,card_prompt,card_cached,elapsed_ms,run_ms,other_prompt,other_cached,other_run_ms,arrival_into_other_ms')
for s,t in pairs:
    p,c,d=cards[t]
    for e,is_card,q,h,r in done:
        if not is_card and q-h>=20000 and e-r<t and e>s:
            print(stamp(s),p,c,t-s,d,q,h,r,s-(e-r),sep=',')
```
