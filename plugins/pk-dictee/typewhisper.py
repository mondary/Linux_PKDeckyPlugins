"""Minimal client for TypeWhisper for Linux's local HTTP API."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse


class TypeWhisperError(RuntimeError):
    pass


def discovery_paths(
    home: Optional[Path] = None,
    xdg_data: Optional[Path] = None,
) -> list[Path]:
    home_dir = home or Path(os.path.expanduser("~"))
    data_dir = xdg_data or Path(os.environ.get("XDG_DATA_HOME", home_dir / ".local" / "share"))
    return [
        data_dir / "typewhisper" / "api-discovery.json",
        home_dir / ".var" / "app" / "com.typewhisper.TypeWhisper" / "data" / "typewhisper" / "api-discovery.json",
    ]


def token_paths(
    home: Optional[Path] = None,
    xdg_state: Optional[Path] = None,
    app_data: Optional[Path] = None,
) -> list[Path]:
    home_dir = home or Path(os.path.expanduser("~"))
    state_dir = xdg_state or Path(os.environ.get("XDG_STATE_HOME", home_dir / ".local" / "state"))
    paths = [state_dir / "typewhisper" / "api-token"]
    if app_data is not None:
        paths.append(app_data / "typewhisper" / "api-token")
    return paths


class TypeWhisperClient:
    def __init__(self, base_url: str, token: Optional[str] = None) -> None:
        parsed = urlparse(base_url)
        if parsed.scheme != "http" or parsed.hostname not in ("127.0.0.1", "localhost", "::1"):
            raise TypeWhisperError("L’API TypeWhisper doit être locale (127.0.0.1)")
        port = parsed.port or 8978
        self.base_url = f"http://127.0.0.1:{port}"
        self.token = token

    @classmethod
    def from_discovery_file(cls, path: Path) -> "TypeWhisperClient":
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise TypeWhisperError(f"Fichier de découverte illisible : {path} ({exc})") from exc
        if not isinstance(raw, dict):
            raise TypeWhisperError("Fichier de découverte TypeWhisper invalide")
        port = raw.get("port")
        host = raw.get("host") or "127.0.0.1"
        if host not in ("127.0.0.1", "localhost", "::1"):
            raise TypeWhisperError("Hôte TypeWhisper non local refusé")
        base_url = raw.get("base_url") or (f"http://127.0.0.1:{port}" if isinstance(port, int) else "")
        if not base_url:
            raise TypeWhisperError("Port TypeWhisper introuvable")
        token = raw.get("token") if isinstance(raw.get("token"), str) else None
        if not token:
            for candidate in token_paths(app_data=path.parent):
                try:
                    token = candidate.read_text(encoding="utf-8").strip() or None
                except OSError:
                    continue
                if token:
                    break
        return cls(str(base_url), token)

    @classmethod
    def discover(cls) -> "TypeWhisperClient":
        for path in discovery_paths():
            if path.exists():
                return cls.from_discovery_file(path)
        raise TypeWhisperError("TypeWhisper non détecté : activez le serveur API dans Avancé")

    def _request(self, method: str, route: str, body: Optional[dict] = None, timeout: float = 2.0) -> dict:
        data = None if body is None else json.dumps(body).encode("utf-8")
        request = urllib.request.Request(self.base_url + route, data=data, method=method)
        request.add_header("Accept", "application/json")
        if data is not None:
            request.add_header("Content-Type", "application/json")
        if self.token:
            request.add_header("Authorization", f"Bearer {self.token}")
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                payload = response.read()
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")[:300]
            raise TypeWhisperError(f"TypeWhisper HTTP {exc.code} : {detail}") from exc
        except (urllib.error.URLError, OSError) as exc:
            reason = getattr(exc, "reason", exc)
            raise TypeWhisperError(f"TypeWhisper inaccessible : {reason}") from exc
        if not payload:
            return {}
        try:
            parsed = json.loads(payload.decode("utf-8"))
        except ValueError as exc:
            raise TypeWhisperError("Réponse TypeWhisper illisible") from exc
        return parsed if isinstance(parsed, dict) else {"value": parsed}

    def status(self) -> dict:
        return self._request("GET", "/v1/status")

    def dictation_status(self) -> dict:
        return self._request("GET", "/v1/dictation/status")

    def start_dictation(self) -> dict:
        return self._request("POST", "/v1/dictation/start", {})

    def stop_dictation(self) -> dict:
        return self._request("POST", "/v1/dictation/stop", {})
