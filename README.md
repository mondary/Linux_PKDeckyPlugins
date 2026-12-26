<p align="center"><img src="icon.png" width="128" alt="Logo PK Dictée"></p>

# PK Dictée

Plugin [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) pour Steam Deck : le bouton arrière **R5** enregistre votre voix, la transcrit en français localement avec [whisper.cpp](https://github.com/ggml-org/whisper.cpp), puis saisit le texte dans la fenêtre active.

## Fonctionnement local

Aucun serveur ni service externe : tout tourne sur le Steam Deck.

- **Enregistrement** : `pw-record` capture le micro en 16 kHz mono.
- **Transcription** : `whisper-cli` avec le modèle français `ggml-base-q5_1.bin` (~57 Mo). Le modèle `ggml-tiny-q5_1.bin` (~31 Mo) est aussi détecté en repli.
- **Saisie** : presse-papiers X11 UTF-8 (`xclip`) puis `Ctrl+V` via `xdotool` dans la fenêtre active (jeu ou interface Steam), sans `xdotool type` (fragile avec les accents sous Xwayland).
- **Bouton R5** : lu directement en hidraw, sans toucher au Steam Input.

## Installation des dépendances locales

Sur le Steam Deck (utilisateur `deck`) :

```bash
mkdir -p ~/.local/share/pk-dictee/whisper ~/.local/share/pk-dictee/models
curl -fsSL -o /tmp/whisper-bin.tar.gz \
  https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-ubuntu-x64.tar.gz
tar -xzf /tmp/whisper-bin.tar.gz -C ~/.local/share/pk-dictee/whisper
curl -fsSL -o ~/.local/share/pk-dictee/models/ggml-base-q5_1.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin
```

Le plugin attend `whisper-cli` dans `~/.local/share/pk-dictee/whisper/whisper-bin-ubuntu-x64/` et les modèles dans `~/.local/share/pk-dictee/models/`.

## Utilisation

- **Basculer** (défaut) : un appui sur R5 démarre l’enregistrement, un second l’arrête, lance la transcription et saisit le texte.
- **Maintenir** : maintenez R5 pendant que vous parlez, relâchez pour transcrire.
- Le panneau Decky affiche l’état du modèle, du contrôleur hidraw, de l’enregistrement/de la transcription et le dernier texte reconnu.
- En jeu (gamescope), un indicateur s’affiche en haut au centre : « Enregistrement… », « Transcription… », puis « Texte inséré » ou l’erreur. Il est activable/désactivable via « Indicateur à l’écran » dans le panneau Decky.

Le bouton « Démarrer / arrêter la dictée » permet de tester depuis le menu Decky.

## Installation du plugin

Installer le zip depuis le menu Decky, ou copier le dossier dans `~/homebrew/plugins/pk-dictee/` (avec `dist/` compilé).

## Développement

```bash
npm install
npm run build
npm run typecheck
python3 -m unittest discover -s tests
```

## Licence

MIT — voir [LICENSE](LICENSE).
