"""Read the Steam Deck built-in controller back buttons from hidraw."""

from __future__ import annotations

import glob
import os
import select
import threading
from typing import Callable, Optional

VALVE_VID = 0x28DE
DECK_PID = 0x1205
DECK_STATE = 9
REPORT_SIZE = 64

BUTTONS = {
    "L4": (1, 0x00000200),
    "R4": (1, 0x00000400),
    "L5": (0, 0x00008000),
    "R5": (0, 0x00010000),
}


def parse_report(report: bytes) -> Optional[frozenset[str]]:
    """Return pressed back buttons in one 64-byte Deck state report."""
    if len(report) < 16 or report[2] != DECK_STATE:
        return None
    low = int.from_bytes(report[8:12], "little")
    high = int.from_bytes(report[12:16], "little")
    words = (low, high)
    return frozenset(name for name, (word, mask) in BUTTONS.items() if words[word] & mask)


def find_hidraw_nodes(sys_root: str = "/sys/class/hidraw") -> list[str]:
    """Return /dev/hidraw nodes belonging to the Steam Deck built-in controller."""
    wanted = f"HID_ID=0003:{VALVE_VID:08X}:{DECK_PID:08X}"
    nodes: list[str] = []
    for uevent in sorted(glob.glob(os.path.join(sys_root, "hidraw*", "device", "uevent"))):
        try:
            with open(uevent, encoding="ascii", errors="replace") as handle:
                if wanted in handle.read().upper():
                    nodes.append("/dev/" + uevent.split(os.sep)[-3])
        except OSError:
            continue
    return nodes


class HidrawButtonWatcher:
    """Watches selected back buttons and reports press/release edges."""

    def __init__(
        self,
        on_change: Callable[[str, bool], None],
        buttons: tuple[str, ...] = ("R5",),
        sys_root: str = "/sys/class/hidraw",
    ) -> None:
        unknown = [button for button in buttons if button not in BUTTONS]
        if unknown:
            raise ValueError(f"Bouton inconnu : {unknown[0]}")
        self.on_change = on_change
        self.buttons = buttons
        self.sys_root = sys_root
        self.devices: list[str] = []
        self.connected = False
        self.error = ""
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None

    def start(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="pk-dictee-hidraw", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        thread = self._thread
        self._thread = None
        if thread is not None and thread.is_alive():
            thread.join(timeout=2)

    def status(self) -> dict:
        return {
            "connected": self.connected,
            "devices": list(self.devices),
            "error": self.error,
        }

    def _run(self) -> None:
        while not self._stop.is_set():
            self._read_until_error()
            self._stop.wait(2.0)

    def _read_until_error(self) -> None:
        nodes = find_hidraw_nodes(self.sys_root)
        fds: list[int] = []
        for node in nodes:
            try:
                fds.append(os.open(node, os.O_RDONLY | os.O_NONBLOCK))
            except OSError as exc:
                self.error = str(exc)
        if not fds:
            self.devices = []
            self.connected = False
            if not self.error:
                self.error = "Aucun contrôleur Steam Deck accessible en hidraw"
            return
        self.devices = nodes
        self.connected = True
        self.error = ""
        held: set[str] = set()
        try:
            while not self._stop.is_set():
                ready, _, _ = select.select(fds, [], [], 0.5)
                for fd in ready:
                    try:
                        report = os.read(fd, REPORT_SIZE)
                    except BlockingIOError:
                        continue
                    except OSError as exc:
                        self.error = str(exc)
                        self.connected = False
                        return
                    pressed = parse_report(report)
                    if pressed is None:
                        continue
                    for button in self.buttons:
                        now = button in pressed
                        was = button in held
                        if now and not was:
                            held.add(button)
                            self._emit(button, True)
                        elif was and not now:
                            held.discard(button)
                            self._emit(button, False)
        finally:
            for fd in fds:
                try:
                    os.close(fd)
                except OSError:
                    pass

    def _emit(self, button: str, pressed: bool) -> None:
        try:
            self.on_change(button, pressed)
        except Exception:
            pass
