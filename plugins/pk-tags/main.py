import asyncio

import decky


class Plugin:
    async def _main(self):
        self.loop = asyncio.get_event_loop()
        decky.logger.info("PK Tags loaded")

    async def _unload(self):
        decky.logger.info("PK Tags unloaded")
