<p align="center"><img src="icon.png" width="128" alt="Logo PK Capture"></p>

# PK Capture

Plugin [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) pour Steam Deck : attribue le bouton arrière **R4** à l'action Steam native **Capture d'écran** dans les dispositions Steam Input des jeux.

## Fonctionnalités

- Écrit `R4 = Screenshot` directement dans la disposition personnelle Steam Input de chaque jeu (`Steam Controller Configs/<uid>/config/<appid>/controller_neptune.vdf`), par nom d'action (`controller_action SCREENSHOT`) — aucune dépendance aux tables internes de l'UI Steam.
- Crée la disposition depuis un template générique si le jeu n'en a pas ; remplace sinon la seule liaison de la palette R4 (les autres réglages du jeu sont conservés).
- Applique le réglage **au lancement de chaque jeu**.
- Bouton **Appliquer à tous les jeux installés** pour traiter la bibliothèque en une fois, avec progression.
- Réglages dans le panneau Decky : activer R4, appliquer au lancement, lancer l'application en lot.
- Aucune dépendance externe.

## Limites

- Steam lit la disposition **au lancement du jeu** : un jeu déjà lancé doit être redémarré pour appliquer la liaison.
- Si le fichier `controller_neptune.vdf` d'un jeu utilise un gabarit exotique sans bloc R4, le jeu est signalé et ignoré.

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
