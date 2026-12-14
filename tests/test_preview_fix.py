"""The correction of the preview through the light decoder."""

import importlib.util
import types
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("anima_preview_fix", Path(__file__).parents[1] / "preview_fix.py")
preview_fix = importlib.util.module_from_spec(spec)
spec.loader.exec_module(preview_fix)


def previewer(**model):
    return types.SimpleNamespace(taesd=types.SimpleNamespace(first_stage_model=types.SimpleNamespace(**model)))


class CorrectedTest(unittest.TestCase):
    def setUp(self):
        self.decode = preview_fix.corrected(lambda each, x0: x0, lambda x0: x0 * 10)

    def test_scales_back_for_the_light_decoder_of_anima(self):
        self.assertEqual(self.decode(previewer(latent_format=None, latent_channels=16), 2), 20)

    def test_leaves_other_decoders_be(self):
        for model in ({"latent_format": object(), "latent_channels": 16}, {"latent_format": None, "latent_channels": 48},
                      {"latent_channels": 16}, {}):
            self.assertEqual(self.decode(previewer(**model), 2), 2, model)


class PacedTest(unittest.TestCase):
    def drawn(self, every, total):
        """The steps of a run that are decoded."""
        decode = preview_fix.sparing(lambda each, kind, x0: x0)
        made = []
        prepare = preview_fix.paced(lambda: lambda step, x0, x, total_steps: made.append(decode(None, "JPEG", x0)),
                                    lambda: every)
        callback = prepare()
        for step in range(total):
            callback(step, step + 1, None, total)
        return [each for each in made if each is not None]

    def test_decodes_only_what_the_page_shows(self):
        self.assertEqual(self.drawn(10, 30), [10, 20])
        self.assertEqual(self.drawn(10, 10), [])
        self.assertEqual(self.drawn(1, 4), [1, 2, 3])

    def test_leaves_runs_that_say_nothing_be(self):
        self.assertEqual(self.drawn(0, 3), [1, 2, 3])
        self.assertFalse(preview_fix.skip["step"])

    def test_reads_the_interval_of_the_running_prompt(self):
        def queue(*extras):
            running = {number: (number, "id", {}, extra) for number, extra in enumerate(extras)}
            return types.SimpleNamespace(currently_running=running)

        self.assertEqual(preview_fix.every_running(queue({preview_fix.EVERY: 5})), 5)
        for other in (queue(), queue({}), queue({preview_fix.EVERY: "x"}), queue({preview_fix.EVERY: -3})):
            self.assertEqual(preview_fix.every_running(other), 0)

