"""Decky backend for PK Dictée: R5 controls TypeWhisper dictation via its local API."""

from __future__ import annotations

import asyncio
import json
import os
import sys

import decky

sys.path.insert(0, decky.DECKY_PLUGIN_DIR)

from hidraw_input import HidrawButtonWatcher
from typewhisper import TypeWhisperClient

DEFAULT_SETTINGS = {
    "enabled": True,
    "mode": "toggle",
}
VALID_MODES = ("toggle", "hold")


def validate_settings(raw) -> dict:
    if not isinstance(raw, dict):
        return dict(DEFAULT_SETTINGS)
    mode = raw.get("mode")
    return {
        "enabled": bool(raw.get("enabled", DEFAULT_SETTINGS["enabled"])),
        "mode": mode if mode in VALID_MODES else DEFAULT_SETTINGS["mode"],
    }


class Plugin:
    def __init__(self):
        self.settings = dict(DEFAULT_SETTINGS)
        self.watcher: HidrawButtonWatcher | None = None
        self.loop: asyncio.AbstractEventLoop | None = None
        self.tasks: set[asyncio.Task] = set()
        self.action_lock: asyncio.Lock | None = None
        self.hold_active = False
        self.last_error = ""
        self.last_action = ""
        self.state_path = os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "settings.json")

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

    def _on_change(self, button: str, pressed: bool):
        loop = self.loop
        if loop is None or loop.is_closed():
            return
        loop.call_soon_threadsafe(self._schedule_button, button, pressed)

    def _schedule_button(self, button: str, pressed: bool):
        task = asyncio.create_task(self._handle_button(button, pressed))
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    async def _handle_button(self, button: str, pressed: bool):
        if self.action_lock is None:
            return
        async with self.action_lock:
            if not self.settings["enabled"]:
                return
            try:
                client = TypeWhisperClient.discover()
                if self.settings["mode"] == "toggle":
                    if not pressed:
                        return
                    current = await asyncio.to_thread(client.dictation_status)
                    recording = bool(current.get("is_recording")) or current.get("state") == "recording"
                    if recording:
                        await asyncio.to_thread(client.stop_dictation)
                        self.last_action = "stop"
                    else:
                        await asyncio.to_thread(client.start_dictation)
                        self.last_action = "start"
                else:
                    if pressed:
                        if self.hold_active:
                            return
                        self.hold_active = True
                        await asyncio.to_thread(client.start_dictation)
                        self.last_action = "start"
                    else:
                        if not self.hold_active:
                            return
                        self.hold_active = False
                        await asyncio.to_thread(client.stop_dictation)
                        self.last_action = "stop"
                self.last_error = ""
            except Exception as exc:
                self.hold_active = False
                self.last_error = str(exc)
                decky.logger.error(f"PK Dictée {button}: {exc}")

    async def get_state(self):
        api_available = False
        api_url = ""
        api_error = ""
        dictation_state = ""
        recording = False
        try:
            client = TypeWhisperClient.discover()
            api_url = client.base_url
            await asyncio.to_thread(client.status)
            api_available = True
            current = await asyncio.to_thread(client.dictation_status)
            dictation_state = str(current.get("state", ""))
            recording = bool(current.get("is_recording")) or dictation_state == "recording"
        except Exception as exc:
            api_error = str(exc)

        hidraw = self.watcher.status() if self.watcher is not None else {
            "connected": False,
            "devices": [],
            "error": "Désactivé",
        }
        return {
            **self.settings,
            "api_available": api_available,
            "api_url": api_url,
            "api_error": api_error,
            "dictation_state": dictation_state,
            "recording": recording,
            "last_action": self.last_action,
            "last_error": self.last_error,
            "hidraw": hidraw,
        }

    async def set_settings(self, patch):
        if isinstance(patch, dict):
            self.settings = validate_settings({**self.settings, **patch})
            self._save_settings()
            if self.settings["enabled"]:
                self._start_watcher()
            else:
                self._stop_watcher()
        return await self.get_state()

    async def toggle_dictation(self):
        if self.action_lock is None:
            return await self.get_state()
        async with self.action_lock:
            try:
                client = TypeWhisperClient.discover()
                current = await asyncio.to_thread(client.dictation_status)
                recording = bool(current.get("is_recording")) or current.get("state") == "recording"
                if recording:
                    await asyncio.to_thread(client.stop_dictation)
                    self.last_action = "stop"
                else:
                    await asyncio.to_thread(client.start_dictation)
                    self.last_action = "start"
                self.last_error = ""
            except Exception as exc:
                self.last_error = str(exc)
                decky.logger.error(f"PK Dictée test: {exc}")
        return await self.get_state()
