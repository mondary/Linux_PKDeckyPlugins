#!/usr/bin/env bash
# Mirror each plugin folder to its own branch (plugin at the branch root).
# The Decky plugin database references those branches as git submodules,
# because its CI builds a plugin from the root of the checked-out submodule.
# One repository, one plugin branch per plugin.
set -euo pipefail

cd "$(dirname "$0")/.."
url=$(git remote get-url origin)

publish() {
  local plugin="$1" branch="$2"
  local tree parent commit message
  tree=$(git rev-parse "HEAD:plugins/$plugin")
  git fetch --quiet origin "+refs/heads/$branch:refs/remotes/origin/$branch" 2>/dev/null || true
  parent=$(git rev-parse --verify -q "refs/remotes/origin/$branch" || true)
  if [ -n "$parent" ] && [ "$(git rev-parse "$parent^{tree}")" = "$tree" ]; then
    echo "$plugin: $branch already up to date"
    return
  fi
  message="Publish $plugin from $(git rev-parse --short HEAD)"
  if [ -n "$parent" ]; then
    commit=$(git commit-tree "$tree" -p "$parent" -m "$message")
  else
    commit=$(git commit-tree "$tree" -m "$message")
  fi
  git push --force origin "$commit:refs/heads/$branch"
  echo "$plugin: $branch -> $commit"
}

publish pk-tags pk-tags
publish pk-battery pk-battery
publish pk-galerie pk-galerie
publish pk-capture pk-capture
publish pk-dictee pk-dictee
