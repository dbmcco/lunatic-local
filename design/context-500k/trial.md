# 22 December 2026 — local 0.6.2 trial stopped for live traffic

All times ET (UTC-05:00). Trial commit 43d9a3d. Not a release.

## Impact and recovery

I took the sole production endpoint offline after an idle check. Idle described
the preceding 15 seconds, not the next several minutes. The isolated test
listener did not serve normal requests. The gateway continued to receive them.

- 17:38:09 release began; 17:38:14 production confirmed stopped.
- 17:39:15–17:43:18 the gateway recorded nine distinct Lunatic requests from
  one session, all HTTP 502 connect-error in 1–2 ms, zero output tokens.
  Other routes continued serving. These are attempts, not nine distinct tasks.
- 17:43:05 I requested a controlled stop. At 17:43:08 the trial exited and
  handback began. The 250k disconnect was operator-induced.
- 17:43:32.177 production started again with the staged tokenizer repair
  (SHA-256 656d7b7a151190dbecc25aef309bbc4dcb4454a259f41e483175b9a14687270d).
  17:44:01 launcher exit 0, expected answer present, four warmups, zero failures.
  17:44:06 supervisor reloaded. 17:44:15 same production start after supervisor
  exit. The controller's end-window result marks the stop, not a failed recovery.
- 17:45:09 a new, tool-free Pi request via lunatic-gw returned exactly Tokyo.
  Gateway journal: HTTP 200, two output tokens, 524 ms. This was an independent
  check, not a replay of any user's turn.
- 17:46:29 second supervisor run exited 0. Same production start, one
  server at 131072 × 8 with vision, one matching guard, test port closed.
  No successful retry from the affected session observed at this check.

No further exclusive run based on observed quiet. Coordinate a real outage
window or use separate hardware. Do not silently move local requests elsewhere.

## Control only

262144 × 8, resident experts, elastic history off, vision enabled. Mixed 120000:
31/31 exact. Fresh, repeat and middle correction: 152910 / 64 / 77913 ms
to first content, 0 / 120000 / 59405 cached (486 short of shared for the edit).
Seven warm controls, seven overlapping probes and seven revisits fully cached.
Overlapping first content median 886 ms, worst 1838 ms; worst gap 137 ms,
worst close 2264 ms. No control disconnect, panic or failed bank save.
Sampled swapouts unchanged, no sampled WindowServer stall.

No 250k answer, mixed 250k or 500k comparison. No change to production limits.
Local evidence: target/bench-1222-1728/{quiet.log,control.jsonl,samples},
aggregate trial server counters and read-only gateway calls journal.

## 18:20 ET (UTC-05:00) — coordinated retry withheld

Production was busy during preflight. At 18:20:19 the in-flight count was
zero, but two more requests arrived at 18:20:58 and 18:21:09. At 18:21:11
one was in flight. By 18:21:20 both had completed (156 → 158 requests,
149 → 151 done, seven drops unchanged). The gateway journal alone would
have missed this: its last completed Lunatic call at the busy check was
18:16:57. No attribution inferred from the difference.

No handover, new trial process or supervisor change. Same production start,
vision and guard, eight histories at 131072. No additional 250k evidence.
A later gap between requests does not extend this maintenance window.
