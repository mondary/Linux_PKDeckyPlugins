<p align="center"><img src="icon.png" width="128" alt="Logo PK Capture"></p>

# PK Capture

Plugin [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) pour Steam Deck : attribue le bouton arrière **R4** à l'action Steam native **Capture d'écran** dans les dispositions Steam Input des jeux.

## Fonctionnalités

- Ajoute `R4 = Screenshot` via l'éditeur de disposition Steam Input, sans modifier les fichiers à la main.
- Applique le réglage **au lancement de chaque jeu** (les dispositions personnelles existantes sont conservées, seule la pression R4 est remplacée).
- Bouton **Appliquer à tous les jeux installés** pour traiter la bibliothèque en une fois, avec progression.
- Réglages dans le panneau Decky : activer R4, appliquer au lancement, lancer l'application en lot.
- Aucune dépendance externe.

## Limites

- Un jeu jamais lancé peut refuser la création de disposition tant que Steam ne l'a pas initialisé ; le plugin réessaie au prochain lancement.
- Les dispositions Steam Input sont internes à Steam : une mise à jour du client peut casser l'accès tant que le plugin n'est pas mis à jour.

## Installation

Copier le dossier dans `~/homebrew/plugins/pk-capture/` (avec `dist/` compilé), ou installer un zip depuis le menu Decky.

## Développement

```bash
npm install
npm run build
npm run typecheck
```

## Licence

MIT — voir [LICENSE](LICENSE).
