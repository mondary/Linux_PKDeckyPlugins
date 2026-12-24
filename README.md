<p align="center"><img src="icon.png" width="128" alt="Logo PK Galerie"></p>

# PK Galerie

Plugin [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) pour Steam Deck : affiche la galerie de captures du magasin Steam directement sur la fiche du jeu, sous le bouton Installer et avant les onglets.

## Capture

![Galerie PK Galerie sous le bouton Reprendre sur la fiche jeu](docs/screenshot-gallery.png)

## Fonctionnalités

- Bande compacte de vignettes 16:9 sous le bouton Installer / Jouer, avant Activité, Contenu perso, Communauté et Informations sur le jeu, sans recouvrement par la barre Steam.
- Navigation dans la rangée de vignettes : gauche/droite passe d’une capture à l’autre, bas descend vers les onglets (dont « Informations sur le jeu »).
- Clic sur une vignette : visionneuse plein écran sans bouton ni compteur, gauche/droite change de capture, B ferme et revient sur la fiche du jeu.
- Ouverture automatique de l’onglet « Informations sur le jeu » à l’ouverture d’une fiche jeu.
- Captures récupérées depuis l’API publique du magasin Steam, mises en cache par jeu.
- Réglages dans le panneau Decky : activer/désactiver la galerie, choisir le nombre de vignettes visibles (4, 6 ou 8), activer/désactiver l’onglet Informations sur le jeu par défaut.
- Aucune dépendance externe à installer.

## Installation

Via le Decky Plugin Store (une fois publié), ou manuellement : copier le dossier dans `~/homebrew/plugins/pk-galerie/` (avec `dist/` compilé), ou installer un zip depuis le menu Decky.

## Développement

```bash
npm install
npm run build
npm run typecheck
```

## Licence

MIT — voir [LICENSE](LICENSE).
