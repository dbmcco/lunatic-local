"""Independent next-arrival trials, not a claim that a gap was idle or a known prefix exists."""
SIZE=200000


def duration(n,base):
    return (n*base+SIZE-1)//SIZE


def pair(gap,common,chunk,base):
    # Never look at common when deciding how far to speculate. The clock is
    # checked after each complete slice. Finish the one in flight on arrival.
    if gap==0:
        return 0,0,0
    slices=(gap-1)*SIZE//base//chunk+1
    computed=min(SIZE,slices*chunk)
    usable=min(common,computed)
    used=SIZE if usable==SIZE else usable//chunk*chunk
    return computed,used,max(0,duration(computed,base)-gap)


def sweep(windows):
    rows=[]
    # A single independent opportunity per consecutive arrival pair.
    # Hypothetical foreground service occupies the start of the gap.
    for bucket,times in enumerate(windows):
        for foreground in (250,2000):
            gaps=[max(0,b-a-foreground) for a,b in zip(times,times[1:])]
            for chunk in (1024,2048):
                for common in (0,99896,SIZE):
                    base=266898
                    computed=used=blocked=saved=peak=busy=0
                    for gap in gaps:
                        work,hit,wait=pair(gap,common,chunk,base)
                        busy+=duration(work,base)
                        computed+=work
                        used+=hit
                        blocked+=wait
                        saved+=duration(hit,base)
                        peak=max(peak,wait)
                    baseline=len(gaps)*base
                    rows.append(dict(bucket=bucket,pairs=len(gaps),shortMs=foreground,
                        chunk=chunk,common=common,computed=computed,used=used,
                        wasted=computed-used,blockedMs=blocked,maxBlockMs=peak,
                        baselineMs=baseline,candidateMs=baseline-saved+blocked,
                        speculativeMs=busy,extraBusyMs=busy-saved,deltaMs=saved-blocked))
    return rows
