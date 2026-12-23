<p align="center"><img src="icon.png" width="128" alt="Logo PK Tags"></p>

# PK Tags

Plugin [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) pour Steam Deck : affiche tes collections Steam sous forme de badges directement sur l'interface.

## Captures

Vue d’ensemble (aperçu simulé) :

![Vue d’ensemble des fonctionnalités PK Tags](docs/screenshot-overview.png)

### Jaquettes de l’accueil

![Badges sur les jaquettes de l’accueil (aperçu simulé)](docs/screenshot-home.png)

### Jaquettes de la bibliothèque

![Badges sur les jaquettes de la bibliothèque](docs/screenshot-library.png)

### En-tête de la fiche jeu

![Badges dans l'en-tête de la fiche jeu](docs/screenshot-game.png)

### Réglages Decky

![Réglages PK Tags dans le menu Decky (aperçu simulé)](docs/screenshot-settings.png)

### Positions et formes

![Quatre positions de badge (aperçu simulé)](docs/screenshot-positions.png)

![Quatre formes de badge (aperçu simulé)](docs/screenshot-shapes.png)

## Fonctionnalités

- Badges des collections du jeu sur les **jaquettes de l'accueil et de la bibliothèque** (activables séparément).
- Badges dans l'**en-tête de la fiche du jeu**, à côté du badge de compatibilité Steam.
- Les collections dynamiques (filtres Steam, ex. « UNPLAYED ») sont prises en compte.
- Options dans le panneau Decky :
  - en-tête de la fiche / jaquettes Accueil / jaquettes Bibliothèque (interrupteurs indépendants) ;
  - inclure ou non les Favoris ;
  - **position** : en haut à gauche, en haut à droite, en bas à gauche, en bas à droite ;
  - **forme** : pilule, rectangle arrondi, rectangle, étiquette.

## Installation

Via le Decky Plugin Store (une fois publié), ou manuellement : télécharger le zip et l'installer depuis le menu Decky (Settings → Manual plugin install), ou copier le dossier dans `~/homebrew/plugins/pk-tags/` (avec `dist/` compilé).

## Développement

```bash
pnpm install
pnpm run build      # produit dist/index.js
pnpm run typecheck
```

## Licence

MIT — voir [LICENSE](LICENSE).
