"""Decky backend for PK Batterie: settings, battery reads, renderer process."""
import asyncio
import json
import os
import subprocess
import sys

import decky

# The store packager only ships plugin-root Python files, so renderer.py
# lives next to main.py rather than in a subdirectory.
sys.path.insert(0, decky.DECKY_PLUGIN_DIR)
import renderer  # noqa: E402  (path must be set up first)

STRIP_ENV = ("LD_LIBRARY_PATH", "LD_PRELOAD", "PYTHONHOME", "PYTHONPATH")
SYSTEM_PYTHON = "/usr/bin/python3"
WATCH_SECONDS = 5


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


class Plugin:
    def __init__(self):
        self.settings = dict(renderer.DEFAULT_SETTINGS)
        self.proc: subprocess.Popen | None = None
        self.log_file = None
        self.error = ""
        self.watch_task = None
        self.state_path = os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "settings.json")
        self.renderer_path = os.path.join(decky.DECKY_PLUGIN_DIR, "renderer.py")
        self.log_path = os.path.join(decky.DECKY_PLUGIN_LOG_DIR, "renderer.log")

    async def _main(self):
        os.makedirs(decky.DECKY_PLUGIN_SETTINGS_DIR, exist_ok=True)
        os.makedirs(decky.DECKY_PLUGIN_LOG_DIR, exist_ok=True)
        with open(self.log_path, "w", encoding="utf-8"):
            pass
        self._load_settings()
        self.watch_task = asyncio.get_event_loop().create_task(self._watch())
        decky.logger.info("PK Batterie loaded")

    async def _unload(self):
        if self.watch_task:
            self.watch_task.cancel()
        self._stop_renderer()
        decky.logger.info("PK Batterie unloaded")

    async def _uninstall(self):
        await self._unload()

    def _load_settings(self):
        try:
            with open(self.state_path, encoding="utf-8") as handle:
                raw = json.load(handle)
        except FileNotFoundError:
            return
        except (OSError, ValueError) as exc:
            decky.logger.error(f"PK Batterie: unreadable settings: {exc}")
            return
        self.settings = renderer.validate_settings(raw)

    def _save_settings(self):
        tmp = self.state_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as handle:
            json.dump(self.settings, handle, indent=2)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, self.state_path)

    async def _watch(self):
        while True:
            await asyncio.sleep(WATCH_SECONDS)
            try:
                if gamescope_running():
                    self._ensure_renderer()
                else:
                    self._stop_renderer()
            except Exception as exc:
                decky.logger.error(f"PK Batterie watch: {exc}")

    def _ensure_renderer(self):
        if self.proc and self.proc.poll() is None:
            self._push(self.settings)
            return
        if self.log_file is None or self.log_file.closed:
            self.log_file = open(self.log_path, "a", encoding="utf-8")
        env = {k: v for k, v in os.environ.items() if k not in STRIP_ENV}
        env.setdefault("DISPLAY", ":0")
        env.setdefault("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}")
        try:
            self.proc = subprocess.Popen(
                [SYSTEM_PYTHON, self.renderer_path],
                stdin=subprocess.PIPE,
                stdout=self.log_file,
                stderr=subprocess.STDOUT,
                env=env,
                cwd=os.path.dirname(self.renderer_path),
            )
            self._push(self.settings)
        except OSError as exc:
            self.proc = None
            self.error = f"Impossible de lancer l'affichage : {exc}"
            decky.logger.error(f"PK Batterie: {self.error}")

    def _stop_renderer(self):
        if not self.proc:
            return
        try:
            if self.proc.stdin:
                self.proc.stdin.close()  # EOF makes the renderer exit
            self.proc.wait(timeout=2)
        except Exception:
            self.proc.kill()
            self.proc.wait(timeout=2)
        self.proc = None

    def _push(self, config):
        if not self.proc or self.proc.poll() is not None or not self.proc.stdin:
            return
        try:
            self.proc.stdin.write((json.dumps(config) + "\n").encode("utf-8"))
            self.proc.stdin.flush()
        except (BrokenPipeError, OSError):
            pass

    async def get_state(self):
        percent, status = renderer.read_battery()
        battery = None if percent is None else {"percent": percent, "status": status}
        return {
            **self.settings,
            "battery": battery,
            "renderer_alive": bool(self.proc and self.proc.poll() is None),
            "error": self.error,
        }

    async def set_settings(self, patch):
        if isinstance(patch, dict):
            self.settings = {**self.settings, **renderer.valid_settings_fields(patch)}
            self._save_settings()
            if gamescope_running():
                self._ensure_renderer()
            self._push(self.settings)
        return await self.get_state()

    async def preview(self):
        if not gamescope_running():
            self.error = "Game Mode (gamescope) non détecté."
            return await self.get_state()
        self.error = ""
        self._ensure_renderer()
        self._push({**self.settings, "preview_seconds": 10})
        return await self.get_state()
