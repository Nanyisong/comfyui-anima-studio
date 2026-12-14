"""The prompt the regions node composes. Needs the Python of ComfyUI, for torch."""

import importlib.util
import sys
import types
import unittest
from pathlib import Path

import torch

# What the node takes from ComfyUI is not needed here
for name in ("comfy", "comfy.patcher_extension", "comfy.ldm", "comfy.ldm.modules", "comfy.ldm.modules.attention"):
    sys.modules.setdefault(name, types.ModuleType(name))
sys.modules["comfy"].patcher_extension = sys.modules["comfy.patcher_extension"]
attention = sys.modules["comfy.ldm.modules.attention"]
attention.AttentionTensorContainer = attention.optimized_attention = None

spec = importlib.util.spec_from_file_location("anima_regions", Path(__file__).parents[1] / "regions.py")
regions = importlib.util.module_from_spec(spec)
spec.loader.exec_module(regions)


class ComposeTest(unittest.TestCase):
    def test_tells_where_each_region_is_from_left_to_right(self):
        composed, sentences = regions.compose("safe, a park,", [(0.55, 0.1, 0.4, 0.9), (0.05, 0.1, 0.4, 0.9)],
                                              ["silver man.", " red woman, "])
        self.assertEqual(composed, "safe, a park. On the left: red woman. On the right: silver man.")
        self.assertEqual(sentences, ["On the right: silver man.", "On the left: red woman."])

    def test_close_contact_does_not_say_where(self):
        composed, sentences = regions.compose("an embrace", [(0.4, 0.1, 0.4, 0.9), (0.2, 0.1, 0.4, 0.9)],
                                              ["silver man", "red woman"], False)
        self.assertEqual(composed, "an embrace. red woman. silver man.")
        self.assertEqual(sentences, ["silver man.", "red woman."])

    def test_finds_the_sentence_of_each_region_however_they_stand(self):
        ids = lambda text: [ord(sign) for sign in text]
        stacked = [(0, 0, 0.5, 0.5), (0.5, 0, 0.5, 0.5), (0.5, 0.5, 0.5, 0.5), (0, 0.5, 0.5, 0.5)]
        for texts in (["robin", "tatsumaki", "fern", "one more"], ["a cat"] * 4):
            for placed in (True, False):
                composed, sentences = regions.compose("four,", stacked, texts, placed)
                spans = regions.spans_of(ids, composed, sentences, stacked)
                self.assertEqual(["".join(composed[i] for i in span) for span in spans], sentences)
                self.assertEqual(len({span[0] for span in spans}), 4)

    def test_names_corners_and_backgrounds_and_counts_when_words_repeat(self):
        self.assertEqual(regions.places_of([(0, 0, 1, 1), (0.02, 0.02, 0.3, 0.4), (0.4, 0.6, 0.2, 0.3)]),
                         ["In the background", "At the top left", "At the bottom"])
        self.assertEqual(regions.places_of([(0.17, 0.1, 0.16, 0.9), (0.0, 0.1, 0.16, 0.9)]),
                         ["Second from the left", "First from the left"])

    def test_a_large_region_with_nothing_on_it_is_not_the_background(self):
        composed, _ = regions.compose("1girl, cafe", [(0.05, 0.1, 0.9, 0.85)], ["drinking coffee"])
        self.assertEqual(composed, "1girl, cafe. drinking coffee.")
        # A small one alone still says where it is
        self.assertEqual(regions.places_of([(0.0, 0.7, 0.3, 0.3)]), ["At the bottom left"])
        # Nor is it beside another one, which does not lie on it
        self.assertEqual(regions.places_of([(0.0, 0.0, 0.65, 1.0), (0.66, 0.1, 0.34, 0.8)]), ["On the left", "On the right"])

    def divided(self, *boxes):
        masks = []
        for x, y, w, h in boxes:
            mask = torch.zeros(10, 20)
            mask[round(y * 10):round((y + h) * 10), round(x * 20):round((x + w) * 20)] = 1
            masks.append(mask)
        return regions.divide(masks, boxes)

    def test_neighbours_share_their_overlap_down_the_middle(self):
        left, right = self.divided((0.0, 0.0, 0.6, 1.0), (0.4, 0.0, 0.6, 1.0))
        self.assertEqual((left[5].sum(), right[5].sum()), (10, 10))
        self.assertEqual(float((left * right).sum()), 0.0)

    def test_a_small_region_takes_its_place_from_the_one_around_it(self):
        sky, thing = self.divided((0.0, 0.0, 1.0, 1.0), (0.1, 0.2, 0.3, 0.4))
        self.assertEqual(float(thing.sum()), 24.0)
        self.assertEqual(float(sky.sum()), 200.0 - 24.0)

    def test_gives_a_spot_the_region_it_lies_in(self):
        sky = {"x": 0, "y": 0, "w": 1, "h": 1}
        woman = {"x": 0.0, "y": 0.0, "w": 0.6, "h": 1.0}
        man = {"x": 0.4, "y": 0.0, "w": 0.6, "h": 1.0}
        spot = lambda left, right: torch.zeros(10, 20).index_fill(1, torch.arange(left, right), 1.0)
        self.assertIs(regions.region_for(spot(1, 4), [sky, woman]), woman)
        self.assertIs(regions.region_for(spot(16, 19), [sky, woman]), sky)
        self.assertIs(regions.region_for(spot(11, 14), [woman, man]), man)
        self.assertIsNone(regions.region_for(spot(15, 20), [woman]))
        # The detailer asks without regions too
        self.assertIsNone(regions.region_for(spot(1, 4), []))

    def test_takes_the_rectangle_of_a_mask(self):
        mask = torch.zeros(10, 20)
        mask[2:5, 10:20] = 1
        self.assertEqual(regions.box_of(mask), (0.5, 0.2, 0.5, 0.3))
        self.assertIsNone(regions.box_of(torch.zeros(4, 4)))

    def test_finds_the_tokens_of_a_sentence_without_its_end(self):
        self.assertEqual(regions.span_of([5, 6, 7, 8, 1], [7, 8, 1]), [2, 3])
        self.assertEqual(regions.span_of([7, 8, 9, 7, 8], [7, 8, 1]), [3, 4])
        self.assertEqual(regions.span_of([7, 8, 9, 7, 8], [7, 8, 1], 3), [0, 1])
        with self.assertRaises(ValueError):
            regions.span_of([5, 6, 1], [7, 1])


if __name__ == "__main__":
    unittest.main()
