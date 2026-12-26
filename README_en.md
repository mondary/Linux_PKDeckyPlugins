<p align="center">
  <img src="icon.png" width="160" alt="Linux_PKDeckyPlugins logo"><br>
  version <strong>2026.12.12</strong> · <a href="https://ko-fi.com/pouark">Support on Ko-fi</a>
</p>

# Linux_PKDeckyPlugins

[Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) plugins for Steam Deck, all prefixed with `PK` so they appear next to each other in the Decky menu.

## Plugins

| Plugin | Folder | Description |
|---|---|---|
| **PK Tags** | `plugins/pk-tags` | Shows your Steam collections as badges in the game page header and on Home and Library covers. Position (4 corners), shape (pill, rounded, square, tag) and covers can be configured in the Decky panel. |
| **PK Batterie** | `plugins/pk-battery` | Shows the real battery percentage in a corner of the screen while playing (X11 overlay composited by gamescope). Position, opacity and preview can be configured; color follows battery level and charging state. |
| **PK Galerie** | `plugins/pk-galerie` | Shows the Steam store screenshot gallery directly on the game page, under the Install button and before the tabs. Fullscreen gallery with navigation and configurable visible thumbnail count. |
| **PK Capture** | `plugins/pk-capture` | Binds R4 to Steam's native screenshot action in Steam Input layouts, on game launch and in bulk for installed games. |
| **PK Dictée** | `plugins/pk-dictee` | The R5 back button records and transcribes French locally with whisper.cpp (`ggml-base-q5_1.bin`), in toggle or hold mode, with an on-screen in-game status indicator. |

Screenshots and details are in each plugin's README (`plugins/*/README.md`).

## Repository layout

```text
plugins/
├── pk-tags/      # manifest, Python backend, React/TS frontend, rollup, tsconfig, pnpm-lock.yaml, docs/
├── pk-battery/   # same + renderer.py and tests/
├── pk-galerie/   # Steam store gallery on the game page
├── pk-capture/   # R4 screenshot through Steam Input
└── pk-dictee/    # R5 local whisper.cpp dictation (hidraw + pw-record)
docs/store/       # Decky Plugin Store submission guide and PR drafts
store/            # bilingual FR/EN promotional landing page
scripts/          # mirror plugins to their pk-tags / pk-battery branches
package.json      # npm workspaces (build / typecheck / tests)
```

Each `plugins/<name>` folder is self-contained (tsconfig, `LICENSE`, `pnpm-lock.yaml`, README, screenshots) so it can be published as-is.

## Development

```bash
npm install
npm run check   # typecheck all five plugins + 34 battery tests + 11 dictation tests
npm run build   # builds plugins/*/dist/index.js
```

A plugin installed on a Deck lives in `~/homebrew/plugins/<folder>/` (manifest `plugin.json`, `package.json`, `main.py`, `dist/`).

## Decky Plugin Store

The store references submodules: each plugin is published on its own branch of this repository
(`pk-tags`, `pk-battery`, `pk-galerie`, `pk-capture`, `pk-dictee`, plugin at the branch root), updated by `scripts/publish-plugin-branches.sh`
or by the `.github/workflows/publish-branches.yml` workflow on every push to `main`.
Procedure and PR drafts: [docs/store/README.md](docs/store/README.md).
Bilingual FR/EN promotional landing page: [store/index.html](store/index.html).
