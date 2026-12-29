#!/bin/sh
set -eu

workflow=.github/workflows/release.yml
ci_workflow=.github/workflows/ci.yml
scanner='ghcr.io/aquasecurity/trivy@sha256:62b1e65e8869bc4b4c6aa4fa2b21595256c7c2f6018a9d9ad61caf87187c1969'

grep -Fq "$scanner" "$ci_workflow"
grep -Fq 'fs --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1' "$ci_workflow"
grep -Fq -- '--skip-dirs /workspace/.git --skip-dirs /workspace/node_modules /workspace' "$ci_workflow"

# Publication uses the exact admitted artifact or a separately identified full-CI fallback.
grep -q '^  admin-pr-ci:$' "$ci_workflow"
sed -n '/^  deploy:$/,/^    runs-on:/p' "$workflow" | grep -Fxq '    needs: [pr_ci, fallback_ci]'
proof_job="$(sed -n '/^  pr_ci:$/,/^  fallback_ci:$/p' "$workflow")"
printf '%s\n' "$proof_job" | grep -Fq 'python3 .github/scripts/pr-ci-proof.py verify --fallback'
if printf '%s\n' "$proof_job" | grep -Eq 'continue-on-error|id-token|--observe'; then
  echo 'Production proof must be read-only' >&2
  exit 1
fi
grep -Fxq '    uses: ./.github/workflows/ci.yml' "$workflow"
grep -Fxq '      force_full: true' "$workflow"
grep -Fq "needs.fallback_ci.result == 'success'" "$workflow"
grep -Fq 'artifact-ids:' "$workflow"
grep -Fq 'digest-mismatch: error' "$workflow"
grep -Fq 'release-artifact.py verify' "$workflow"
grep -Fq '"gh", "attestation", "verify"' .github/scripts/pr-ci-proof.py
grep -Fq 'actions/attest@1e69f48acb82d1966a394da916b4c1698aa569d6' "$ci_workflow"
grep -Fq -- '"--source-ref", f"refs/pull/{pr_number}/merge", "--source-digest", commit' .github/scripts/pr-ci-proof.py
if grep -Eq 'pnpm (build|test:run|lint)|Scan dependencies|test-ci-agent-docs\.py|^  verify:' "$workflow"; then
  echo 'Full verification belongs to CI' >&2
  exit 1
fi
grep -Fq 'corepack pnpm build' "$ci_workflow"

grep -q 'workflow_dispatch:' "$workflow"
grep -q '^  push:' "$workflow"
grep -q 'branches: \[main\]' "$workflow"
grep -Fq "github.event_name == 'push' && 'deploy-admin-fe-production' || inputs.confirmation" "$workflow"
grep -q 'deploy-admin-fe-production' "$workflow"
grep -q 'GITHUB_REF.*refs/heads/main' "$workflow"
grep -q 'STORAGE_ACCOUNT: hhcadminfeprod' "$workflow"
grep -q './scripts/publish-static-site.sh' "$workflow"
grep -q 'az storage blob upload-batch' scripts/publish-static-site.sh
grep -q 'az storage blob upload' "$workflow"
grep -q -- '--auth-mode login' "$workflow"
grep -q 'PREVIOUS_INDEX_EXISTS=' "$workflow"
grep -q 'Restore previous index' "$workflow"
grep -q 'az bicep build --file infra/main.bicep' .github/workflows/ci.yml
! grep -q 'az containerapp' "$workflow"
! grep -q 'docker build' .github/workflows/ci.yml
[ ! -e Dockerfile ]
[ ! -e nginx.conf ]
node --test scripts/test-sentry-release.mjs scripts/test-static-version.mjs
grep -q '^Disallow: /$' public/robots.txt

# Platform storage must remain centrally owned; publisher RBAC is explicit opt-in.
for resource in storage blobService site; do
  grep -Eq "^resource $resource '[^']+' existing = \{" infra/main.bicep
done
! grep -Eq 'allowSharedKeyAccess|deleteRetentionPolicy|isVersioningEnabled|publicAccess:' infra/main.bicep
grep -Fq '= if (provisionPermissions)' infra/main.bicep
grep -Fq 'az storage container-rm show' "$workflow"
grep -Fq '[[ "$access" == Blob ]]' "$workflow"
! grep -Eq 'az deployment group (what-if|create)' "$workflow"
