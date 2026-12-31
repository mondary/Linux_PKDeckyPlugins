# Changelog

Tous les changements notables de ce projet sont documentés dans ce fichier.

## [2026.12.13] - 2026-12-31

### Added

- PK Tags : interrupteur global « Activer PK Tags » (fiche jeu, accueil, bibliothèque) ; version `0.3.6`.
- PK Capture : réécriture complète — liaison `R4 = Screenshot` écrite par nom d'action dans la disposition Steam Input de chaque jeu (`controller_neptune.vdf`), template générique intégré, backend Python + 4 tests ; version `0.2.1`.

### Fixed

- PK Dictée : la pastille d'état reste plus bloquée (accroc R5 trop court masqué, garde-fous anti-blocage 8 s / 45 s dans le renderer, réinstallation du moteur) ; version `0.4.1`.

### Changed

- PK Capture : abandon des tables internes Steam (inaccessibles depuis les builds récents) au profit du patch VDF ; README à jour.

## [2026.12.12] - 2026-12-26

### Fixed

- PK Dictée : saisie du texte par presse-papiers UTF-8 (`xclip`) + `Ctrl+V` au lieu de `xdotool type`, qui échouait sur les caractères accentués et tapait des touches parasites ; suppression du double envoi via `ControllerKeyboardSendText`.
- PK Dictée : journaux des appuis/relâchements R5 et chemin de secours pour `renderer.py` dans `~/.local/share/pk-dictee/`.

### Changed

- PK Dictée : version `0.3.1`.
- Version du dépôt : `2026.12.12`.

## [2026.12.11] - 2026-12-26

### Added

- PK Dictée : indicateur à l’écran en jeu (overlay gamescope) affichant « Enregistrement… », « Transcription… », puis « Texte inséré » ou une erreur.
- PK Dictée : réglage « Indicateur à l’écran » dans le panneau Decky pour l’activer ou le désactiver.

### Changed

- PK Dictée : version `0.3.0`.
- Version du dépôt : `2026.12.11`.

## [2026.12.10] - 2026-12-26

### Changed

- PK Dictée : transcription locale via whisper.cpp (`ggml-base-q5_1.bin`, français) et capture micro `pw-record`, sans TypeWhisper ni API HTTP.
- PK Dictée : saisie du texte par `xdotool` et événement Steam pour l’interface Decky ; filtrage des hallucinations sur silence.
- PK Dictée : version `0.2.0`.
- Version du dépôt : `2026.12.10`.

## [2026.12.9] - 2026-12-26

### Added

- PK Capture : attribue R4 à l’action Steam native Screenshot dans les dispositions Steam Input, au lancement des jeux et via un traitement en lot des jeux installés.
- PK Dictée : R5 pilote la dictée TypeWhisper via son API HTTP locale (mode basculer ou maintenir), avec détection hidraw du contrôleur et état dans le panneau Decky.
- Tests Python PK Dictée : lecture hidraw R4/R5, découverte TypeWhisper, authentification et erreurs HTTP.

### Changed

- PK Capture et PK Dictée : version `0.1.0`.
- Version du dépôt : `2026.12.9`.

## [2026.12.8] - 2026-12-26

### Fixed

- PK Tags : les badges de collections s’affichent désormais dans la mosaïque de la Bibliothèque (`/library/tab/AllGames` et autres sous-routes), pas seulement sur `/library` et l’Accueil.

### Changed

- PK Tags : version `0.3.5`.
- Version du dépôt : `2026.12.8`.

## [2026.12.7] - 2026-12-24

### Fixed

- PK Galerie : la rangée de vignettes est désormais un groupe de navigation dédié : gauche/droite passe d’une capture à l’autre, bas descend vers les onglets (« Informations sur le jeu »).
- PK Galerie : la visionneuse plein écran n’a plus de boutons ni de compteur ; gauche/droite change de capture et B ferme en revenant à la vignette précédente.
- PK Galerie : suppression du bouton « Voir tout », toutes les captures s’ouvrant depuis n’importe quelle vignette.

### Changed

- PK Galerie : version `0.1.3`.
- Version du dépôt : `2026.12.7`.

## [2026.12.6] - 2026-12-24

### Added

- PK Galerie : ouverture automatique de l’onglet « Informations sur le jeu » à l’ouverture d’une fiche jeu, avec option dans les réglages Decky.

### Changed

- PK Galerie : galerie compacte sur une ligne sous le bouton Jouer/Installer, avec vignettes 16:9 non tronquées et rangée Steam Cloud masquée pour laisser la galerie et les onglets visibles au-dessus de la barre Steam.
- PK Galerie : diaporama plein écran fixe au-dessus de la barre Steam, centré, avec commandes Précédent / Suivant / Fermer.
- PK Galerie : version `0.1.2`.
- Version du dépôt : `2026.12.6`.

## [2026.12.5] - 2026-12-24

### Fixed

- PK Galerie : les vignettes et le bouton « Voir tout » suivent désormais l’ordre de navigation Steam avant les onglets de la fiche jeu, au lieu d’être atteignables seulement en bas de page.
- PK Galerie : version `0.1.1`.
- Version du dépôt : `2026.12.5`.

## [2026.12.4] - 2026-12-24

### Added

- Nouveau plugin **PK Galerie** : galerie de captures du magasin Steam directement sur la fiche du jeu, sous le bouton Installer et avant les onglets.
- Galerie plein écran avec navigation Précédent / Suivant / Fermer depuis chaque vignette ou « Voir tout ».
- Réglages Decky : activer/désactiver la galerie, choisir 4, 6 ou 8 vignettes visibles, et lien de soutien Ko-fi.
- Branche de publication `pk-galerie` ajoutée au miroir des plugins.

### Changed

- Landing promotionnelle, READMEs FR/EN et workspace npm mis à jour pour trois plugins.
- Version du dépôt : `2026.12.4`.

## [2026.12.3] - 2026-12-23

### Added

- Landing promotionnelle bilingue FR/EN (`store/index.html`) : détection `navigator.language`, bascule manuelle, captures des deux plugins et lien de soutien Ko-fi.
- Lien de soutien Ko-fi discret dans le panneau Decky de PK Tags et PK Batterie.

### Changed

- PK Tags : version `0.3.4` (lien de soutien).
- PK Batterie : version `1.1.6` (lien de soutien).
- README : version `2026.12.3` et référence à la landing promotionnelle.

## [2026.12.2] - 2026-12-23

### Added

- Captures d’écran des fonctionnalités pour le store : vue d’ensemble simulée, jaquettes Accueil, réglages Decky, positions et formes pour PK Tags ; réglages, quatre coins et modes d’affichage pour PK Batterie.
- `plugin.json` : image du store basculée sur la vue d’ensemble.

### Changed

- PK Tags : version `0.3.3` (captures).
- PK Batterie : version `1.1.5` (captures).
- Documentation store et READMEs : toutes les fonctionnalités sont présentées avec captures réelles ou simulées.

## [2026.12.1] - 2026-12-23

### Added

- Icône PK (`icon.png`) partagée par le dépôt, les plugins et les README.
- Icônes des plugins Decky chargées depuis `icon.png` (PK Tags et PK Batterie).
- Version anglaise du README (`README_en.md`) et lien de soutien Ko-fi.

### Changed

- PK Tags : version `0.3.2` (icône).
- PK Batterie : version `1.1.4` (icône).
- README : nombre de tests Python corrigé (34).
