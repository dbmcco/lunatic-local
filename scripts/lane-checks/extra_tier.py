"""CPU copy vs file restore of synthetic buffers. Not actual model state or a physical SSD bound."""
import fcntl
import os
import random
from tempfile import TemporaryFile
from time import perf_counter_ns as clock
import zlib


def restore(codec,packed,expected):
    try:
        raw=zlib.decompress(packed) if codec=='zlib' else packed
    except zlib.error as e:
        raise ValueError('invalid compressed buffer') from e
    if raw!=expected:
        raise ValueError('round trip mismatch')
    return raw


def roundtrip(data,codec,folder):
    if codec not in ('raw','zlib'):
        raise ValueError('unknown codec')
    t=clock()
    ram=memoryview(data).tobytes()
    copy=clock()-t
    if ram!=data:
        raise ValueError('memory mismatch')
    del ram
    with TemporaryFile(dir=folder,buffering=0) as f:
        nocache=False
        if hasattr(fcntl,'F_NOCACHE'):
            try:
                fcntl.fcntl(f.fileno(),fcntl.F_NOCACHE,1)
                nocache=True
            except OSError:
                pass
        t=clock()
        packed=zlib.compress(data,1) if codec=='zlib' else data
        encoded=clock()
        if f.write(packed)!=len(packed):
            raise ValueError('short write')
        os.fsync(f.fileno())
        committed=clock()
        f.seek(0)
        buf=f.read(len(packed))
        read=clock()
        restore(codec,buf,data)
        done=clock()
    return dict(codec=codec,bytes=len(data),stored=len(packed),noCacheHint=nocache,
                copyUs=copy//1000,encodeUs=(encoded-t)//1000,writeUs=(committed-encoded)//1000,
                readUs=(read-committed)//1000,checkDecodeUs=(done-read)//1000,
                restoreUs=(done-committed)//1000,roundTripUs=(done-t)//1000,matched=True)


def sweep(seed,folder):
    rows=[]
    # Paired contents bracket compressibility. Alternate order across rounds.
    for n in (1<<20,8<<20):
        noise=random.Random(seed).randbytes(n)
        patterns=[('noise',noise),('repeated',noise[:4096]*(n//4096))]
        if seed%2:
            patterns.reverse()
        for label,data in patterns:
            for codec in (['zlib','raw'] if seed%6 in (0,1,4) else ['raw','zlib']):
                rows.append(dict(pattern=label,**roundtrip(data,codec,folder)))
    return rows
