import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import night


class Schedule(unittest.TestCase):
    def test_isolated_second_runner_has_own_sink_and_start_offset(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            t,_=night.schedule('2026-12-23')
            now=[t-50]
            observed=[]
            log=root/'synthetic'
            log.write_text(f'lunatic: request {t-250} agent=test\n')
            def wait(s):
                now[0]+=round(1000*s)
            def extra(seed,windows):
                observed.append((now[0]-t,seed))
                return {'extra':True}
            with patch('night.simulate') as original:
                night.run(root,log,'2026-12-23',lambda:now[0],wait,
                          experiment=extra,summary=lambda rows:str(len(rows)),settle_ms=90000)
                original.assert_not_called()
            self.assertEqual(observed,[(i*night.HOUR+90000,1188+12*i) for i in range(1,7)])
            self.assertEqual((root/'morning.md').read_text(),'6')
            self.assertTrue(all(r['extra'] for r in night.reports(root)))


class Evidence(unittest.TestCase):
    def test_partial_arms_and_duplicate_keys_are_not_results(self):
        from extra_main import grid, validate
        with self.assertRaises(ValueError):
            validate({},12,[[]]*12)
        rows=[dict(a=1,b=i) for i in (5,6)]
        grid(rows,('a','b'),[(1,5),(1,6)])
        for invalid in (rows[:-1],rows+[rows[0]],rows+[dict(a=2,b=4)]):
            with self.assertRaises(ValueError):
                grid(invalid,('a','b'),[(1,5),(1,6)])

    def test_no_partial_morning_or_unbounded_window(self):
        from extra_main import summarize, run_round
        with self.assertRaises(ValueError):
            summarize([])
        with self.assertRaises(ValueError):
            run_round(1200,[[0]*10001]+[[]]*11,None,None,None)

    def test_pipeline_identity_is_required(self):
        from extra_main import verify_pipeline
        p=[dict(segment=s,delayMs=d,serialUs=122,pipelineUs=112,prepUs=3,
                tokens=15000,matched=True) for s in ('warm','displaced') for d in (0,20)]
        verify_pipeline(p)
        for k,v in [('matched',False),('tokens',14999),('prepUs',-5)]:
            with self.assertRaises(ValueError):
                verify_pipeline(p[1:]+[dict(p[0],**{k:v})])

class Limits(unittest.TestCase):
    def test_terminal_counts_do_not_turn_drops_into_hits(self):
        from extra_report import coverage
        rows=[dict(counts=dict(request=10,done=7,served=1,dropped=2,
                               gone=3,noWall=1,invalid=1))]*6
        observed=coverage(rows)
        for text in ('60 arrivals','12 dropped','18 gone','6 without wall','6 invalid'):
            self.assertIn(text,observed)

    def test_late_process_cannot_report_success(self):
        from extra_main import require_complete
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(RuntimeError):
                require_complete(Path(d))

    def test_failed_kernel_names_stage_not_output(self):
        from extra_main import invoke
        import sys
        with self.assertRaisesRegex(RuntimeError,'pipeline exit 8') as ctx:
            invoke('pipeline',sys.executable,'-c',"import sys;print('PRIVATE');sys.exit(8)")
        self.assertNotIn('PRIVATE',str(ctx.exception))
