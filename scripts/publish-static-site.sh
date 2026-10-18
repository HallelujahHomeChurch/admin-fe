#!/usr/bin/env bash
set -euo pipefail
cp dist/index.html "$RUNNER_TEMP/index.html"
non_assets="$(mktemp -d "$RUNNER_TEMP/admin-fe-non-assets.XXXXXX")"
trap 'rm -rf "$non_assets"' EXIT
shopt -s dotglob nullglob
for file in dist/*; do
  case "$file" in dist/assets|dist/index.html) continue ;; esac
  cp -R "$file" "$non_assets/"
done
az storage blob upload-batch \
  --account-name "$STORAGE_ACCOUNT" \
  --destination "$STORAGE_CONTAINER" \
  --source "$non_assets" \
  --overwrite true \
  --content-cache-control "no-cache, no-store, must-revalidate" \
  --auth-mode login \
  --no-progress \
  --only-show-errors --output none
if [[ -d dist/assets ]]; then
  az storage blob upload-batch \
    --account-name "$STORAGE_ACCOUNT" \
    --destination "$STORAGE_CONTAINER" \
    --destination-path assets \
    --source dist/assets \
    --overwrite true \
    --content-cache-control "public, max-age=31536000, immutable" \
    --auth-mode login \
    --no-progress \
    --only-show-errors --output none
fi
az storage blob upload \
  --account-name "$STORAGE_ACCOUNT" \
  --container-name "$STORAGE_CONTAINER" \
  --name index.html \
  --file "$RUNNER_TEMP/index.html" \
  --overwrite true \
  --content-cache-control "no-cache, no-store, must-revalidate" \
  --auth-mode login \
  --only-show-errors --output none
