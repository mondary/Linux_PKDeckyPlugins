# Add PK Batterie to Plugin Store

PK Batterie shows the real battery percentage in a corner of the screen while playing:

- transparent full-screen X11 overlay window tagged `GAMESCOPE_EXTERNAL_OVERLAY`, composited by gamescope above the game, with an empty input shape (never captures input);
- displayed only while a game has focus, or for 10 seconds via the "Preview" button in the QAM panel;
- settings in the QAM panel: enable, corner (4 positions), opacity, live battery status;
- battery read from `/sys/class/power_supply` (no external dependency); pill color follows level and charging state.

Rendering uses the SteamOS system `python3` and the system `libX11` / `libcairo` through `ctypes` (no bundled binary, no downloaded dependency).

Feature previews (simulated overviews plus real captures):

![Features overview](https://raw.githubusercontent.com/mondary/Linux_PKDeckyPlugins/pk-battery/docs/screenshot-overview.png)

In-game capture:
![Battery pill in the top-left corner](https://raw.githubusercontent.com/mondary/Linux_PKDeckyPlugins/pk-battery/docs/screenshot-battery.png)

Decky settings panel (simulated):
![Battery settings](https://raw.githubusercontent.com/mondary/Linux_PKDeckyPlugins/pk-battery/docs/screenshot-settings.png)

Four corners and colors (simulated):
![Battery positions](https://raw.githubusercontent.com/mondary/Linux_PKDeckyPlugins/pk-battery/docs/screenshot-positions.png)

Display modes (simulated):
![Display modes](https://raw.githubusercontent.com/mondary/Linux_PKDeckyPlugins/pk-battery/docs/screenshot-display-modes.png)

No equivalent plugin was found on the store at submission time (purely local, no network, no external resources).

## Task Checklist

### Developer

- [ ] I am the original author or an authorized maintainer of this plugin.
- [ ] I have abided by the licenses of the libraries I am utilizing, including attaching license notices where appropriate.
- [ ] Generative AI was NOT used to write a majority of the code I am submitting.

### Plugin

- [ ] I have verified that my plugin works properly on the Stable and Beta update channels of SteamOS.
- [ ] I have verified my plugin is unique or provides more/alternative functionality to a plugin already on the store.

### Backend

- **No**: I am using a custom backend other than Python.
- **Yes**: I am using a tool or software from a 3rd party FOSS project that does not have its dependencies statically linked. (SteamOS-provided `libX11` and `libcairo`, loaded with Python `ctypes`; no bundled binary)
- **No**: I am using a custom binary that has all of its dependencies statically linked.

### Community

- [ ] I have tested and left feedback on two other [pull requests][pulls] for new or updating plugins.
- [ ] I have commented links to my testing report in this PR.

## Testing

- [ ] Tested by a third party on SteamOS Stable or Beta update channel.
- [ ] Tested by a third party on SteamOS Preview update channel.

[pulls]: https://github.com/steamdeckHomebrew/decky-plugin-database/pulls?q=is%3Apr+is%3Aopen+sort%3Acreated-desc+-status%3Afailure+-draft%3Atrue+-author%3A%40me
