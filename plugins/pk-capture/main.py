"""Decky backend shell for PK Capture (Steam Input edits happen in the frontend)."""

import decky


class Plugin:
    async def _main(self):
        decky.logger.info("PK Capture loaded")

    async def _unload(self):
        decky.logger.info("PK Capture unloaded")
