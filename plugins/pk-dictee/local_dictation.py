"""Local French dictation: record with pw-record, transcribe with whisper.cpp."""

from __future__ import annotations

import os
import pwd
import re
import signal
import subprocess
import tempfile
import time
import wave
from pathlib import Path
from typing import Optional

MODEL_CANDIDATES = ("ggml-base-q5_1.bin", "ggml-tiny-q5_1.bin")
WHISPER_RELATIVE = Path("whisper/whisper-bin-ubuntu-x64/whisper-cli")
WHISPER_FALLBACKS = (
    WHISPER_RELATIVE,
    Path("bin/whisper-cli"),
)


class LocalDictationError(RuntimeError):
    pass


def clean_transcript(text: str) -> str:
    cleaned = " ".join(text.split())
    if not cleaned:
        return ""
    if not re.search(r"[^\W_]", cleaned, re.UNICODE):
        return ""
    if re.fullmatch(r"[\[\(].*[\]\)]", cleaned):
        return ""
    lowered = cleaned.lower()
    if "amara.org" in lowered or "sous-titres réalisés par" in lowered or "sous-titres realises par" in lowered:
        return ""
    return cleaned


def find_whisper_binary(home: Path) -> Optional[Path]:
    for relative in WHISPER_FALLBACKS:
        candidate = home / ".local/share/pk-dictee" / relative
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return candidate
    return None


def find_model(home: Path) -> Optional[Path]:
    models_dir = home / ".local/share/pk-dictee/models"
    for name in MODEL_CANDIDATES:
        candidate = models_dir / name
        if candidate.is_file():
            return candidate
    return None


def parse_duration(wav_path: Path) -> float:
    try:
        with wave.open(str(wav_path), "rb") as handle:
            rate = handle.getframerate()
            if rate <= 0:
                return 0.0
            return handle.getnframes() / rate
    except (OSError, wave.Error, EOFError) as exc:
        raise LocalDictationError(f"Enregistrement invalide : {exc}") from exc


class LocalDictation:
    def __init__(
        self,
        home: Path,
        user: str = "deck",
        binary: Optional[Path] | None = None,
        model: Optional[Path] | None = None,
        pw_record: str = "/usr/bin/pw-record",
        xdotool: str = "/usr/bin/xdotool",
        xclip: Optional[Path] | None = None,
    ) -> None:
        self.home = Path(home)
        self.user = user or "deck"
        try:
            entry = pwd.getpwnam(self.user)
            self.uid = entry.pw_uid
            self.gid = entry.pw_gid
        except KeyError:
            self.uid = os.geteuid()
            self.gid = os.getegid()
        self.binary = binary if binary is not None else find_whisper_binary(self.home)
        self.model = model if model is not None else find_model(self.home)
        self.pw_record = pw_record
        self.xdotool = xdotool
        self.xclip = xclip if xclip is not None else self._find_xclip()
        self.proc: Optional[subprocess.Popen] = None
        self.wav_path: Optional[Path] = None

    def _find_xclip(self) -> Optional[Path]:
        candidates = (
            Path(__file__).resolve().parent / "bin" / "xclip",
            self.home / ".local/share/pk-dictee/bin/xclip",
        )
        for candidate in candidates:
            if candidate.is_file() and os.access(candidate, os.X_OK):
                return candidate
        return None

    @property
    def available(self) -> bool:
        return bool(self.binary and self.binary.is_file() and self.model and self.model.is_file())

    @property
    def error(self) -> str:
        if not self.binary or not self.binary.is_file():
            return "whisper-cli introuvable dans ~/.local/share/pk-dictee/whisper/"
        if not self.model or not self.model.is_file():
            return "Modèle Whisper français introuvable dans ~/.local/share/pk-dictee/models/"
        return ""

    @property
    def model_name(self) -> str:
        return self.model.name if self.model else ""

    @property
    def recording(self) -> bool:
        return self.proc is not None and self.proc.poll() is None

    def status(self) -> dict:
        return {
            "available": self.available,
            "model": self.model_name,
            "binary": str(self.binary) if self.binary else "",
            "error": self.error,
        }

    def _child_command(self, args: list[str], display: Optional[str] = None) -> list[str]:
        env = {
            "HOME": str(self.home),
            "USER": self.user,
            "LOGNAME": self.user,
            "XDG_RUNTIME_DIR": f"/run/user/{self.uid}",
            "DBUS_SESSION_BUS_ADDRESS": f"unix:path=/run/user/{self.uid}/bus",
            "PULSE_SERVER": f"unix:/run/user/{self.uid}/pulse/native",
            "LC_ALL": "C.UTF-8",
            "LANG": "C.UTF-8",
            "PATH": "/usr/bin:/bin",
        }
        if display:
            env["DISPLAY"] = display
        env_args = [f"{key}={value}" for key, value in env.items()]
        if os.geteuid() == 0 and self.uid != 0:
            return ["/usr/bin/runuser", "-u", self.user, "--", "/usr/bin/env", *env_args, *args]
        return ["/usr/bin/env", *env_args, *args]

    def start(self) -> None:
        if self.recording:
            return
        if not self.available:
            raise LocalDictationError(self.error or "Moteur local indisponible")
        self._cleanup()
        fd, path = tempfile.mkstemp(prefix="pk-dictee-", suffix=".wav", dir="/tmp")
        os.close(fd)
        os.unlink(path)
        self.wav_path = Path(path)
        command = self._child_command(
            [self.pw_record, "--rate=16000", "--channels=1", "--format=s16", str(self.wav_path)]
        )
        self.proc = subprocess.Popen(
            command,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        time.sleep(0.25)
        if self.proc.poll() is not None:
            stderr = self.proc.stderr.read().decode("utf-8", "replace").strip() if self.proc.stderr else ""
            self.proc = None
            self._cleanup()
            raise LocalDictationError(f"Micro indisponible : {stderr or 'pw-record a échoué'}")

    def _stop_recorder(self) -> None:
        proc = self.proc
        self.proc = None
        if proc is None:
            return
        if proc.poll() is None:
            proc.send_signal(signal.SIGINT)
            try:
                proc.wait(timeout=2.5)
            except subprocess.TimeoutExpired:
                proc.terminate()
                try:
                    proc.wait(timeout=1.5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=1.5)

    def abort(self) -> None:
        proc = self.proc
        self.proc = None
        if proc is not None and proc.poll() is None:
            proc.send_signal(signal.SIGINT)
            try:
                proc.wait(timeout=0.3)
            except subprocess.TimeoutExpired:
                proc.kill()
        self._cleanup()

    def stop_and_transcribe(self) -> str:
        if self.proc is None or self.wav_path is None:
            raise LocalDictationError("Aucun enregistrement en cours")
        self._stop_recorder()
        wav_path = self.wav_path
        try:
            if not wav_path.is_file() or wav_path.stat().st_size < 1000:
                raise LocalDictationError("Enregistrement vide")
            if parse_duration(wav_path) < 0.35:
                raise LocalDictationError("Enregistrement trop court")
            return self.transcribe(wav_path)
        finally:
            self._cleanup()

    def transcribe(self, wav_path: Path) -> str:
        if not self.available:
            raise LocalDictationError(self.error or "Moteur local indisponible")
        prefix = wav_path.with_suffix("")
        text_path = Path(f"{prefix}.txt")
        command = self._child_command(
            [
                str(self.binary),
                "-m",
                str(self.model),
                "-f",
                str(wav_path),
                "-l",
                "fr",
                "-nt",
                "-np",
                "-otxt",
                "-of",
                str(prefix),
                "-t",
                str(min(4, os.cpu_count() or 4)),
            ]
        )
        try:
            result = subprocess.run(command, capture_output=True, text=True, timeout=60)
        except subprocess.TimeoutExpired as exc:
            raise LocalDictationError("Transcription trop longue (délai dépassé)") from exc
        except OSError as exc:
            raise LocalDictationError(f"whisper-cli : {exc}") from exc
        if not text_path.is_file():
            detail = (result.stderr or result.stdout or "").strip().splitlines()
            raise LocalDictationError(detail[-1] if detail else "Transcription impossible")
        try:
            text = text_path.read_text(encoding="utf-8")
        finally:
            text_path.unlink(missing_ok=True)
        return clean_transcript(text)

    def _is_steam_window(self, name: str) -> bool:
        lowered = name.lower()
        return "steam" in lowered or lowered in ("", "sans titre")

    def typing_display(self) -> str:
        for display in (":1", ":0"):
            try:
                result = subprocess.run(
                    self._child_command(
                        [self.xdotool, "getactivewindow", "getwindowname"],
                        display=display,
                    ),
                    capture_output=True,
                    text=True,
                    timeout=2,
                )
            except (OSError, subprocess.TimeoutExpired):
                continue
            if result.returncode != 0:
                continue
            name = result.stdout.strip()
            if display == ":1" and not self._is_steam_window(name):
                return display
            if display == ":0":
                return display
        return ":0"

    def _xclip_command(self, display: str, args: list[str]) -> list[str]:
        if self.xclip is None or not self.xclip.is_file():
            raise LocalDictationError("xclip introuvable pour la saisie du texte")
        return self._child_command([str(self.xclip), "-selection", "clipboard", *args], display=display)

    def _set_clipboard(self, display: str, text: str) -> None:
        try:
            result = subprocess.run(
                self._xclip_command(display, ["-in"]),
                input=text,
                capture_output=True,
                text=True,
                timeout=5,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise LocalDictationError(f"xclip : {exc}") from exc
        if result.returncode != 0:
            detail = (result.stderr or "").strip()
            raise LocalDictationError(f"xclip : {detail or 'échec du presse-papiers'}")

    def _read_clipboard(self, display: str) -> Optional[str]:
        if self.xclip is None or not self.xclip.is_file():
            return None
        try:
            result = subprocess.run(
                self._xclip_command(display, ["-out"]),
                capture_output=True,
                text=True,
                errors="replace",
                timeout=2,
            )
        except (OSError, subprocess.TimeoutExpired):
            return None
        return result.stdout if result.returncode == 0 else None

    def type_text(self, text: str) -> None:
        text = text.strip()
        if not text:
            return
        display = self.typing_display()
        # xdotool type fails on accented UTF-8 characters under Xwayland and
        # leaves stray keystrokes behind. Put the text on the X11 clipboard in
        # UTF-8 and paste it with Ctrl+V instead.
        previous = self._read_clipboard(display)
        self._set_clipboard(display, text)
        try:
            try:
                result = subprocess.run(
                    self._child_command([self.xdotool, "key", "--clearmodifiers", "ctrl+v"], display=display),
                    capture_output=True,
                    text=True,
                    timeout=5,
                )
            except (OSError, subprocess.TimeoutExpired) as exc:
                raise LocalDictationError(f"xdotool : {exc}") from exc
            if result.returncode != 0:
                detail = (result.stderr or "").strip()
                raise LocalDictationError(f"xdotool : {detail or 'échec du collage'}")
            time.sleep(0.45)
        finally:
            if previous is not None:
                try:
                    self._set_clipboard(display, previous)
                except LocalDictationError:
                    pass

    def _cleanup(self) -> None:
        wav_path = self.wav_path
        self.wav_path = None
        if wav_path is not None:
            wav_path.unlink(missing_ok=True)
            Path(f"{wav_path.with_suffix('')}.txt").unlink(missing_ok=True)
