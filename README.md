<p align="center"><img src="icon.png" width="128" alt="Logo PK Batterie"></p>

# PK Batterie

Plugin [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) pour Steam Deck : affiche le pourcentage réel de batterie dans un coin de l'écran pendant les jeux.

## Captures

Vue d’ensemble (aperçu simulé) :

![Vue d’ensemble des fonctionnalités PK Batterie](docs/screenshot-overview.png)

### En jeu

![Pourcentage de batterie dans un coin de l'écran](docs/screenshot-battery.png)

### Réglages Decky

![Réglages PK Batterie dans le menu Decky (aperçu simulé)](docs/screenshot-settings.png)

### Quatre coins et couleurs

![Quatre positions et couleurs de la pastille (aperçu simulé)](docs/screenshot-positions.png)

### Modes d’affichage

![Modes d’affichage : jeux, hors jeu, partout (aperçu simulé)](docs/screenshot-display-modes.png)

## Fonctionnalités

- Pourcentage de batterie dans un **coin de l'écran** pendant les jeux (overlay X11 transparent composité par gamescope, ne capture aucun clic).
- **Affichage** : dans les jeux uniquement, hors jeu (interface Steam) uniquement, ou partout ; activable/désactivable.
- Position au choix : 4 coins (libellés courts avec flèches) ; opacité réglable.
- Couleur selon le niveau et l'état de charge : vert en charge, blanc, orange, rouge.
- Reste masqué tant qu'aucun jeu n'a le focus ; bouton **Aperçu 10 secondes** dans le panneau Decky.
- Lecture directe de la batterie via `/sys/class/power_supply` (aucune dépendance externe).
- Le rendu utilise `python3` système et les bibliothèques `libX11`/`libcairo` fournies par SteamOS (via `ctypes`), sans binaire précompilé.

## Installation

Via le Decky Plugin Store (une fois publié), ou manuellement : télécharger le zip et l'installer depuis le menu Decky (Settings → Manual plugin install), ou copier le dossier dans `~/homebrew/plugins/pk-battery/` (avec `dist/` compilé et `renderer.py`).

## Développement

```bash
pnpm install
pnpm run build      # produit dist/index.js
pnpm run typecheck
python3 -m unittest discover -s tests   # 34 tests du renderer
```

## Licence

MIT — voir [LICENSE](LICENSE).
