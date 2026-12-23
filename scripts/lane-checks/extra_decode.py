"""Exact toy speculative decode. Cost units are one serial target step, not ms."""
import random


def target(previous, position):
    return (previous*31+position*7+17)%251


def greedy(seed,n):
    out=[]
    prev=seed%251
    for i in range(n):
        prev=target(prev,i)
        out.append(prev)
    return out


def generate(seed,n,width,agree):
    """Corrupt an otherwise perfect toy draft. Verify against draft-conditioned states."""
    if n<1 or width<1 or not 0<=agree<=1:
        raise ValueError('invalid synthetic decode')
    rng=random.Random(seed)
    result=[]
    drafted=verified=steps=accepted=0
    while len(result)<n:
        start=len(result)
        proposal=[result[-1] if result else seed%251]
        for j in range(min(width,n-start)):
            guess=target(proposal[-1],start+j)
            proposal.append(guess if rng.random()<agree else (guess+1)%251)
        drafted+=len(proposal)-1
        # Target scores for all positions, even the discarded suffix.
        scores=[target(prev,start+j) for j,prev in enumerate(proposal[:n-start])]
        verified+=len(scores)
        steps+=1
        for j,want in enumerate(scores):
            if j+1==len(proposal) or proposal[j+1]!=want:
                result.append(want)  # correction or bonus; later scores are invalid
                break
            result.append(proposal[j+1])
            accepted+=1
    return result,drafted,verified,steps,accepted


def sweep(seed):
    n=257
    ref=greedy(seed,n)
    rows=[]
    for width in (2,4,8):
        for agree in (0,.5,.9,1):
            out,drafted,verified,steps,accepted=generate(seed,n,width,agree)
            if out!=ref:
                raise ValueError('target mismatch')
            for draft in (.1,.35):
                for extra in (.15,.5,1):
                    cost=draft*drafted+steps+extra*(verified-steps)
                    rows.append(dict(width=width,agree=agree,draftCost=draft,verifyExtra=extra,
                        tokens=n,drafted=drafted,verified=verified,accepted=accepted,steps=steps,
                        speedup=n/cost,matched=True))
    return rows
