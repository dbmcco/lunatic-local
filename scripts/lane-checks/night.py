"""One night of offline experiments. No sockets, inference calls or model lifecycle."""
import datetime as dt
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from zoneinfo import ZoneInfo

from night_report import summarize, validate, local_stamp

HOUR = 3600000
LOCAL = ZoneInfo('America/New_York')
HERE = Path(__file__).resolve().parent
EVENT = re.compile(rb'^lunatic: (request|done|served|dropped) ([0-9]{13}) ')
DONE = re.compile(rb' prompt=(\d{1,9}) cached=(\d{1,9}) first_ms=(?:\d{1,12}|-) '
                  rb'gen=\d{1,9} total_ms=\d{1,12}( gone=1)?(?: wall_ms=(\d{1,12}) max_new=\d{1,12})?\s*$')


def observe(log, start):
    # Bounded tail; timestamps, counts and durations only. Never return a line.
    data = dict(request=0,done=0,served=0,dropped=0,invalid=0,gone=0,noWall=0,
                wallN=0,wallP95Ms=None,prompt=0,cached=0)
    windows = [[] for _ in range(12)]
    wall = []
    covered = False
    with log.open('rb') as f:
        end = f.seek(0,os.SEEK_END)
        offset = max(0,end-64*1024*1024)
        f.seek(offset)
        if offset:
            f.readline(65536)
        while f.tell() < end:
            line = f.readline(min(65536,end-f.tell()))
            if not line.endswith(b'\n'):
                if f.tell() < end:
                    raise ValueError('line limit')
                break
            m = EVENT.match(line)
            if not m:
                continue
            delta = int(m[2])-start
            if delta < 0:
                covered = True
                continue
            if delta >= HOUR:
                continue
            kind = m[1].decode('ascii')
            data[kind] += 1
            if kind=='request':
                windows[delta//300000].append(delta%300000)
            if kind!='done':
                continue
            fields = DONE.search(line)
            if not fields or int(fields[2]) > int(fields[1]):
                data['invalid'] += 1
                continue
            data['prompt'] += int(fields[1])
            data['cached'] += int(fields[2])
            data['gone'] += int(bool(fields[3]))
            if fields[4] is None:
                data['noWall'] += 1
            else:
                wall.append(int(fields[4]))
    if not covered:
        raise ValueError('coverage: no observed event preceding window')
    if wall:
        data.update(wallN=len(wall),wallP95Ms=sorted(wall)[math.ceil(.95*len(wall))-1])
    for window in windows:
        window.sort()
    return data,windows


def schedule(day):
    local = dt.datetime.combine(dt.date.fromisoformat(day),dt.time(22),LOCAL)
    start = int(local.timestamp())*1000
    return start,start+6*HOUR


def closed(now,end,root):
    return now>=end+1200000 or (root/'STOP').exists()


def simulate(seed,windows):
    result = subprocess.run(['/opt/homebrew/bin/node',str(HERE/'night.ts')],
        input=json.dumps(dict(seed=seed,windows=windows)).encode(),
        stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=90,check=True)
    out = json.loads(result.stdout)
    validate(out,seed,windows)
    return out


def reports(root):
    return [json.loads(f.read_text()) for f in sorted(root.glob('hour-*.json'))]


def publish(path,content):
    pending = path.with_suffix('.partial')
    with pending.open('x') as f:
        f.write(content)
    os.link(pending,path)
    pending.unlink()


def run(root,log,day,now=lambda:time.time_ns()//1000000,sleep=time.sleep,*,
        experiment=None,summary=None,settle_ms=5000):
    (root/'claimed').touch(exist_ok=False)
    start,end = schedule(day)
    def until(target):
        while True:
            t = now()
            if closed(t,end,root):
                print('stopped or beyond cutoff',flush=True)
                return False
            if t>=target:
                return True
            sleep(min(60,(target-t)/1000))
    print('armed',local_stamp(start),flush=True)
    if not until(start):
        return
    ident = log.stat()
    print('observing',flush=True)
    for i in range(6):
        lo = start+i*HOUR
        if not until(lo+HOUR+settle_ms):
            return
        if not os.path.samestat(ident,log.stat()) or log.stat().st_size < ident.st_size:
            raise ValueError('log replaced')
        counts,windows = observe(log,lo)
        seed = 1200+i*12
        if closed(now()+90000,end,root):
            return
        report = (experiment or simulate)(seed,windows)
        slot = dict(start=lo,seed=seed,counts=counts,**report)
        publish(root/f'hour-{i}.json',json.dumps(slot,allow_nan=False))
        print('hour',i+1,'observed',counts['request'],'requests',flush=True)
    if not closed(now(),end,root):
        publish(root/'morning.md',(summary or summarize)(reports(root)))
        print('complete',flush=True)


if __name__ == '__main__':
    os.umask(0o077)
    try:
        run(Path.cwd(),Path(sys.argv[1]),sys.argv[2])
    except Exception as error:
        print('failed:',type(error).__name__,flush=True)
        sys.exit(1)
