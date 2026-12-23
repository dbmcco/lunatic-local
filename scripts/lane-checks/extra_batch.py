"""Ragged continuous decode against serial decode, with a paired no-gain control.

Costs are modeled, never measured: one decode step of `w` jobs takes
`STEP_MS * (1 + factor * (w - 1))` ms, so `factor = 1.0` costs one full step per
extra token (the control) and `factor = 0.25` assumes a partial saving. A job
arrives at a relative offset and can only join at a step boundary where a slot
is free; it emits one token per step and closes after its last token. Delays are
measured from arrival to the step that completed the token. Percentiles are
nearest-rank over per-job values, so no arrival identity leaves the aggregate.
"""
STEP_MS = 16
WINDOW_MS = 300000
WIDTHS = (1, 2, 4, 8)
FACTORS = ((1, 4), (1, 1))
FIELDS = ('scenario', 'bucket', 'width', 'factor', 'jobs', 'tokens',
          'drainMs', 'busyMs', 'p95FirstMs', 'p95CloseMs')
BURST = [10 * i for i in range(25)]
SPARSE = [0, 120000, 240000]


def _check(windows):
    if not isinstance(windows, list) or len(windows) != 12:
        raise ValueError('expected 12 five-minute arrival windows')
    for bucket in windows:
        if not isinstance(bucket, list):
            raise ValueError('each window is a list of relative arrivals')
        previous = -1
        for ms in bucket:
            if type(ms) is not int or not 0 <= ms < WINDOW_MS or ms < previous:
                raise ValueError('arrivals are sorted ints in 0..299999')
            previous = ms


def _lengths(seed, scenario, jobs):
    # Deterministic ragged mix of short, medium and long outputs, fixed per
    # scenario so widths and factors see identical work.
    state = (seed * 1103515245 + scenario * 12345 + 0x5EED) & 0x7FFFFFFF
    lengths = []
    for _ in range(jobs):
        state = (state * 1103515245 + 12345) & 0x7FFFFFFF
        roll = (state >> 16) % 100
        if roll < 40:
            lengths.append(1 + roll % 2)
        elif roll < 80:
            lengths.append(6 + roll % 7)
        else:
            lengths.append(20 + roll % 21)
    return lengths


def _p95(values):
    if not values:
        return None
    return sorted(values)[(95 * len(values) + 99) // 100 - 1]


def _simulate(arrivals, lengths, width, num, den):
    active = []  # [tokens left, arrival, first-token delay]
    pending = 0
    clock = 0
    busy = 0
    firsts, closes = [], []
    while pending < len(arrivals) or active:
        if not active:
            clock = max(clock, arrivals[pending])
        while pending < len(arrivals) and arrivals[pending] <= clock and len(active) < width:
            active.append([lengths[pending], arrivals[pending], None])
            pending += 1
        step = STEP_MS * (den + num * (len(active) - 1)) // den
        busy += step
        clock += step
        running = []
        for job in active:
            job[0] -= 1
            if job[2] is None:
                job[2] = clock - job[1]
            if job[0]:
                running.append(job)
            else:
                firsts.append(job[2])
                closes.append(clock - job[1])
        active = running
    return dict(jobs=len(arrivals), tokens=sum(lengths), drainMs=clock, busyMs=busy,
                p95FirstMs=_p95(firsts), p95CloseMs=_p95(closes))


def rotate(arrivals,lengths,quantum):
    # Favourable width-one control: switch for free. A new arrival at a
    # boundary joins before the just-served job returns to the back.
    from collections import deque
    ready=deque()
    firsts,closes=[],[]
    left=lengths.copy()
    clock=pending=0
    while ready or pending<len(arrivals):
        if not ready:
            clock=max(clock,arrivals[pending])
        while pending<len(arrivals) and arrivals[pending]<=clock:
            ready.append(pending)
            pending+=1
        job=ready.popleft()
        if left[job]==lengths[job]:
            firsts.append(clock+STEP_MS-arrivals[job])
        take=min(quantum,left[job])
        clock+=take*STEP_MS
        left[job]-=take
        while pending<len(arrivals) and arrivals[pending]<=clock:
            ready.append(pending)
            pending+=1
        if left[job]:
            ready.append(job)
        else:
            closes.append(clock-arrivals[job])
    return dict(jobs=len(arrivals),tokens=sum(lengths),drainMs=clock,busyMs=sum(lengths)*STEP_MS,
                p95FirstMs=_p95(firsts),p95CloseMs=_p95(closes))


def sweep(seed: int, windows: list[list[int]], *, rotations=False) -> list[dict]:
    """Return 14 scenarios x 4 widths x 2 factors of aggregate decode rows."""
    _check(windows)
    scenarios = [('observed', bucket, arrivals) for bucket, arrivals in enumerate(windows)]
    scenarios.append(('burst', -1, BURST))
    scenarios.append(('sparse', -1, SPARSE))
    rows = []
    for index, (scenario, bucket, arrivals) in enumerate(scenarios):
        lengths = _lengths(seed, index, len(arrivals))
        for width in WIDTHS:
            for num, den in FACTORS:
                rows.append(dict(scenario=scenario, bucket=bucket, width=width,
                                 factor=num / den,
                                 **_simulate(arrivals, lengths, width, num, den)))
        if rotations:
            for quantum in (1,16):
                rows.append(dict(scenario=scenario,bucket=bucket,width=1,factor=1,quantum=quantum,
                                 **rotate(arrivals,lengths,quantum)))
    if rotations:
        for r in rows:
            r.setdefault('quantum',0)
    return rows
