import unittest

from engine import LineRejected, map_words


class TestTiming(unittest.TestCase):
    def test_shared_boundary_preserves_outer_times(self):
        spans = map_words("甲乙丙", [("甲", 4, 4.32), ("乙", 4.32, 4.32), ("丙", 4.32, 5)], 11810)
        self.assertEqual([(s["startMs"], s["endMs"]) for s in spans],
                         [(4000, 4280), (4280, 4360), (4360, 5000)])
        self.assertTrue(spans[1]["estimated"])

    def test_rest_is_not_a_sustained_note(self):
        spans = map_words("甲乙", [("甲", 1, 1.92), ("乙", 4, 4)], 9750)
        self.assertEqual(spans[0]["endMs"], 1920)
        self.assertEqual((spans[1]["startMs"], spans[1]["endMs"]), (4000, 4080))

    def test_multiple_collapsed_units_need_space_and_an_anchor(self):
        spans = map_words("甲乙丙丁", [("甲", 0, .16), ("乙", .16, .16),
                                    ("丙", .16, .16), ("丁", .16, .4)], 400)
        self.assertEqual([s["endMs"] for s in spans], [120, 160, 200, 400])
        with self.assertRaisesRegex(LineRejected, "zero_duration"):
            map_words("甲乙", [("甲", .16, .16), ("乙", .16, .16)], 400)
        with self.assertRaisesRegex(LineRejected, "overlap"):
            map_words("甲乙", [("甲", 0, .24), ("乙", .16, .16)], 400)
        with self.assertRaisesRegex(LineRejected, "past_end"):
            map_words("甲乙", [("甲", 0, .24), ("乙", .48, .48)], 320)
