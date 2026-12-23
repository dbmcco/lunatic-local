"""Local-only runner tests. Synthetic log fields only."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from night import observe, run, closed, schedule, HOUR, reports

T = 1798081200000


def line(event, ms, suffix=''):
    return f'lunatic: {event} {ms} agent=PRIVATE {suffix}\n'.encode()


class Night(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.log = self.root / 'log'

    def test_half_open_and_no_payload(self):
        good = 'prompt=108 cached=80 first_ms=20 gen=3 total_ms=50'
        self.log.write_bytes(b''.join([
            line('request',T-1), line('request',T,'do not retain'),
            line('request',T+300000), line('request',T+HOUR-1),
            line('done',T+1,good+' wall_ms=51 max_new=9'),
            line('done',T+2,good+' gone=1 wall_ms=72 max_new=9'),
            line('done',T+3,good),
            line('done',T+4,'prompt=2 cached=4'),
            line('served',T+5,'ok=1'), line('dropped',T+6),
            line('request',T+HOUR), b'lunatic: request 1798081200000 unfinished'
        ]))
        counts,windows = observe(self.log,T)
        self.assertEqual(windows,[[0],[0]]+[[]]*9+[[299999]])
        self.assertEqual(counts,dict(request=3,done=4,served=1,dropped=1,
            invalid=1,gone=1,noWall=1,wallN=2,wallP95Ms=72,prompt=324,cached=240))
        self.assertNotIn('PRIVATE',json.dumps([counts,windows]))

    def test_idle_missing_and_replaced_are_distinct(self):
        self.log.write_bytes(line('request',T-1))
        self.assertEqual(observe(self.log,T)[0]['request'],0)
        with self.assertRaises(FileNotFoundError):
            observe(self.root/'absent',T)
        self.log.write_bytes(line('request',T+2))
        with self.assertRaisesRegex(ValueError,'coverage'):
            observe(self.log,T)

    def test_calendar_and_stop(self):
        start,end = schedule('2026-12-23')
        self.assertEqual((start,end),(T,T+6*HOUR))
        self.assertFalse(closed(end+1199000,end,self.root))
        self.assertTrue(closed(end+1200000,end,self.root))
        (self.root/'STOP').touch()
        self.assertTrue(closed(start,end,self.root))

    def test_six_windows_and_duplicate_claim(self):
        self.log.write_bytes(line('request',T-1)+line('request',T))
        clock=[T-1000]
        def wait(seconds):
            clock[0]+=round(seconds*1000)
        def simulate(seed,windows):
            self.assertEqual(len(windows),12)
            return dict(cache=[],queue=[])
        with patch('night.simulate',side_effect=simulate) as sim:
            run(self.root,self.log,'2026-12-23',lambda:clock[0],wait)
            self.assertEqual(sim.call_count,6)
            self.assertEqual(len(reports(self.root)),6)
            self.assertEqual(sum(x['counts']['request'] for x in reports(self.root)),1)
            self.assertTrue((self.root/'morning.md').exists())
            with self.assertRaises(FileExistsError):
                run(self.root,self.log,'2026-12-23',lambda:clock[0],wait)

    def test_failure_is_not_a_measurement(self):
        self.log.write_bytes(line('request',T-1))
        with patch('night.simulate',side_effect=TimeoutError('PRIVATE')):
            with self.assertRaises(TimeoutError):
                run(self.root,self.log,'2026-12-23',lambda:T+3*HOUR,lambda _:None)
        self.assertFalse(reports(self.root))
        self.assertFalse((self.root/'morning.md').exists())

    def test_stale_start_cannot_launch(self):
        with patch('night.simulate') as sim:
            run(self.root,self.log,'2026-12-23',lambda:T+7*HOUR,lambda _:None)
            sim.assert_not_called()
        self.assertFalse((self.root/'morning.md').exists())

class Report(unittest.TestCase):
    def test_pair_deltas_use_same_seed_and_no_silent_failures(self):
        from night_report import cache_pairs, timing
        def cell(policy,seed,n):
            return dict(policy=policy,seed=seed,banks=8,scenario='test',uncovered=n)
        rows=[cell('always',1,200),cell('repeat',2,1700),cell('repeat',1,101),cell('always',2,1600)]
        self.assertEqual(cache_pairs(rows)[('test',8,'repeat')],[99,-100])
        with self.assertRaises(ValueError):
            cache_pairs(rows[1:])
        with self.assertRaises(ValueError):
            cache_pairs(rows+[rows[0]])
        turns=[dict(shortCount=0,p95WaitMs=None,p95CloseMs=None,longMs=300000),
               dict(shortCount=3,p95WaitMs=101,p95CloseMs=106,longMs=300001)]
        self.assertEqual(timing(turns),(1,1,101,106,300001))

    def test_no_reused_or_unmatched_seed_can_silently_vote(self):
        from night_report import cache_pairs
        a=dict(policy='always',banks=8,seed=910,scenario='held',uncovered=123,input=124)
        with self.assertRaises(ValueError):
            cache_pairs([a,dict(a,policy='cost',input=127)])

    def test_missing_queue_buckets_rejected(self):
        from night_report import validate
        with self.assertRaises(ValueError):
            validate(dict(queue=[],cache=[]),1200,[[]]*12)

    def test_speed_contrast_keeps_same_arrivals_and_excludes_empty_windows(self):
        from night_report import speed
        rows = [dict(policy='background',scenario='observed',chunk=1024,switchMs=10,
                     shortMs=2000,baseMs=b,longMs=ms,shortCount=n)
                for b,ms,n in [(266898,308000,20),(213518,250000,20),(266898,266898,0)]]
        self.assertEqual(speed(rows),{(2000,213518):(0,1),(2000,266898):(1,1)})

    def test_offset_matches_the_actual_instant(self):
        from night_report import local_stamp
        self.assertEqual(local_stamp(T),'2026-12-23 22:00 ET (UTC-05:00)')
        self.assertEqual(local_stamp(schedule('2026-07-01')[0]),'2026-07-01 22:00 ET (UTC-04:00)')
