# 24 Dec 2026 — preemptible text, local deployment

All times ET (UTC-05:00). Source 519424a, launcher a1e7bc6,
signed Metal build 7ba0084fafaf632054f1a3f0482e8dfe68baec69e0e9bb80c4ba227cfd0e91b0.
Previous build 86771e66 and launcher 258aca9 retained. Rollback needs a
coordinated drain and the matching previous launcher, not a second server.
Local evidence: target/yield-1224. No change to 200k working context,
eight histories, model, routing, scoring or timeouts.

## Decision
Use an optional 1024-token upper limit on ordinary preemptible text. Keep
the CLI cap if smaller, the original periodic anchor stride and the same
yield condition, acknowledged saves and scheduling. Do not promote the
cache, batch, speculative or file experiments. The overnight replay gave
a direction for short waits, not a speed claim or fewer deadline misses.

## Checks
- New tests reproduced missing eligibility and limit functions; launcher
  checks rejected old binary and setting. Portable serve 141, Metal serve
  147 (one ignored, one filtered), pure 38 (two live filtered) and model
  Qwen4 26 passed. Not unique across configurations. Launcher 29 passed
  and one skipped in isolation, 30 passed in the live tree. Dry operator
  exercised success and failed-smoke rollback. Not a live rollback.
- Reviewed design and patch. First code reviewer timed out twice; replacement
  checked cap, cleanup, cadence, exclusions and launcher but timed out before
  its full verdict. Parent checked the actual source and launcher diffs.
- Drain 07:04:36, launch 07:04:42, new epoch 1798113895297; answer and
  four warm openings by 07:05:28. Direct scored continuation and repeated
  score rows passed. Supervisor restored and identity verified 07:05:35.
  No recorded Lunatic gateway calls or legs in that interval. One drop
  and one done with a gone client during warm-up. Direct refusals may be
  invisible; attribution unknown. Through 07:08:25 two drops and two gone
  among 19 done, no panic, zero outstanding. Swapouts unchanged on samples.
- Extra gateway smoke failed in a stripped environment, no corresponding
  route record seen. Same probe from normal shell passed, matching HTTP
  200, 44 in/9 out, one leg, 1500 ms, no retry, checked bytes and top five.

## Paired production check, not a statistical estimate
The same synthetic 12936-token read, 37-token request submitted 240 ms
later, both nonstreaming, both cache counts zero, two generated tokens
each. Exact answers and normal stops both times. Client elapsed ms:

| Build | First yield position | Short close | Reader close |
| --- | ---: | ---: | ---: |
| 86771e66 | 2061 | 2363 | 15688 |
| 7ba0084f | 1037 | 1337 | 16430 |

The yield moved by 1024 tokens. One additional request arrived in the
second run after short completion and before reader completion. Do not
attribute the reader delta to chunk size alone. Not a repeat of 200k
qualification, sustained throughput test or measurement of a new SLA.
Next: repeat under controlled matched load, sample switch and unacknowledged
save costs, and test preservation of a parked text reader across vision.
