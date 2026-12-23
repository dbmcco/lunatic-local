# Overnight evaluation · 23–24 December 2026

The card is provisional. The comparison is a replay, not a serving release.
One local low-priority process, 22:00–04:00 ET (UTC-05:00), six closed
hours, cutoff 04:20 ET (UTC-05:00). No inference calls or GPU jobs.
It reads the existing server event log, not conversations. A frozen
copy in the private run directory isolates the job from later edits.
Only numeric observations and public synthetic labels leave the parser.
A STOP file in the run directory prevents further rounds. The process
does not wake a sleeping host or persist through a reboot. Check for six
hour files and morning.md, not merely a launch receipt.

## Evidence and falsifiers

1. **Real demand:** count arrivals separately from done, served and
   dropped. Valid done rows include gone clients, so cached/input is not
   delivered value. Wall p95 excludes rows without wall time. Server
   first_ms can omit work before requeues; do not treat it as end-to-end
   latency. Read-only scope gives no compatible checkpoint identities.
2. **Cache:** use the prior ghost replay with one replacement callback.
   At 7, 8 and 9 equally sized banks, always admit LRU vs repeat admission
   and random admission (50%, both LRU), vs always admit LFU or lowest
   marginal replacement cost (oldest tie). Cost is each resident's unique
   suffix after including the new snapshot. It assumes one future return
   per history. An obsolete deep reader can disprove its value. Admission,
   resets, ancestry and global unknown-work accounting have separate tests.
   The six synthetic workloads include temporary floods, retired readers,
   a middle edit and competing short histories. Score only after warm-up.
   Seeds 1200–1271 (12 per hour) are paired within each workload. An
   invariant workload dimension is not 72 independent confirmations.
   No policy sees future arrivals. Consider spread and losses, not just
   medians. Do not equate the controls with the live scheduler.
3. **Concurrency:** twelve five-minute buckets per hour. Inject one
   hypothetical 200k read at each boundary. Keep observed arrival
   offsets, not caller identity or task type. Also run a matched short
   burst and 2× overload. Every arrival is assigned 250 or 2000 ms of
   work. Arrivals end at 300 s; drain the full queue uncensored. Empty
   buckets are retained but not scored as traffic. The test is open-loop:
   a real caller might wait or cancel instead of arriving at that time.
4. **Backgrounding:** blocking reader; yield to FIFO shorts until idle;
   or alternate reader slices with a bounded FIFO batch (target three
   slices of short work, rounded down to whole jobs, minimum one).
   1024 vs 2048 tokens, 0/10/20 ms per reader/short transition. Time is
   conserved through drain, including idle. First-service wait and total
   completion are different. A better short p95 can coincide with no
   reader progress. Reader remaining work at 300 s and final completion
   expose that. This is one executor, not simultaneous GPU execution.
5. **Speed:** two historical 200k first-content anchors (different runs
   and framing); also test a 25% higher assumed reader rate. Uniform
   service per chunk except final remainder, no model for nonlinear
   prefill, loss of checkpoints or copy cost beyond the switch assumption.
   A rank reversal across arms calls for a matched hardware test.

## Daytime rehearsal

12:25–13:25 ET (UTC-05:00) on 23 Dec: 296 observed arrivals, including
earlier validation traffic. With 1024-token background slices, 10 ms
switching and the 266898 ms reader, synthetic 250 ms foreground work
gave 0/12 late readers. At 2000 ms that became 7/12; the hypothetical
faster reader missed 1/12. These are not observed live latencies.
Seeds 700–711 showed marginal cost beating LRU on 11/12 mixed cases
and losing all 12 retired-reader cases. No universal winner.

## How to check

From the trial tree, run node --test scripts/lane-checks/*.test.ts and
python3 -B -m unittest discover -s scripts/lane-checks -p night_test.py.
The run is one-shot: do not restart it from a populated directory.
The operator writes hour-0.json through hour-5.json plus morning.md.
Each hour expects 1080 cache cells and 1512 scheduling cells (including
repeated synthetic controls, not independent samples). The report uses
one copy of the fixed controls. Parser validation and full-grid accounting
must pass before a round is saved.

The log reader waits five seconds for writes and uses the most recent 64 MiB.
It fails on missing pre-window coverage or observed replacement. Delayed
writes or a service outage can still make arrivals incomplete. Counts do
not prove availability. The full six-window accelerated rehearsal used
synthetic arrivals and a fake clock, not six hours of measurements.
