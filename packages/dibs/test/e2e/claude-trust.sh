#!/usr/bin/env zsh
# Grants or revokes Claude Code workspace trust for a test folder. Usage: claude-trust.sh add|remove DIR
# Claude keeps trust in ~/.claude.json, which every running Claude session rewrites, so each change
# is one quick atomic jq write, with the previous file kept as ~/.claude.json.dibs-e2e.bak.
set -euo pipefail
cmd=${1:?usage: claude-trust.sh add|remove DIR}; dir=${2:?DIR}; dir=${dir:A}
cfg=${CLAUDE_CONFIG_JSON:-~/.claude.json}; cfg=${~cfg}
[[ -f $cfg ]] || { echo "no $cfg" >&2; exit 1; }
case $cmd in
  # Trust covers subfolders, so one entry for the test root is enough. Pre-approving external imports
  # skips the prompt for the checkout's CLAUDE.md, which imports AGENTS.md from above the test folder.
  add) filter='.projects[$d] = ((.projects[$d] // {}) + {hasTrustDialogAccepted: true, hasClaudeMdExternalIncludesApproved: true, hasClaudeMdExternalIncludesWarningShown: true})' ;;
  # Also drops the entries Claude adds for subfolders it opened under the root.
  remove) filter='.projects |= with_entries(select(.key != $d and (.key | startswith($d + "/") | not)))' ;;
  *) echo "unknown cmd $cmd" >&2; exit 1 ;;
esac
tmp=$(mktemp "$cfg.XXXXXX")
jq --arg d "$dir" "$filter" "$cfg" > "$tmp" && jq -e .projects "$tmp" >/dev/null || { rm -f "$tmp"; echo "jq failed; $cfg untouched" >&2; exit 1; }
cp -p "$cfg" "$cfg.dibs-e2e.bak"; chmod "$(stat -f %Lp "$cfg")" "$tmp"; mv "$tmp" "$cfg"
