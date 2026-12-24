# Publication au Decky Plugin Store

Le store Decky (`Explorer` dans le QAM) est alimenté par le dépôt GitHub
[SteamDeckHomebrew/decky-plugin-database](https://github.com/SteamDeckHomebrew/decky-plugin-database) :
chaque plugin y est un **sous-module git** dans `plugins/<nom>`.

La landing promotionnelle bilingue FR/EN du dépôt est dans `store/index.html`.

Le monorepo reste la source de vérité ; chaque plugin est aussi publié sur **sa propre branche**
du même dépôt (`pk-tags`, `pk-battery`, `pk-galerie`), avec le plugin à la racine de la branche :

- `scripts/publish-plugin-branches.sh` (lancé à la main ou par le workflow
  `.github/workflows/publish-branches.yml` à chaque push sur `main`) recrée les branches
  à partir de `plugins/<nom>`.
- Le sous-module du store pointe vers une commit de ces branches ; la CI du store
  (`pnpm i --frozen-lockfile && pnpm run build`) construit le plugin depuis la racine du sous-module.

## Soumettre un plugin (première fois)

1. Vérifier que `pnpm run build` passe dans la branche du plugin (le CI utilise `pnpm-lock.yaml`,
   `lockfileVersion: 9.0`, déjà présent).
2. Fork de `SteamDeckHomebrew/decky-plugin-database`, puis :

```bash
git clone https://github.com/mondary/decky-plugin-database.git   # ton fork
cd decky-plugin-database
git remote add upstream https://github.com/SteamDeckHomebrew/decky-plugin-database.git
git fetch upstream && git checkout -b add-pk-tags upstream/main

git submodule add -b pk-tags https://github.com/mondary/Linux_PKDeckyPlugins plugins/pk-tags
git add .gitmodules plugins/pk-tags
git commit -m "add PK Tags"
git push origin add-pk-tags

gh pr create --repo SteamDeckHomebrew/decky-plugin-database \
  --title "Add PK Tags to Plugin Store" \
  --body-file docs/store/pr-pk-tags.md
```

Puis pareil avec `plugins/pk-battery` / `pk-battery` / `pr-pk-battery.md`.

3. Le PR passe en revue par l'équipe Decky, est construit par la CI, puis arrive sur le
   store de test (`testing.deckbrew.xyz`). Des testeurs tiers le testent sur Steam Deck
   (Stable ou Beta pour un backend Python + frontend React). Après leur rapport et
   l'approbation d'un mainteneur, le plugin passe sur `plugins.deckbrew.xyz` et apparaît
   dans l'onglet Explorer.

## Mettre à jour un plugin

1. Modifier le code dans `plugins/<nom>`, **bump de `version` dans `package.json`**,
   commit + push sur `main` (le workflow met à jour la branche `pk-tags` / `pk-battery` / `pk-galerie`).
2. Dans le fork de `decky-plugin-database` :

```bash
git checkout main && git fetch upstream && git merge upstream/main
git checkout -b update/pk-tags
git submodule update --remote plugins/pk-tags   # suit la branche pk-tags
git add plugins/pk-tags
git commit -m "update PK Tags"
git push origin update/pk-tags
```

3. PR avec le template `Plugin update` (`plugin_update.md`) du dépôt database.

## Checklist locale (déjà en place)

- `LICENSE` MIT à la racine du monorepo et de chaque plugin.
- `pnpm-lock.yaml` (`lockfileVersion: 9.0`) dans chaque plugin, build `pnpm run build` vérifié en isolation
  avec `pnpm i --frozen-lockfile`.
- `README.md` + captures dans `docs/` de chaque plugin, `plugin.json` avec `publish.image`.
- Aucun dossier `backend/`, `assets/` ou `defaults/` inutilisé ; pas de binaire précompilé.
- `dist/` non versionné (la CI le construit).
