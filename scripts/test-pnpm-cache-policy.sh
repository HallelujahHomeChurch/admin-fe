#!/bin/sh
set -eu
for workflow in .github/workflows/ci.yml .github/workflows/release.yml; do
  grep -Fq 'actions/cache@0057852bfaa89a56745cba8c7296529d2fc39830' "$workflow"
  grep -Fq 'path: ${{ runner.temp }}/pnpm-store' "$workflow"
  grep -Fq "hashFiles('pnpm-lock.yaml', 'package.json')" "$workflow"
  grep -Fq 'corepack pnpm config set store-dir "$RUNNER_TEMP/pnpm-store"' "$workflow"
  grep -Fq 'corepack pnpm install --frozen-lockfile' "$workflow"
  grep -Fq 'package-manager-cache: false' "$workflow"
  ! grep -Eq 'path:.*(npmrc|node_modules|credentials)' "$workflow"
done
