"""The sizes the detailer redraws in. Needs the Python of ComfyUI, for torch."""

import importlib
import sys
import types
import unittest
from pathlib import Path

# What the node takes from ComfyUI is not needed here
for name in ("comfy", "comfy.model_management", "comfy.samplers", "comfy.utils", "comfy.patcher_extension",
             "comfy.ldm", "comfy.ldm.modules", "comfy.ldm.modules.attention", "nodes"):
    module = sys.modules.setdefault(name, types.ModuleType(name))
    parent, _, child = name.rpartition(".")
    if parent:
        setattr(sys.modules[parent], child, module)
attention = sys.modules["comfy.ldm.modules.attention"]
attention.AttentionTensorContainer = attention.optimized_attention = None

package = types.ModuleType("studio_detail")
package.__path__ = [str(Path(__file__).parents[1])]
sys.modules["studio_detail"] = package
detail = importlib.import_module("studio_detail.detail")


class WorkSizeTest(unittest.TestCase):
    def test_draws_a_small_piece_large_and_a_large_one_in_its_own_size(self):
        self.assertEqual(detail.work_size(400, 200, 1024), (1024, 512))
        self.assertEqual(detail.work_size(1280, 640, 1024), (1280, 640))
        self.assertEqual(detail.work_size(3000, 1500, 1024), (1536, 768))

    def test_takes_the_chosen_size_whatever_the_piece_is(self):
        self.assertEqual(detail.work_size(1280, 640, 1024, 768), (768, 384))
        self.assertEqual(detail.work_size(400, 200, 1024, 2048), (2048, 1024))


if __name__ == "__main__":
    unittest.main()
