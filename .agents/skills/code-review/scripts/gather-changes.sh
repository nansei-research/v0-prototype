#!/usr/bin/env bash
# Print the base ref, changed files and line stats for the current branch.
# Usage: gather-changes.sh [base-ref]
# Includes uncommitted (staged + unstaged) changes.
set -euo pipefail

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || { echo "error: not a git repository" >&2; exit 1; }

base="${1:-}"
if [ -z "$base" ]; then
  base="$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null || true)"
  for candidate in origin/main origin/master main master; do
    [ -n "$base" ] && break
    git rev-parse --verify --quiet "$candidate" >/dev/null && base="$candidate"
  done
fi
[ -n "$base" ] || { echo "error: no base ref found; pass one, e.g. gather-changes.sh main" >&2; exit 1; }

merge_base="$(git merge-base "$base" HEAD)"
current="$(git rev-parse --abbrev-ref HEAD)"

echo "BASE: $base (merge-base ${merge_base:0:10})"
echo "BRANCH: $current"
echo
echo "CHANGED FILES:"
{ git diff --name-only "$merge_base"; git ls-files --others --exclude-standard; } | sort -u
echo
echo "STATS:"
git diff --shortstat "$merge_base"
untracked="$(git ls-files --others --exclude-standard | wc -l | tr -d ' ')"
[ "$untracked" != "0" ] && echo " plus $untracked untracked file(s)"
echo
echo "COMMITS:"
git log --oneline "$merge_base"..HEAD | head -30
echo
echo "Full diff: git diff $merge_base"
