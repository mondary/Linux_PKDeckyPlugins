# Linux_PKDeckyPlugins

Plugins [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) pour Steam Deck, tous préfixés `PK` pour apparaître côte à côte dans le menu Decky.

## Plugins

| Plugin | Dossier | Description |
|---|---|---|
| **PK Tags** | `plugins/pk-tags` | Affiche tes collections Steam comme badges dans l'en-tête de la fiche jeu et sur les jaquettes de l'accueil et de la bibliothèque. Position (4 coins), forme (pilule, arrondi, rectangle, étiquette) et jaquettes configurables dans le panneau Decky. |
| **PK Batterie** | `plugins/pk-battery` | Affiche le pourcentage réel de batterie dans un coin de l'écran pendant les jeux (overlay X11 composité par gamescope). Position, opacité et aperçu configurables ; couleur selon le niveau et l'état de charge. |

## Structure du dépôt

```text
plugins/
├── pk-tags/      # manifeste, backend Python, frontend React/TS, rollup, tsconfig
└── pk-battery/   # idem + renderer/renderer.py et tests/
package.json      # workspaces npm (build / typecheck / tests)
tsconfig.shared.json
```

## Développement

```bash
npm install
npm run check   # typecheck des deux plugins + 24 tests Python du renderer
npm run build   # produit plugins/*/dist/index.js
```

Un plugin installé sur un Deck vit dans `~/homebrew/plugins/<dossier>/` (manifeste `plugin.json`, `package.json`, `main.py`, `dist/`).
