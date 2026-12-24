"""Decky backend for PK Galerie: fetch Steam store screenshots for a game page."""
import asyncio
import json
import os
import ssl
import time
import urllib.parse
import urllib.request

import decky

STORE_API = "https://store.steampowered.com/api/appdetails"
CACHE_TTL = 6 * 3600
CA_BUNDLES = ("/etc/ssl/cert.pem", "/etc/ca-certificates/extracted/tls-ca-bundle.pem")


def ssl_context():
    for bundle in CA_BUNDLES:
        if os.path.exists(bundle):
            return ssl.create_default_context(cafile=bundle)
    return ssl.create_default_context()


def fetch_screenshots(app_id: int) -> list[dict[str, str]]:
    """Read the store gallery for one app. Network only; called off the event loop."""
    query = urllib.parse.urlencode({
        "appids": app_id,
        "cc": "fr",
        "l": "french",
        "filters": "screenshots",
    })
    request = urllib.request.Request(
        f"{STORE_API}?{query}",
        headers={"User-Agent": "PK Galerie/0.1 (Steam Deck Decky plugin)"},
    )
    with urllib.request.urlopen(request, timeout=8, context=ssl_context()) as response:
        payload = json.load(response)

    entry = payload.get(str(app_id)) if isinstance(payload, dict) else None
    if not isinstance(entry, dict) or not entry.get("success"):
        raise ValueError("App is not available on the Steam store")
    data = entry.get("data")
    if not isinstance(data, dict):
        return []

    screenshots: list[dict[str, str]] = []
    for shot in data.get("screenshots") or []:
        if not isinstance(shot, dict):
            continue
        thumbnail = shot.get("path_thumbnail")
        full = shot.get("path_full")
        if isinstance(thumbnail, str) and isinstance(full, str):
            screenshots.append({"thumbnail": thumbnail, "full": full})
    return screenshots


class Plugin:
    def __init__(self):
        self.cache: dict[int, tuple[float, dict]] = {}

    async def _main(self):
        decky.logger.info("PK Galerie loaded")

    async def _unload(self):
        decky.logger.info("PK Galerie unloaded")

    async def get_gallery(self, app_id: int) -> dict:
        try:
            app_id = int(app_id)
        except (TypeError, ValueError):
            return {"ok": False, "error": "ID de jeu invalide", "screenshots": []}
        if app_id <= 0:
            return {"ok": False, "error": "ID de jeu invalide", "screenshots": []}

        now = time.monotonic()
        cached = self.cache.get(app_id)
        if cached and now - cached[0] < CACHE_TTL:
            return cached[1]

        try:
            screenshots = await asyncio.to_thread(fetch_screenshots, app_id)
        except Exception as exc:
            decky.logger.error(f"PK Galerie: gallery fetch failed for {app_id}: {exc}")
            return {"ok": False, "error": "Galerie indisponible", "screenshots": []}

        result = {"ok": True, "screenshots": screenshots}
        self.cache[app_id] = (now, result)
        return result
