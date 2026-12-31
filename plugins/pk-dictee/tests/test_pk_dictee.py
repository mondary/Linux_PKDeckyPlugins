import signal
import sys
import tempfile
import unittest
import wave
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import renderer
from hidraw_input import HidrawButtonWatcher, find_hidraw_nodes, parse_report
from local_dictation import (
    LocalDictation,
    LocalDictationError,
    clean_transcript,
    find_model,
    find_whisper_binary,
    parse_duration,
)


def deck_report(low: int = 0, high: int = 0) -> bytes:
    report = bytearray(64)
    report[2] = 9
    report[8:12] = low.to_bytes(4, "little")
    report[12:16] = high.to_bytes(4, "little")
    return bytes(report)


def write_wav(path: Path, seconds: float = 1.0) -> None:
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(16000)
        handle.writeframes(b"\x00\x00" * int(16000 * seconds))


class HidrawTests(unittest.TestCase):
    def test_parse_report_detects_r4_and_r5(self):
        self.assertEqual(parse_report(deck_report(0x10000, 0x400)), frozenset({"R4", "R5"}))
        self.assertEqual(parse_report(deck_report(0x10000, 0)), frozenset({"R5"}))
        self.assertEqual(parse_report(deck_report(0, 0x400)), frozenset({"R4"}))
        self.assertEqual(parse_report(deck_report()), frozenset())

    def test_parse_report_ignores_non_state_reports(self):
        report = bytearray(deck_report(0x10000))
        report[2] = 6
        self.assertIsNone(parse_report(bytes(report)))
        self.assertIsNone(parse_report(b"\x01\x00\x09"))
        self.assertIsNone(parse_report(b"\x00" * 16))

    def test_find_hidraw_nodes_filters_by_valve_deck_ids(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            deck = root / "hidraw3" / "device"
            other = root / "hidraw4" / "device"
            deck.mkdir(parents=True)
            other.mkdir(parents=True)
            (deck / "uevent").write_text("HID_ID=0003:000028DE:00001205\n", encoding="ascii")
            (other / "uevent").write_text("HID_ID=0003:0000046D:0000C52B\n", encoding="ascii")
            self.assertEqual(find_hidraw_nodes(str(root)), ["/dev/hidraw3"])

    def test_watcher_rejects_unknown_button(self):
        with self.assertRaises(ValueError):
            HidrawButtonWatcher(lambda button, pressed: None, ("R9",))

    def test_watcher_start_stop_without_devices(self):
        events = []
        watcher = HidrawButtonWatcher(lambda button, pressed: events.append((button, pressed)), ("R4",), "/nonexistent")
        watcher.start()
        self.assertTrue(watcher.status()["connected"] is False)
        watcher.stop()
        self.assertEqual(events, [])


class FeedbackRendererTests(unittest.TestCase):
    def test_parse_message_accepts_valid_states_and_limits(self):
        self.assertEqual(renderer.parse_message('{"state":"recording"}'), {"state": "recording"})
        message = renderer.parse_message('{"state":"error","text":"  Micro indisponible  ","seconds":9}')
        self.assertEqual(message, {"state": "error", "text": "Micro indisponible", "seconds": 9.0})
        self.assertIsNone(renderer.parse_message('{"state":"bogus"}'))
        self.assertIsNone(renderer.parse_message("not json"))

    def test_state_labels_colors_and_transient_visibility(self):
        self.assertEqual(renderer.state_text("recording"), "Enregistrement…")
        self.assertEqual(renderer.state_text("transcribing"), "Transcription…")
        self.assertEqual(renderer.state_text("done", "Texte inséré"), "Texte inséré")
        self.assertEqual(renderer.state_text("error", ""), "Erreur")
        self.assertNotEqual(renderer.state_color("recording"), renderer.state_color("done"))
        self.assertTrue(renderer.should_show_state("recording", 0.0, 100.0))
        self.assertTrue(renderer.should_show_state("done", 102.0, 100.0))
        self.assertFalse(renderer.should_show_state("done", 99.0, 100.0))
        self.assertFalse(renderer.should_show_state("idle", 102.0, 100.0))

    def test_stale_state_hides_dead_backend_pill(self):
        now = 100.0
        self.assertEqual(renderer.stale_state("recording", now, now - 7.9), "recording")
        self.assertEqual(renderer.stale_state("recording", now, now - 8.1), "idle")
        self.assertEqual(renderer.stale_state("transcribing", now, now - 44.0), "transcribing")
        self.assertEqual(renderer.stale_state("transcribing", now, now - 46.0), "idle")
        self.assertEqual(renderer.stale_state("partial", now, now - 99.0), "partial")
        self.assertEqual(renderer.stale_state("done", now, now - 99.0), "done")

    def test_message_duration_defaults_and_pill_is_top_centred(self):
        self.assertEqual(renderer.message_duration({"state": "done"}), 1.8)
        self.assertEqual(renderer.message_duration({"state": "error", "seconds": 4}), 4.0)
        self.assertEqual(renderer.message_duration({"state": "recording"}), 0.0)
        x, y, width, height = renderer.pill_geometry(1280, 800, 150.0, 16.0)
        self.assertEqual(y, renderer.MARGIN)
        self.assertAlmostEqual(x + width / 2, 640, delta=1)
        self.assertGreater(width, 150.0)
        self.assertGreater(height, 16.0)


class LocalDictationTests(unittest.TestCase):
    def make_home(self, directory: str, *, model_name: str = "ggml-base-q5_1.bin") -> Path:
        home = Path(directory)
        models = home / ".local/share/pk-dictee/models"
        models.mkdir(parents=True)
        if model_name:
            (models / model_name).write_bytes(b"model")
        binary_dir = home / ".local/share/pk-dictee/whisper/whisper-bin-ubuntu-x64"
        binary_dir.mkdir(parents=True)
        binary = binary_dir / "whisper-cli"
        binary.write_text("#!/bin/sh\n", encoding="utf-8")
        binary.chmod(0o755)
        return home

    def test_find_assets_prefers_base_model(self):
        with tempfile.TemporaryDirectory() as directory:
            home = self.make_home(directory, model_name="")
            models = home / ".local/share/pk-dictee/models"
            (models / "ggml-tiny-q5_1.bin").write_bytes(b"tiny")
            (models / "ggml-base-q5_1.bin").write_bytes(b"base")
            self.assertEqual(find_model(home).name, "ggml-base-q5_1.bin")
            self.assertTrue(find_whisper_binary(home).name == "whisper-cli")

    def test_missing_assets_reports_error(self):
        with tempfile.TemporaryDirectory() as directory:
            dictation = LocalDictation(home=Path(directory))
            self.assertFalse(dictation.available)
            self.assertIn("whisper-cli", dictation.error)
            with self.assertRaises(LocalDictationError):
                dictation.start()

    def test_transcribe_uses_whisper_cli_and_cleans_text_file(self):
        with tempfile.TemporaryDirectory() as directory:
            home = self.make_home(directory)
            dictation = LocalDictation(home=home)
            wav = Path(directory) / "audio.wav"
            write_wav(wav)

            def fake_run(command, **kwargs):
                prefix = Path(command[command.index("-of") + 1])
                Path(f"{prefix}.txt").write_text("  Bonjour le monde.\n", encoding="utf-8")
                return SimpleNamespace(returncode=0, stdout="", stderr="")

            with mock.patch("local_dictation.subprocess.run", side_effect=fake_run) as run:
                self.assertEqual(dictation.transcribe(wav), "Bonjour le monde.")
            command = run.call_args[0][0]
            self.assertIn("-l", command)
            self.assertEqual(command[command.index("-l") + 1], "fr")
            self.assertEqual(command[command.index("-np")], "-np")
            self.assertFalse(wav.with_suffix(".txt").exists())

    def test_stop_and_transcribe_signals_recorder_and_cleans_wav(self):
        with tempfile.TemporaryDirectory() as directory:
            home = self.make_home(directory)
            dictation = LocalDictation(home=home)
            wav = Path(directory) / "audio.wav"
            write_wav(wav, 1.0)
            process = mock.Mock()
            process.poll.return_value = None
            dictation.proc = process
            dictation.wav_path = wav
            with mock.patch.object(dictation, "transcribe", return_value="Salut") as transcribe:
                self.assertEqual(dictation.stop_and_transcribe(), "Salut")
            process.send_signal.assert_called_once_with(signal.SIGINT)
            transcribe.assert_called_once_with(wav)
            self.assertFalse(wav.exists())
            self.assertIsNone(dictation.proc)

    def test_typing_pastes_french_text_through_clipboard_on_game_display(self):
        with tempfile.TemporaryDirectory() as directory:
            home = self.make_home(directory)
            xclip = Path(directory) / "xclip"
            xclip.write_text("")
            dictation = LocalDictation(home=home, xclip=xclip)
            calls = []

            def fake_run(command, **kwargs):
                calls.append((command, kwargs))
                if "getactivewindow" in command:
                    return SimpleNamespace(returncode=0, stdout="art of rally\n", stderr="")
                return SimpleNamespace(returncode=0, stdout="", stderr="")

            with mock.patch("local_dictation.subprocess.run", side_effect=fake_run), \
                 mock.patch("local_dictation.time.sleep"):
                dictation.type_text("Bonjour, c'est prêt.")

            set_commands = [
                (command, kwargs) for command, kwargs in calls
                if any(part.endswith("/xclip") for part in command) and "-in" in command
            ]
            self.assertTrue(set_commands)
            self.assertEqual(set_commands[0][1]["input"], "Bonjour, c'est prêt.")
            self.assertIn("DISPLAY=:1", set_commands[0][0])
            paste_commands = [
                command for command, _ in calls
                if any(part == "xdotool" or part.endswith("/xdotool") for part in command)
            ]
            self.assertTrue(any("ctrl+v" in command for command in paste_commands))
            self.assertTrue(any("DISPLAY=:1" in command for command in paste_commands))
            self.assertFalse(any("type" in command for command in paste_commands))

    def test_parse_duration_reads_wav(self):
        with tempfile.TemporaryDirectory() as directory:
            wav = Path(directory) / "one.wav"
            write_wav(wav, 1.0)
            self.assertAlmostEqual(parse_duration(wav), 1.0, places=2)

    def test_clean_transcript_filters_non_speech_markers(self):
        self.assertEqual(clean_transcript("[Musique]"), "")
        self.assertEqual(clean_transcript("(silence)"), "")
        self.assertEqual(clean_transcript("-"), "")
        self.assertEqual(clean_transcript("..."), "")
        self.assertEqual(clean_transcript("Sous-titres réalisés par la communauté d'Amara.org"), "")
        self.assertEqual(clean_transcript("  Bonjour   tout le monde. "), "Bonjour tout le monde.")


if __name__ == "__main__":
    unittest.main()
