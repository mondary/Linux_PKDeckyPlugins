"""Decky backend for PK Dictée: R5 records and transcribes French locally."""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
import sys

import decky

sys.path.insert(0, decky.DECKY_PLUGIN_DIR)

from hidraw_input import HidrawButtonWatcher
from local_dictation import LocalDictation

STRIP_ENV = ("LD_LIBRARY_PATH", "LD_PRELOAD", "PYTHONHOME", "PYTHONPATH")
SYSTEM_PYTHON = "/usr/bin/python3"
DEFAULT_SETTINGS = {
    "enabled": True,
    "mode": "toggle",
    "show_feedback": True,
}
VALID_MODES = ("toggle", "hold")


def gamescope_running() -> bool:
    """True while the Game Mode session (gamescope) is up."""
    try:
        entries = os.listdir("/proc")
    except OSError:
        return False
    for entry in entries:
        if not entry.isdigit():
            continue
        try:
            with open(f"/proc/{entry}/comm", encoding="utf-8") as comm:
                if comm.read().startswith("gamescope"):
                    return True
        except OSError:
            continue
    return False


def validate_settings(raw) -> dict:
    if not isinstance(raw, dict):
        return dict(DEFAULT_SETTINGS)
    mode = raw.get("mode")
    return {
        "enabled": bool(raw.get("enabled", DEFAULT_SETTINGS["enabled"])),
        "mode": mode if mode in VALID_MODES else DEFAULT_SETTINGS["mode"],
        "show_feedback": bool(raw.get("show_feedback", DEFAULT_SETTINGS["show_feedback"])),
    }


class Plugin:
    def __init__(self):
        self.settings = dict(DEFAULT_SETTINGS)
        self.watcher: HidrawButtonWatcher | None = None
        self.loop: asyncio.AbstractEventLoop | None = None
        self.tasks: set[asyncio.Task] = set()
        self.action_lock: asyncio.Lock | None = None
        self.hold_active = False
        self.transcribing = False
        self.last_error = ""
        self.last_action = ""
        self.last_text = ""
        self.state_path = os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "settings.json")
        self.feedback_proc: subprocess.Popen | None = None
        self.feedback_log = None
        self.feedback_path = self._find_feedback_path()
        self.feedback_log_path = os.path.join(decky.DECKY_PLUGIN_LOG_DIR, "renderer.log")
        home = os.environ.get("DECKY_USER_HOME") or "/home/deck"
        user = os.environ.get("DECKY_USER") or "deck"
        self.dictation = LocalDictation(home=home, user=user)

    def _find_feedback_path(self) -> str:
        bundled = os.path.join(decky.DECKY_PLUGIN_DIR, "renderer.py")
        if os.path.isfile(bundled):
            return bundled
        home = os.environ.get("DECKY_USER_HOME") or "/home/deck"
        return os.path.join(home, ".local/share/pk-dictee/renderer.py")

    async def _main(self):
        os.makedirs(decky.DECKY_PLUGIN_SETTINGS_DIR, exist_ok=True)
        self.loop = asyncio.get_running_loop()
        self.action_lock = asyncio.Lock()
        self._load_settings()
        if self.settings["enabled"]:
            self._start_watcher()
        decky.logger.info("PK Dictée loaded")

    async def _unload(self):
        self._stop_watcher()
        self.dictation.abort()
        self._stop_feedback()
        self.loop = None
        for task in list(self.tasks):
            task.cancel()
        self.tasks.clear()
        decky.logger.info("PK Dictée unloaded")

    async def _uninstall(self):
        await self._unload()

    def _load_settings(self):
        try:
            with open(self.state_path, encoding="utf-8") as handle:
                raw = json.load(handle)
        except FileNotFoundError:
            return
        except (OSError, ValueError) as exc:
            decky.logger.error(f"PK Dictée: settings illisibles: {exc}")
            return
        self.settings = validate_settings(raw)

    def _save_settings(self):
        tmp = self.state_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as handle:
            json.dump(self.settings, handle, indent=2)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, self.state_path)

    def _start_watcher(self):
        if self.watcher is not None:
            return
        self.watcher = HidrawButtonWatcher(self._on_change, ("R5",))
        self.watcher.start()

    def _stop_watcher(self):
        watcher = self.watcher
        self.watcher = None
        self.hold_active = False
        if watcher is not None:
            watcher.stop()

    def _ensure_feedback(self) -> bool:
        if self.feedback_proc and self.feedback_proc.poll() is None:
            return True
        if not gamescope_running():
            return False
        os.makedirs(decky.DECKY_PLUGIN_LOG_DIR, exist_ok=True)
        if self.feedback_log is None or self.feedback_log.closed:
            self.feedback_log = open(self.feedback_log_path, "a", encoding="utf-8")
        env = {key: value for key, value in os.environ.items() if key not in STRIP_ENV}
        env.setdefault("DISPLAY", ":0")
        env.setdefault("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}")
        try:
            self.feedback_proc = subprocess.Popen(
                [SYSTEM_PYTHON, self.feedback_path],
                stdin=subprocess.PIPE,
                stdout=self.feedback_log,
                stderr=subprocess.STDOUT,
                env=env,
                cwd=os.path.dirname(self.feedback_path),
            )
            return True
        except OSError as exc:
            self.feedback_proc = None
            decky.logger.error(f"PK Dictée feedback: {exc}")
            return False

    def _stop_feedback(self):
        proc = self.feedback_proc
        self.feedback_proc = None
        if proc is None:
            return
        try:
            if proc.stdin:
                proc.stdin.close()
            proc.wait(timeout=2)
        except Exception:
            proc.kill()
            proc.wait(timeout=2)

    def _push_feedback(self, payload: dict):
        proc = self.feedback_proc
        if not proc or proc.poll() is not None or not proc.stdin:
            return
        try:
            proc.stdin.write((json.dumps(payload) + "\n").encode("utf-8"))
            proc.stdin.flush()
        except (BrokenPipeError, OSError):
            pass

    def _set_feedback(self, state: str, text: str = "", seconds: float | None = None):
        if not self.settings.get("show_feedback", True):
            state = "idle"
        if state == "idle":
            self._push_feedback({"state": "idle"})
            return
        if not self._ensure_feedback():
            return
        payload = {"state": state}
        if text:
            payload["text"] = text
        if seconds is not None:
            payload["seconds"] = seconds
        self._push_feedback(payload)

    def _on_change(self, button: str, pressed: bool):
        loop = self.loop
        if loop is None or loop.is_closed():
            return
        loop.call_soon_threadsafe(self._schedule_button, button, pressed)

    def _schedule_button(self, button: str, pressed: bool):
        task = asyncio.create_task(self._handle_button(button, pressed))
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    async def _start_dictation(self) -> None:
        await asyncio.to_thread(self.dictation.start)
        self.last_action = "start"
        self.last_error = ""
        self._set_feedback("recording")

    async def _finish_dictation(self) -> None:
        self.transcribing = True
        self.last_action = "stop"
        self._set_feedback("transcribing")
        try:
            text = await asyncio.to_thread(self.dictation.stop_and_transcribe)
            if not text:
                self.last_error = "Aucune parole détectée"
                self._set_feedback("error", self.last_error)
                return
            self.last_text = text
            self.last_error = ""
            try:
                await asyncio.to_thread(self.dictation.type_text, text)
                self._set_feedback("done", "Texte inséré")
            except Exception as exc:
                decky.logger.error(f"PK Dictée: saisie clavier: {exc}")
                self.last_error = "Saisie impossible"
                self._set_feedback("error", self.last_error)
        except Exception as exc:
            self.last_error = str(exc)
            self._set_feedback("error", self.last_error)
            decky.logger.error(f"PK Dictée transcription: {exc}")
        finally:
            self.transcribing = False

    async def _handle_button(self, button: str, pressed: bool):
        if self.action_lock is None:
            return
        decky.logger.info(f"PK Dictée: {button} {'appuyé' if pressed else 'relâché'}")
        async with self.action_lock:
            if not self.settings["enabled"]:
                return
            if self.transcribing:
                return
            try:
                if self.settings["mode"] == "toggle":
                    if not pressed:
                        return
                    if self.dictation.recording:
                        await self._finish_dictation()
                    else:
                        await self._start_dictation()
                else:
                    if pressed:
                        if self.hold_active or self.dictation.recording:
                            return
                        self.hold_active = True
                        await self._start_dictation()
                    else:
                        if not self.hold_active:
                            return
                        self.hold_active = False
                        await self._finish_dictation()
            except Exception as exc:
                self.hold_active = False
                self.last_error = str(exc)
                self._set_feedback("error", str(exc))
                decky.logger.error(f"PK Dictée {button}: {exc}")

    async def get_state(self):
        hidraw = self.watcher.status() if self.watcher is not None else {
            "connected": False,
            "devices": [],
            "error": "Désactivé",
        }
        status = self.dictation.status()
        return {
            **self.settings,
            "available": status["available"],
            "model": status["model"],
            "binary": status["binary"],
            "engine_error": status["error"],
            "recording": self.dictation.recording,
            "transcribing": self.transcribing,
            "last_action": self.last_action,
            "last_text": self.last_text,
            "last_error": self.last_error,
            "hidraw": hidraw,
            "feedback_alive": bool(self.feedback_proc and self.feedback_proc.poll() is None),
        }

    async def set_settings(self, patch):
        if isinstance(patch, dict):
            self.settings = validate_settings({**self.settings, **patch})
            self._save_settings()
            if self.settings["enabled"]:
                self._start_watcher()
            else:
                self._stop_watcher()
            if not self.settings["show_feedback"]:
                self._set_feedback("idle")
        return await self.get_state()

    async def toggle_dictation(self):
        if self.action_lock is None:
            return await self.get_state()
        async with self.action_lock:
            if self.transcribing:
                return await self.get_state()
            try:
                if self.dictation.recording:
                    await self._finish_dictation()
                else:
                    await self._start_dictation()
            except Exception as exc:
                self.last_error = str(exc)
                self._set_feedback("error", str(exc))
                decky.logger.error(f"PK Dictée test: {exc}")
        return await self.get_state()
