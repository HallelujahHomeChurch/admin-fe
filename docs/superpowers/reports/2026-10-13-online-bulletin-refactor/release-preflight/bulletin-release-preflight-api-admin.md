# API #214 / Admin #230 release preflight

Read-only inspection on 2026-10-13. User subsequently authorized sequential merges through existing CI/CD plus live smoke; root owns merge/release triggers. This preflight performed no production mutation. Source: repo AGENTS/README, API infra/README, both release.yml workflows, API smoke-release.sh and rollback-bulletin-extractor.sh; live GitHub/Azure/public-origin readback.

## Exact PR gates

- API https://github.com/HallelujahHomeChurch/hhc-web-api/pull/214 — OPEN, head `623f00bd8ce3a8fe8a5945156e3ad233775f5395`, current base `df381451370795813b7eadaa59f1b6c59c44873c`. CI run 38372923757 verify_policy/verify_go/verify_image/verify all SUCCESS. **Current base comparison is diverged**; mergeability initially UNKNOWN. Refresh mergeability, inspect intervening main commits and integrate/retest if needed before relying on this historical candidate run. PR contains only serializer/callers/tests/evidence: no migration, infra, workflow or feature-gate change.
- Admin https://github.com/HallelujahHomeChurch/admin-fe/pull/230 — OPEN, head `00ffb7e54000add568fa7bce84ffa5c4a706111c`, base `6abde585c4af5072b4c256be54e0d5950fb476eb`; compare ahead. CI run 38374012969 verify SUCCESS. Changes only typed review/diff UI helpers/tests/evidence. Refresh head/checks immediately before merge.
- Platform #121 is already merged/released 1.0.63. This is not permission or a need to change API's existing renderer image variable.

## API deploy path / blast radius

Merging code to main triggers `.github/workflows/release.yml` automatically. `verify` runs converter, real PostgreSQL tests/race/vet and release/migration/rollback policy tests. `deploy` uses protected environment `production`, OIDC, RG `alive`, ACR `alive.azurecr.io`; builds immutable API image `alive/hhc-web-api` and separate `alive/hhc-web-bulletin-extractor`. It validates renderer OCI/artifact pin, load-tests/scans extractor, scans API, runs Bicep what-if through check-what-if.sh, updates migration/content-import jobs, executes migrations, deploys API, scales legacy watermark worker to zero on current image, smoke-tests, then deploys scheduled extractor and repeats smoke. Finally `publish_openapi` writes immutable spec plus monotonic `current.json` under storage `hhcapidocsprod`, container `api-docs-hhc-web-api`. No code-release SQL additions exist in this PR; migrations still execute the existing forward-only runner. Do not run content import, seed records, or change feature variables.

Live rollback baseline captured:

- API latest/ready `hhc-web-api--0000188`, Single mode, latest traffic 100%.
- API image `alive.azurecr.io/alive/hhc-web-api@sha256:4320cd6c38c304492bf13ee24bf664c14c936cac736a7bd082222189d87f2d87`.
- Extractor image `alive.azurecr.io/alive/hhc-web-bulletin-extractor@sha256:d1d34451ccad9e34951e6806118dbdc74d5736b42a4c470d39ca1834a5b21c09`, cron `* * * * *`, extraction enabled `true`.
- Configured release renderer remains `ghcr.io/hallelujahhomechurch/hhc-bulletin-renderer@sha256:f594e51497a36ffbbc37fe0d9df48ce71cbcd33621453d2a6d7ec448fc0d5b4a`; preserve it. BULLETIN_EXTRACTION_ENABLED=true, BROADCAST_WRITERS_ENABLED=true. BULLETIN_AUTO_EXTRACTION_ENABLED repo variable absent: workflow default true; inspect environment override before release if present. Azure identity IDs and API-doc publisher ID configured; no values/secrets recorded.

Rollback policy: workflow recaptures latest ready revision and resolves its immutable image immediately before deployment. After runtime failure it copies that previous ready revision with previous image into a rollback revision, waits latest=ready/image match, then rollback smoke. Never migration-down. If extractor deployment began, existing script disables extraction and restores previous immutable extractor image (first deployment remains disabled); does not automatically re-enable. This recovery may disable an existing gate by design; inspect root authorization if a manual intervention beyond automatic workflow is needed. Workflow does not claim full rollback of migration/content-import/worker/spec state; preserve all previous immutable artifacts and report partial release honestly.

## Admin deploy path / rollback

Main merge triggers release.yml verify then deploy, concurrency admin-fe-production (no cancellation), OIDC RG `alive`, storage `hhcadminfeprod`, public container `site`. Existing Bicep what-if/create uses provisionPermissions=false; inspect what-if before interpreting it as harmless. Production build reads existing donation flag/Sentry config; do not mutate them. It captures previous index, uploads assets first (hashed assets immutable cache), publishes index last (no-store), checks static origin root marker and JS HEAD. On failed publication verification it restores prior index; if no prior index it deletes newly created index. Old hashed assets are not purged, preserving rollback compatibility.

Live public index baseline: HTTP 200, ETag `0x8DF2938BAACB2B3`, Last-Modified Tue 13 Oct 2026 14:46:13 GMT, SHA256 `b4a3eed0c37eb7bc42917894e8b9541937235c8735759e0442e7e2103627bd4a`; JS `/assets/index-CgqavxmX.js`, CSS `/assets/index-DOYFzo43.css`. Azure CLI operator Blob Data Reader is unavailable; no role grant/key retrieval attempted. Public origin read succeeded. Release OIDC permissions must be verified by workflow. DONATION_SANDBOX_ENABLED=true existing; preserve.

## Concrete coordinator commands (not executed here)

```sh
# Refresh before each authorized merge; match exact head and require all checks green.
gh pr view 214 --repo HallelujahHomeChurch/hhc-web-api --json headRefOid,baseRefOid,mergeable,statusCheckRollup
gh pr view 230 --repo HallelujahHomeChurch/admin-fe --json headRefOid,baseRefOid,mergeable,statusCheckRollup
# Use root-approved current head, squash; automatic main push triggers release.
gh pr merge 214 --repo HallelujahHomeChurch/hhc-web-api --squash --match-head-commit <verified-head>
gh run list --repo HallelujahHomeChurch/hhc-web-api --workflow release.yml --limit 3
gh run watch <exact-main-release-run> --repo HallelujahHomeChurch/hhc-web-api --interval 30 --exit-status
# Admin only after intended predecessor gates, with its exact head.
gh pr merge 230 --repo HallelujahHomeChurch/admin-fe --squash --match-head-commit <verified-head>
gh run watch <exact-main-release-run> --repo HallelujahHomeChurch/admin-fe --interval 30 --exit-status
```

Do not dispatch an extra release concurrently. If retry needed, rerun failed jobs of exact release only after diagnosis and authorization scope check; do not bypass failing scans/migration/smoke gates.

## Acceptance/readback

API: workflow checks exact immutable image and ready revision/resources, content-import image, extractor config; `SMOKE_MODE=forward ./scripts/smoke-release.sh` checks gateway Dapr `/health/ready`, `/api/home`, unauthenticated admin bulletin 401; public Home all five locales and stable video order, locations, site-layout ETag/schema and published home/about/privacy/terms page contract/cache. These are GET checks, not CMS writes. Re-read ready/image/release commit after CI, confirm OpenAPI pointer commit/image and immutable spec hash only after successful deploy. Never print protected response bodies or tokens.

Admin: after origin check, verify public `https://admin.alive.org.tw/` and `/content/bulletins` SPA fallback match new index/assets, OIDC redirect/guard, console/network errors, read-only permitted bulletin list/detail and issue review/diff rendering. Source-to-draft restore/save/publish are production data writes requiring concrete preview before execution. Device/offline mutation acceptance remains distinct from deployment smoke. Preserve prior index/immutable assets and all task worktrees until follow-up complete.

No live mutation, production data writes, auth secret read, role grant or manual deployment was performed for this preflight.
