"""Companion to night.py. Own claim, artifacts and code snapshot, no production hooks."""
import json
import os
import subprocess
import sys
from itertools import product
from pathlib import Path

import extra_batch
import extra_decode
import extra_prefill
import extra_tier
import night
from extra_report import summarize

HERE=Path(__file__).resolve().parent
ARMS={'prefill','batch','decode','tier','pipeline','admission'}
SCENARIOS=('bursty one-offs','phase switch','branching returns','resets','mixed 200k','retired readers')


def grid(rows,keys,expected):
    wanted=set(expected)
    actual=[tuple(row[k] for k in keys) for row in rows]
    if set(actual)!=wanted or len(actual)!=len(wanted):
        raise ValueError('missing, duplicate or unexpected control')


def verify_pipeline(rows):
    grid(rows,('segment','delayMs'),product(('warm','displaced'),(0,20)))
    if len({r['tokens'] for r in rows})!=1 or not all(
        r['matched'] is True and r['tokens']>0 and 0<=r['prepUs']<=r['serialUs']
        and r['pipelineUs']>0 for r in rows):
        raise ValueError('pipeline identity or timing')


def validate(data,seed,windows):
    if set(data)!=ARMS:
        raise ValueError('incomplete experiments')
    verify_pipeline(data['pipeline'])
    grid(data['admission'],('scenario','banks','seed'),
         product(SCENARIOS,(7,8,9),range(seed+1,seed+13)))
    for r in data['admission']:
        if not all(0<=r[k]<=r['input'] for k in ('always','repeat','learned')):
            raise ValueError('admission accounting')
    grid(data['tier'],('pattern','codec','bytes'),product(('noise','repeated'),('raw','zlib'),(1<<20,8<<20)))
    if not all(r['matched'] and r['stored']>0 and r['roundTripUs']>=r['restoreUs']>=0 for r in data['tier']):
        raise ValueError('tier restore')
    grid(data['decode'],('width','agree','draftCost','verifyExtra'),
         product((2,4,8),(0,.5,.9,1),(.1,.35),(.15,.5,1)))
    if not all(r['matched'] and (r['verifyExtra']!=1 or r['speedup']<1) for r in data['decode']):
        raise ValueError('decode control')
    grid(data['prefill'],('bucket','shortMs','chunk','common'),
         product(range(12),(250,2000),(1024,2048),(0,99896,200000)))
    for r in data['prefill']:
        if (r['computed']!=r['used']+r['wasted'] or r['pairs']!=max(0,len(windows[r['bucket']])-1)
                or r['extraBusyMs']!=r['speculativeMs']-r['blockedMs']-r['deltaMs']
                or r['extraBusyMs']<0 or r['used']>r['pairs']*r['common'] or (not r['common'] and r['deltaMs']>0)):
            raise ValueError('speculation accounting')
    kinds=[('observed',i) for i in range(12)]+[('burst',-1),('sparse',-1)]
    grid(data['batch'],('scenario','bucket','width','factor','quantum'),
         [(s,i,w,f,0) for (s,i),w,f in product(kinds,(1,2,4,8),(.25,1))]
         +[(s,i,1,1,q) for s,i in kinds for q in (1,16)])
    lengths={}
    for r in data['batch']:
        case=(r['scenario'],r['bucket'])
        work=(r['jobs'],r['tokens'])
        if lengths.setdefault(case,work)!=work or (case[0]=='observed' and r['jobs']!=len(windows[case[1]])):
            raise ValueError('unequal batch work')
        if (r['factor']==1 or r['width']==1) and r['busyMs']!=r['tokens']*extra_batch.STEP_MS:
            raise ValueError('unearned speedup')


def invoke(stage,*cmd):
    result=subprocess.run(cmd,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,timeout=30,check=False,
        env={'PATH':'/opt/homebrew/bin:/usr/bin:/bin','RAYON_NUM_THREADS':'1','LC_ALL':'C'})
    if result.returncode:
        raise RuntimeError(f'{stage} exit {result.returncode}')
    return json.loads(result.stdout)


def run_round(seed,windows,folder,binary,gguf):
    if len(windows)!=12 or any(len(w)>10000 for w in windows) or seed%12 or seed<12:
        raise ValueError('invalid round')
    data=dict(batch=extra_batch.sweep(seed,windows,rotations=True),
              prefill=extra_prefill.sweep(windows),decode=extra_decode.sweep(seed),
              admission=invoke('admission','/opt/homebrew/bin/node',HERE/'extra_admission.ts',str(seed//12)),
              pipeline=invoke('pipeline',binary,gguf,str(seed//12)),
              tier=extra_tier.sweep(seed//12,folder))
    validate(data,seed,windows)
    return data


def require_complete(root):
    if len(night.reports(root))!=6 or not (root/'morning.md').is_file():
        raise RuntimeError('stopped before completion')


if __name__=='__main__':
    os.umask(0o077)
    try:
        root=Path.cwd()
        def experiment(seed,windows):
            return run_round(seed,windows,root,HERE/'overlap_cpu',Path(sys.argv[3]))
        night.run(root,Path(sys.argv[1]),sys.argv[2],experiment=experiment,
                  summary=summarize,settle_ms=90000)
        require_complete(root)
    except RuntimeError as error:
        print('incomplete:',error,flush=True)
        sys.exit(1)
    except Exception as error:
        print('failed:',type(error).__name__,flush=True)
        sys.exit(1)
