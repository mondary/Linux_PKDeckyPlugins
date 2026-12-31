import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("DECKY_PLUGIN_DIR", os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

with mock.patch.dict(sys.modules, {"decky_plugin": mock.MagicMock()}):
    import main  # noqa: E402


def sample_config() -> str:
    with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "template_neptune.vdf"), encoding="utf-8") as handle:
        return handle.read()


class TestPatchNeptune(unittest.TestCase):
    def test_template_already_bound_reports_already(self):
        text = sample_config()
        self.assertEqual(main.patch_neptune(text)[1], "already")
        self.assertEqual(main.patch_neptune(text)[0], text)

    def test_empty_r4_block_gets_binding(self):
        base = sample_config()
        span = main.block_span(base, main.R4_INPUT)
        assert span is not None
        text = base[:span[0]] + main.empty_activators_block(main.R4_INPUT) + base[span[1]:]
        new_text, outcome = main.patch_neptune(text)
        self.assertEqual(outcome, "applied")
        self.assertIn('"binding"\t\t"controller_action SCREENSHOT, , "', new_text)
        self.assertEqual(new_text, base)

    def test_existing_other_binding_is_replaced(self):
        text = sample_config().replace(
            '"binding"\t\t"controller_action SCREENSHOT, , "',
            '"binding"\t\t"key_press LEFT_ARROW, , "',
        )
        new_text, outcome = main.patch_neptune(text)
        self.assertEqual(outcome, "applied")
        self.assertIn("controller_action SCREENSHOT", new_text)
        self.assertNotIn("LEFT_ARROW, , ", new_text)

    def test_missing_input_reports_not_found(self):
        base = sample_config()
        span = main.block_span(base, main.R4_INPUT)
        assert span is not None
        text = base[:span[0]] + base[span[1]:]
        new_text, outcome = main.patch_neptune(text)
        self.assertEqual(outcome, "input_not_found")
        self.assertEqual(new_text, text)


if __name__ == "__main__":
    unittest.main()
