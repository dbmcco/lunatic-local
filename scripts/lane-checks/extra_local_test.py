import tempfile
import unittest
from pathlib import Path
import extra_decode as dec
import extra_prefill as pf
import extra_tier as tier


class Prefill(unittest.TestCase):
    def test_arrival_before_first_checkpoint_still_pays_for_the_chunk(self):
        # 2048 token slices with exactly one ms per token.
        self.assertEqual(pf.pair(5,0,2048,200000),(2048,0,2043))
        self.assertEqual(pf.pair(5,200000,2048,200000),(2048,2048,2043))
        self.assertEqual(pf.pair(0,200000,2048,200000),(0,0,0))
        self.assertEqual(pf.pair(2048,200000,2048,200000),(2048,2048,0))

    def test_reuse_is_bounded_by_available_exact_state_not_common_text(self):
        self.assertEqual(pf.pair(999999,99896,2048,200000),(200000,98304,0))
        self.assertEqual(pf.pair(999999,200000,2048,200000),(200000,200000,0))
        self.assertEqual(pf.pair(999999,4,1024,200000),(200000,0,0))

    def test_each_pair_is_independent_and_debits_waste(self):
        rows=pf.sweep([[0,1000,1000],[]]+[[]]*10)
        self.assertTrue(rows)
        for r in rows:
            self.assertEqual(r['computed'],r['used']+r['wasted'])
            if r['bucket'] in (0,1):
                self.assertEqual(r['pairs'],2 if r['bucket']==0 else 0)
            self.assertEqual(r['deltaMs'],r['baselineMs']-r['candidateMs'])
            if r['common']==0:
                self.assertLessEqual(r['deltaMs'],0)
                self.assertEqual(r['used'],0)


class Decode(unittest.TestCase):
    def test_tokens_match_serial_even_with_correction_and_ragged_tail(self):
        for seed in [1,2,101]:
            for n in [1,2,7,8,9,37,257]:
                for width in [2,4,8]:
                    for agree in [0,.5,1]:
                        got,drafted,verified,steps,accepted=dec.generate(seed,n,width,agree)
                        self.assertEqual(got,dec.greedy(seed,n))
                        self.assertIn(n-accepted,(steps-1,steps))
                        self.assertGreaterEqual(verified,drafted)
                        if agree==0:
                            self.assertEqual((steps,accepted),(n,0))
                        if agree==1:
                            self.assertEqual(steps,(n+width)//(width+1))
                            self.assertEqual(verified,n)

    def test_no_free_speedup_when_verifier_is_serial(self):
        rows=dec.sweep(3)
        self.assertTrue(any(r['speedup']>1 for r in rows))
        for r in rows:
            if r['verifyExtra']==1 or not r['agree']:
                self.assertLess(r['speedup'],1)
            self.assertTrue(r['matched'])


class Tier(unittest.TestCase):
    def test_exact_private_round_trip_and_corrupt_restore(self):
        with tempfile.TemporaryDirectory() as d:
            for codec in ['raw','zlib']:
                data=b'abc'*1024
                r=tier.roundtrip(data,codec,Path(d))
                self.assertTrue(r['matched'])
                self.assertEqual(r['bytes'],len(data))
                self.assertEqual(list(Path(d).iterdir()),[])
                with self.assertRaises(ValueError):
                    tier.restore(codec,b'wrong',data)
            self.assertLess(r['stored'],r['bytes'])
            with self.assertRaises(ValueError):
                tier.roundtrip(data,'other',Path(d))

class Counterbalance(unittest.TestCase):
    def test_foreground_saving_and_extra_busy_time_are_separate(self):
        for row in pf.sweep([[0,6500,15000,90000]]+[[]]*11):
            self.assertEqual(row['extraBusyMs'],row['speculativeMs']+row['candidateMs']
                             -row['blockedMs']-row['baselineMs'])
            if row['common']==0:
                self.assertEqual(row['extraBusyMs'],row['speculativeMs'])
            elif row['common']==200000:
                self.assertEqual(row['extraBusyMs'],0)

    def test_tier_patterns_and_codecs_both_go_first(self):
        from unittest.mock import patch
        with patch('extra_tier.roundtrip',side_effect=lambda data,codec,folder:dict(codec=codec)):
            firsts=[tier.sweep(i,None)[0] for i in range(100,106)]
        self.assertEqual(sum(x['pattern']=='noise' for x in firsts),3)
        self.assertEqual(sum(x['codec']=='raw' for x in firsts),3)
        self.assertEqual(len({(x['pattern'],x['codec']) for x in firsts}),4)
