<p align="center"><img src="icon.png" width="128" alt="Logo PK Dictée"></p>

# PK Dictée

Plugin [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) pour Steam Deck : le bouton arrière **R5** pilote la dictée de [TypeWhisper for Linux](https://github.com/TypeWhisper/typewhisper-linux) via son API HTTP locale.

## Prérequis

1. Installer et lancer **TypeWhisper for Linux** sur le Steam Deck.
2. Dans TypeWhisper : **Advanced → Enable API Server** (écoute par défaut sur `127.0.0.1:8978`).
3. Laisser TypeWhisper générer `api-discovery.json` et son jeton dans `~/.local/share/typewhisper/` (ou le dossier Flatpak `~/.var/app/com.typewhisper.TypeWhisper/data/typewhisper/`).

Le plugin détecte automatiquement le port et le jeton via `api-discovery.json` ; il refuse toute adresse non locale.

## Fonctionnalités

- Lecture des boutons arrière du contrôleur Steam Deck en hidraw : **R5** déclenche la dictée sans toucher au Steam Input.
- Deux modes dans le panneau Decky :
  - **Basculer** : un appui démarre, un second arrête la dictée ;
  - **Maintenir** : maintenir R5 pendant que l'on parle.
- État en direct dans le panneau : API TypeWhisper détectée, contrôleur hidraw, dictée en cours, dernière erreur.
- Bouton de test **Démarrer / arrêter la dictée** et lien vers TypeWhisper.
- Aucune dépendance Python externe ; le client HTTP utilise la bibliothèque standard.

## Installation

Copier le dossier dans `~/homebrew/plugins/pk-dictee/` (avec `dist/` compilé), ou installer un zip depuis le menu Decky.

## Développement

```bash
npm install
npm run build
npm run typecheck
python3 -m unittest discover -s tests
```

## Licence

MIT — voir [LICENSE](LICENSE).
