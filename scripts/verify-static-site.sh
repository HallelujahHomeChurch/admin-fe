#!/usr/bin/env bash
set -euo pipefail
expected="${1:?expected index}"
origin="https://${STORAGE_ACCOUNT}.blob.core.windows.net/${STORAGE_CONTAINER}"
public="https://admin.alive.org.tw"
tmp="$(mktemp -d "$RUNNER_TEMP/verify-admin.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
# Match the entire entry point first. An old index may still refer to valid assets.
verify() {
  local base="$1" asset entry="/" number=0
  if [[ "$base" == "$origin" ]]; then entry="/index.html"; fi
  curl -fsS --max-time 12 "$base$entry" -o "$tmp/index" || return 1
  cmp -s "$expected" "$tmp/index" || return 1
  grep -Fq '<div id="root"></div>' "$tmp/index" || return 1
  grep -Eo '(src|href)="/assets/[a-zA-Z0-9_./-]+\.(js|css)"' "$tmp/index" |
    cut -d '"' -f 2 | sort -u > "$tmp/assets" || return 1
  grep -Eq '\.js$' "$tmp/assets" || return 1
  while read -r asset; do
    curl -fsS --max-time 15 "$base$asset" -o "$tmp/file" || return 1
    test -s "$tmp/file" || return 1
    number=$((number + 1))
    if grep -aiEq '^[[:space:]]*<(html|!doctype)' "$tmp/file"; then return 1; fi
    if [[ "$base" == "$origin" ]]; then
      cp "$tmp/file" "$tmp/origin-$number" || return 1
    else
      cmp -s "$tmp/file" "$tmp/origin-$number" || return 1
    fi
    if [[ "$expected" == "$RUNNER_TEMP/index.html" ]]; then
      cmp -s "dist$asset" "$tmp/file" || return 1
    fi
  done < "$tmp/assets"
}
for attempt in {1..6}; do
  if verify "$origin" && verify "$public"; then exit 0; fi
  sleep 5
done
echo "Index or referenced assets did not converge at the origin and public route" >&2
exit 1
