#!/usr/bin/env bash
# Fails if a file tracked by git looks like it contains a real key or private key.
# A simple net on top of the rule that keys live only in service settings, never in the repo.
set -euo pipefail
patterns=(
  'sk-ant-[A-Za-z0-9_-]{20,}'                # Anthropic API key
  'sb_secret_[A-Za-z0-9_-]{20,}'             # Supabase secret key
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.eyJ[A-Za-z0-9_-]{40,}'  # a signed JWT, e.g. a legacy service key
  'ak-[A-Za-z0-9]{20,}'                      # Modal token id
  'as-[A-Za-z0-9]{20,}'                      # Modal token secret
  'GOCSPX-[A-Za-z0-9_-]{20,}'                # Google OAuth client secret
  '-----BEGIN [A-Z ]*PRIVATE KEY-----'
)
found=0
for p in "${patterns[@]}"; do
  if git ls-files -z | xargs -0 grep -nIE -e "$p" -- 2>/dev/null | grep -v '^scripts/check-secrets.sh:'; then
    found=1
  fi
done
if [ "$found" -ne 0 ]; then
  echo "Possible secret found above. Remove it, rotate the key, and keep it in the service's settings instead." >&2
  exit 1
fi
echo "No secrets found in tracked files."
