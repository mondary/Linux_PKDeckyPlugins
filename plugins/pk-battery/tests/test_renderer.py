import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "renderer"))
import renderer  # noqa: E402


def make_supply(root, name, kind, capacity=None, status=None):
    base = os.path.join(root, name)
    os.makedirs(base)
    with open(os.path.join(base, "type"), "w", encoding="utf-8") as handle:
        handle.write(kind + "\n")
    if capacity is not None:
        with open(os.path.join(base, "capacity"), "w", encoding="utf-8") as handle:
            handle.write(str(capacity) + "\n")
    if status is not None:
        with open(os.path.join(base, "status"), "w", encoding="utf-8") as handle:
            handle.write(status + "\n")


class ReadBatteryTests(unittest.TestCase):
    def test_reads_battery(self):
        with tempfile.TemporaryDirectory() as root:
            make_supply(root, "BAT1", "Battery", "82", "Discharging")
            self.assertEqual(renderer.read_battery(root), (82, "Discharging"))

    def test_skips_mains_adapter(self):
        with tempfile.TemporaryDirectory() as root:
            make_supply(root, "ACAD", "Mains", "100", "Online")
            make_supply(root, "BAT1", "Battery", "47", "Charging")
            self.assertEqual(renderer.read_battery(root), (47, "Charging"))

    def test_unreadable_capacity_is_skipped(self):
        with tempfile.TemporaryDirectory() as root:
            make_supply(root, "BAT1", "Battery", "oops")
            self.assertEqual(renderer.read_battery(root), (None, ""))

    def test_missing_capacity_file_is_skipped(self):
        with tempfile.TemporaryDirectory() as root:
            make_supply(root, "BAT1", "Battery")
            self.assertEqual(renderer.read_battery(root), (None, ""))

    def test_no_supplies(self):
        with tempfile.TemporaryDirectory() as root:
            self.assertEqual(renderer.read_battery(root), (None, ""))


class ColorTests(unittest.TestCase):
    GREEN = (0.36, 0.83, 0.42)
    RED = (1.0, 0.36, 0.36)
    AMBER = (1.0, 0.78, 0.30)
    WHITE = (1.0, 1.0, 1.0)

    def test_charging_is_green_at_any_level(self):
        for percent in (5, 50, 99):
            self.assertEqual(renderer.level_color(percent, "Charging"), self.GREEN)

    def test_discharging_thresholds(self):
        self.assertEqual(renderer.level_color(0, "Discharging"), self.RED)
        self.assertEqual(renderer.level_color(14, "Discharging"), self.RED)
        self.assertEqual(renderer.level_color(15, "Discharging"), self.AMBER)
        self.assertEqual(renderer.level_color(29, "Discharging"), self.AMBER)
        self.assertEqual(renderer.level_color(30, "Discharging"), self.WHITE)
        self.assertEqual(renderer.level_color(100, "Discharging"), self.WHITE)

    def test_unknown_level_is_white(self):
        self.assertEqual(renderer.level_color(None, ""), self.WHITE)

    def test_pill_text(self):
        self.assertEqual(renderer.pill_text(82), "82%")
        self.assertEqual(renderer.pill_text(0), "0%")
        self.assertIsNone(renderer.pill_text(None) or None)
        self.assertEqual(renderer.pill_text(None), "")


class GeometryTests(unittest.TestCase):
    def test_top_right(self):
        x, y, w, h = renderer.pill_geometry(1280, 800, 60, 20, "top-right")
        self.assertEqual(x + w, 1280 - renderer.MARGIN)
        self.assertEqual(y, renderer.MARGIN)

    def test_bottom_left(self):
        x, y, w, h = renderer.pill_geometry(1280, 800, 60, 20, "bottom-left")
        self.assertEqual(x, renderer.MARGIN)
        self.assertEqual(y + h, 800 - renderer.MARGIN)

    def test_all_corners_stay_inside_the_screen(self):
        for position in renderer.POSITIONS:
            x, y, w, h = renderer.pill_geometry(1280, 800, 60, 20, position)
            self.assertGreaterEqual(x, 0)
            self.assertGreaterEqual(y, 0)
            self.assertLessEqual(x + w, 1280)
            self.assertLessEqual(y + h, 800)

    def test_oversized_text_is_clamped(self):
        x, y, w, h = renderer.pill_geometry(200, 100, 500, 20, "top-right")
        self.assertGreaterEqual(x, 0)
        self.assertLessEqual(x + w, 200)


class SettingsTests(unittest.TestCase):
    def test_defaults_when_not_a_dict(self):
        self.assertEqual(renderer.validate_settings("nope"), renderer.DEFAULT_SETTINGS)

    def test_valid_fields_survive(self):
        cleaned = renderer.validate_settings(
            {"enabled": False, "display": "outside", "position": "bottom-left", "opacity": 0.5},
        )
        self.assertEqual(cleaned["enabled"], False)
        self.assertEqual(cleaned["display"], "outside")
        self.assertEqual(cleaned["position"], "bottom-left")
        self.assertEqual(cleaned["opacity"], 0.5)

    def test_invalid_fields_fall_back_to_defaults(self):
        cleaned = renderer.validate_settings(
            {"display": "sometimes", "position": "middle", "opacity": 5, "enabled": "yes"},
        )
        self.assertEqual(cleaned, renderer.DEFAULT_SETTINGS)

    def test_old_settings_without_display_default_to_games(self):
        self.assertEqual(renderer.validate_settings({"enabled": True})["display"], "games")

    def test_boolean_opacity_is_rejected(self):
        self.assertEqual(renderer.valid_settings_fields({"opacity": True}), {})

    def test_partial_patch_keeps_only_valid_fields(self):
        self.assertEqual(
            renderer.valid_settings_fields({"enabled": False, "bogus": 1}),
            {"enabled": False},
        )


class FocusTests(unittest.TestCase):
    def test_only_non_steam_app_ids_count_as_in_game(self):
        self.assertFalse(renderer.in_game_from_focus(None))
        self.assertFalse(renderer.in_game_from_focus(0))
        self.assertFalse(renderer.in_game_from_focus(769))
        self.assertTrue(renderer.in_game_from_focus(1361510))


class DisplayModeTests(unittest.TestCase):
    def test_games_only_shows_in_game(self):
        self.assertTrue(renderer.visible_in_context("games", True))
        self.assertFalse(renderer.visible_in_context("games", False))

    def test_outside_only_shows_outside_game(self):
        self.assertFalse(renderer.visible_in_context("outside", True))
        self.assertTrue(renderer.visible_in_context("outside", False))

    def test_both_shows_everywhere(self):
        self.assertTrue(renderer.visible_in_context("both", True))
        self.assertTrue(renderer.visible_in_context("both", False))


class VisibilityTests(unittest.TestCase):
    def test_disabled_hides_without_preview(self):
        config = {"enabled": False, "display": "both"}
        self.assertFalse(renderer.should_show(config, 50, True, 100.0, 0.0))

    def test_preview_shows_even_when_disabled(self):
        config = {"enabled": False, "display": "games"}
        self.assertTrue(renderer.should_show(config, 50, False, 100.0, 105.0))

    def test_preview_ends_after_deadline(self):
        config = {"enabled": False, "display": "games"}
        self.assertFalse(renderer.should_show(config, 50, False, 105.0, 105.0))

    def test_enabled_respects_display_mode(self):
        games = {"enabled": True, "display": "games"}
        outside = {"enabled": True, "display": "outside"}
        self.assertTrue(renderer.should_show(games, 50, True, 0.0, 0.0))
        self.assertFalse(renderer.should_show(games, 50, False, 0.0, 0.0))
        self.assertFalse(renderer.should_show(outside, 50, True, 0.0, 0.0))
        self.assertTrue(renderer.should_show(outside, 50, False, 0.0, 0.0))

    def test_missing_battery_hides_even_in_preview(self):
        config = {"enabled": True, "display": "both"}
        self.assertFalse(renderer.should_show(config, None, True, 0.0, 50.0))


class MessageTests(unittest.TestCase):
    def test_full_message(self):
        message = renderer.parse_message(
            '{"enabled": false, "display": "both", "position": "top-left", "opacity": 0.4}',
        )
        self.assertEqual(
            message,
            {"enabled": False, "display": "both", "position": "top-left", "opacity": 0.4},
        )

    def test_preview_message(self):
        self.assertEqual(renderer.parse_message('{"preview_seconds": 10}'), {"preview_seconds": 10.0})

    def test_bad_json(self):
        self.assertIsNone(renderer.parse_message("{oops"))

    def test_non_object(self):
        self.assertIsNone(renderer.parse_message("[1, 2]"))

    def test_only_invalid_fields(self):
        self.assertIsNone(renderer.parse_message('{"position": "middle"}'))

    def test_preview_out_of_range_is_dropped(self):
        self.assertIsNone(renderer.parse_message('{"preview_seconds": 0}'))


if __name__ == "__main__":
    unittest.main()
