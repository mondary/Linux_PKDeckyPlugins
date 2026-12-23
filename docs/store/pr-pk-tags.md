# Add PK Tags to Plugin Store

PK Tags shows the user's own Steam collections as compact badges directly on the Steam UI:

- badges of the game's collections on the **Home and Library covers** (excluding system collections; each surface can be toggled);
- badges in the **hero header of the game page**, aligned next to Steam's Proton compatibility badge;
- supports dynamic Steam collections (filter-based);
- settings in the QAM panel: header / Home covers / Library covers toggles, include Favorites, badge corner (4 positions) and badge shape (pill, rounded, square, tag).

Feature previews (simulated overviews plus real captures):

![Features overview](https://raw.githubusercontent.com/mondary/Linux_PKDeckyPlugins/pk-tags/docs/screenshot-overview.png)

Home covers (simulated):
![Home covers](https://raw.githubusercontent.com/mondary/Linux_PKDeckyPlugins/pk-tags/docs/screenshot-home.png)

Library covers (real capture):
![Library covers](https://raw.githubusercontent.com/mondary/Linux_PKDeckyPlugins/pk-tags/docs/screenshot-library.png)

Game page header (real capture):
![Game page header](https://raw.githubusercontent.com/mondary/Linux_PKDeckyPlugins/pk-tags/docs/screenshot-game.png)

Decky settings panel (simulated):
![Decky settings](https://raw.githubusercontent.com/mondary/Linux_PKDeckyPlugins/pk-tags/docs/screenshot-settings.png)

Four positions (simulated):
![Badge positions](https://raw.githubusercontent.com/mondary/Linux_PKDeckyPlugins/pk-tags/docs/screenshot-positions.png)

Four shapes (simulated):
![Badge shapes](https://raw.githubusercontent.com/mondary/Linux_PKDeckyPlugins/pk-tags/docs/screenshot-shapes.png)

No equivalent plugin was found on the store at submission time (it is purely local, no network, no external resources).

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
- **No**: I am using a tool or software from a 3rd party FOSS project that does not have its dependencies statically linked.
- **No**: I am using a custom binary that has all of its dependencies statically linked.

### Community

- [ ] I have tested and left feedback on two other [pull requests][pulls] for new or updating plugins.
- [ ] I have commented links to my testing report in this PR.

## Testing

- [ ] Tested by a third party on SteamOS Stable or Beta update channel.

[pulls]: https://github.com/steamdeckHomebrew/decky-plugin-database/pulls?q=is%3Apr+is%3Aopen+sort%3Acreated-desc+-status%3Afailure+-draft%3Atrue+-author%3A%40me
