<p align="center">
  <img src="icon.png" width="160" alt="Logo Linux_PKDeckyPlugins"><br>
  version <strong>2026.12.13</strong> · <a href="https://ko-fi.com/pouark">Soutenir sur Ko-fi</a>
</p>

# Linux_PKDeckyPlugins

Plugins [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) pour Steam Deck, tous préfixés `PK` pour apparaître côte à côte dans le menu Decky.

## Plugins

| Plugin | Dossier | Description |
|---|---|---|
| **PK Tags** | `plugins/pk-tags` | Affiche tes collections Steam comme badges dans l'en-tête de la fiche jeu et sur les jaquettes de l'accueil et de la bibliothèque. Position (4 coins), forme (pilule, arrondi, rectangle, étiquette) et jaquettes configurables dans le panneau Decky. |
| **PK Batterie** | `plugins/pk-battery` | Affiche le pourcentage réel de batterie dans un coin de l'écran pendant les jeux (overlay X11 composité par gamescope). Position, opacité et aperçu configurables ; couleur selon le niveau et l'état de charge. |
| **PK Galerie** | `plugins/pk-galerie` | Affiche la galerie de captures du magasin Steam directement sur la fiche du jeu, sous le bouton Installer et avant les onglets. Galerie plein écran avec navigation, nombre de vignettes configurable. |
| **PK Capture** | `plugins/pk-capture` | Attribue R4 = capture d'écran (action Steam native) dans les dispositions Steam Input, au lancement et en lot sur les jeux installés. |
| **PK Dictée** | `plugins/pk-dictee` | Le bouton arrière R5 enregistre puis transcrit localement le français avec whisper.cpp (`ggml-base-q5_1.bin`), en mode basculer ou maintenir, avec indicateur à l’écran en jeu. Le texte est inséré par presse-papiers UTF-8 + Ctrl+V. |

Captures et détails dans le README de chaque plugin (`plugins/*/README.md`).

## Structure du dépôt

```text
plugins/
├── pk-tags/      # manifeste, backend Python, frontend React/TS, rollup, tsconfig, pnpm-lock.yaml, docs/
├── pk-battery/   # idem + renderer.py et tests/
├── pk-galerie/   # galerie du magasin Steam sur la fiche jeu
├── pk-capture/   # R4 = capture d'écran via Steam Input
└── pk-dictee/    # R5 = dictée locale whisper.cpp (hidraw + pw-record)
docs/store/       # guide de soumission au Decky Plugin Store et brouillons de PR
store/            # landing promotionnelle bilingue FR/EN
scripts/          # miroir des plugins vers leurs branches pk-tags / pk-battery
package.json      # workspaces npm (build / typecheck / tests)
```

Chaque dossier `plugins/<nom>` est autonome (tsconfig, `LICENSE`, `pnpm-lock.yaml`, README, captures) pour pouvoir être publié tel quel.

## Développement

```bash
npm install
npm run check   # typecheck des cinq plugins + 34 tests batterie + 11 tests dictée
npm run build   # produit plugins/*/dist/index.js
```

Un plugin installé sur un Deck vit dans `~/homebrew/plugins/<dossier>/` (manifeste `plugin.json`, `package.json`, `main.py`, `dist/`).

## Decky Plugin Store

Le store référence des sous-modules : chaque plugin est publié sur sa propre branche de ce dépôt
(`pk-tags`, `pk-battery`, `pk-galerie`, `pk-capture`, `pk-dictee`, plugin à la racine), mise à jour par `scripts/publish-plugin-branches.sh`
ou par le workflow `.github/workflows/publish-branches.yml` à chaque push sur `main`.
Procédure et brouillons de PR : [docs/store/README.md](docs/store/README.md).
Landing promotionnelle bilingue FR/EN : [store/index.html](store/index.html).
