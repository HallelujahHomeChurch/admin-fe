#!/usr/bin/env bash
set -euo pipefail
require_current_main() {
  local head
  head="$(gh api "repos/$GITHUB_REPOSITORY/git/ref/heads/main" --jq .object.sha)"
  [[ "$head" =~ ^[0-9a-f]{40}$ && "$head" == "$GITHUB_SHA" ]] || {
    echo "Refusing stale Admin publish. Review and dispatch the current main revision." >&2
    exit 1
  }
}
require_current_main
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
# Recheck in the serialized production job after the potentially long batch.
require_current_main
condition=(--if-none-match '*')
if [[ "$PREVIOUS_INDEX_EXISTS" == true ]]; then
  condition=(--if-match "${PREVIOUS_ETAG:?missing previous ETag}")
elif [[ "$PREVIOUS_INDEX_EXISTS" != false ]]; then
  exit 1
fi
published="$(az storage blob upload "${condition[@]}" \
  --account-name "$STORAGE_ACCOUNT" \
  --container-name "$STORAGE_CONTAINER" \
  --name index.html \
  --file "$RUNNER_TEMP/index.html" \
  --overwrite true \
  --content-cache-control "no-cache, no-store, must-revalidate" \
  --auth-mode login \
  --only-show-errors --query etag -o tsv)"
etag_pattern='^(0x[[:xdigit:]]+|"0x[[:xdigit:]]+")$'
[[ "$published" =~ $etag_pattern ]] || { echo "Unknown publish outcome; inspect origin before recovery" >&2; exit 1; }
echo "published_etag=$published" >> "$GITHUB_OUTPUT"
