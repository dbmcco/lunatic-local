"""Local tests for the ragged continuous-decode comparison. Synthetic arrivals only."""
import json
import unittest

from extra_batch import FIELDS, STEP_MS, WIDTHS, sweep

SEED = 7


def windows(entries):
    return [list(entries.get(i, [])) for i in range(12)]


class Batch(unittest.TestCase):
    def rows(self, entries=None, seed=SEED):
        return sweep(seed, windows(entries or {}))

    def test_shape_and_fields(self):
        rows = self.rows()
        self.assertEqual(len(rows), 14 * 4 * 2)
        self.assertEqual(len(rows[0]), len(FIELDS))
        self.assertEqual(tuple(rows[0]), FIELDS)
        seen = {}
        for row in rows:
            seen[(row['scenario'], row['bucket'])] = seen.get(
                (row['scenario'], row['bucket']), 0) + 1
            self.assertIs(type(row['width']), int)
            self.assertIs(type(row['factor']), float)
        self.assertEqual(sum(1 for (s, _) in seen if s == 'observed'), 12)
        self.assertEqual([b for (s, b) in seen if s != 'observed'], [-1, -1])
        self.assertEqual(sorted(seen.values()), [8] * 12 + [8, 8])
        self.assertEqual(sorted({r['width'] for r in rows}), list(WIDTHS))
        self.assertEqual(sorted({r['factor'] for r in rows}), [0.25, 1.0])

    def test_token_parity_across_width_and_factor(self):
        groups = {}
        for row in self.rows({0: [0, 4000, 9000], 5: [250000]}):
            key = (row['scenario'], row['bucket'])
            groups.setdefault(key, set()).add((row['jobs'], row['tokens']))
        self.assertEqual(len(groups), 14)
        for key, values in groups.items():
            self.assertEqual(len(values), 1, key)

    def test_causal_times(self):
        for row in self.rows({2: [0, 8, 299999]}):
            if row['jobs'] == 0:
                self.assertIsNone(row['p95FirstMs'])
                self.assertIsNone(row['p95CloseMs'])
                self.assertEqual(row['drainMs'], 0)
                self.assertEqual(row['busyMs'], 0)
                continue
            self.assertGreaterEqual(row['p95FirstMs'], STEP_MS)
            self.assertGreaterEqual(row['p95CloseMs'], row['p95FirstMs'])
            self.assertGreaterEqual(row['drainMs'], row['busyMs'])
            self.assertGreaterEqual(row['busyMs'], STEP_MS)

    def test_single_job_exact_drain(self):
        rows = self.rows({3: [0]})
        for row in rows:
            if row['bucket'] != 3:
                continue
            self.assertEqual(row['jobs'], 1)
            span = STEP_MS * row['tokens']
            self.assertEqual(row['drainMs'], span)
            self.assertEqual(row['busyMs'], span)
            self.assertEqual(row['p95FirstMs'], STEP_MS)
            self.assertEqual(row['p95CloseMs'], span)

    def test_tick_boundary_join(self):
        alone = [r for r in self.rows({0: [0]}) if r['bucket'] == 0][0]
        pair = [r for r in self.rows({0: [0, 8]}) if r['bucket'] == 0]
        first = alone['tokens']
        for row in pair:
            second = row['tokens'] - first
            self.assertEqual(row['jobs'], 2)
            if row['width'] > 1:
                continue
            # Job two cannot start before the tick that follows job one's last step.
            self.assertEqual(row['drainMs'], STEP_MS * (first + second))
            self.assertEqual(row['p95FirstMs'], STEP_MS * first + STEP_MS - 8)
            self.assertEqual(row['p95CloseMs'], STEP_MS * (first + second) - 8)

    def test_batched_step_cost(self):
        alone = [r for r in self.rows({0: [0]}) if r['bucket'] == 0][0]
        rows = [r for r in self.rows({0: [0, 0]}) if r['bucket'] == 0]
        first = alone['tokens']
        for row in rows:
            second = row['tokens'] - first
            short, long_ = min(first, second), max(first, second)
            if row['width'] == 1:
                self.assertEqual(row['drainMs'], STEP_MS * (first + second))
            if row['width'] == 2 and row['factor'] == 0.25:
                # Both arrivals join one tick; the tail runs as a single-token step.
                self.assertEqual(row['drainMs'], 20 * short + STEP_MS * (long_ - short))
            if row['width'] > 1 and row['factor'] == 1.0:
                self.assertEqual(row['drainMs'], STEP_MS * (first + second))

    def test_no_gain_control_matches_serial(self):
        rows = self.rows({1: [0, 16, 7000], 6: [120000, 120001, 120002, 299000]})
        serial = {(r['scenario'], r['bucket']): (r['drainMs'], r['busyMs'])
                  for r in rows if r['width'] == 1 and r['factor'] == 1.0}
        for row in rows:
            if row['factor'] != 1.0:
                continue
            key = (row['scenario'], row['bucket'])
            self.assertEqual((row['drainMs'], row['busyMs']), serial[key], key)

    def test_no_arrival_identity(self):
        text = json.dumps(self.rows({0: [0, 50]}))
        self.assertEqual({k for row in self.rows() for k in row}, set(FIELDS))
        for banned in ('"id"', 'arrival', 'seed'):
            self.assertNotIn(banned, text)

    def test_empty_and_deterministic(self):
        rows = self.rows({})
        self.assertTrue(all(r['jobs'] == 0 for r in rows if r['scenario'] == 'observed'))
        self.assertEqual(rows, sweep(SEED, windows({})))
        other = sweep(SEED + 1, windows({}))
        self.assertNotEqual([r['tokens'] for r in rows], [r['tokens'] for r in other])

    def test_rejects_bad_windows(self):
        for bad in ([[0]] * 11, [[1, 0]] + [[]] * 11, [[-1]] + [[]] * 11,
                    [[300000]] + [[]] * 11, [[0.0]] + [[]] * 11, None):
            with self.assertRaises(ValueError):
                sweep(SEED, bad)


if __name__ == '__main__':
    unittest.main()

class Rotation(unittest.TestCase):
    def test_one_sequence_one_token_quantum_admits_on_boundary(self):
        from extra_batch import rotate
        a=rotate([0,16],[4,1],1)
        self.assertEqual(a,dict(jobs=2,tokens=5,drainMs=80,busyMs=80,p95FirstMs=16,p95CloseMs=80))
        b=rotate([0,16],[4,1],16)
        self.assertEqual(b['p95FirstMs'],64)
        self.assertEqual(b['p95CloseMs'],64)
        self.assertEqual(a['busyMs'],b['busyMs'])

    def test_rotation_arms_preserve_arrivals_and_work(self):
        rows=sweep(21,windows({0:[0,0,4,802],1:[1000]}),rotations=True)
        self.assertEqual(len(rows),140)
        for r in rows:
            if not r['quantum']:
                continue
            base=next(x for x in rows if x['scenario']==r['scenario'] and x['bucket']==r['bucket']
                      and not x['quantum'] and x['width']==1)
            for k in ('tokens','jobs','busyMs','drainMs'):
                self.assertEqual(base[k],r[k])
