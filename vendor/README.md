# Local service preview clients

These tarballs are generated from the isolated `frontend-platform` admin-service-20261005/frontend-platform
worktree using `pnpm --filter @hallelujahhomechurch/account-client build`,
`pnpm --filter @hallelujahhomechurch/operations-client generate` and `build`,
then `pnpm pack` in each package. They allow a reproducible feature preview
without publishing a shared package or affecting existing releases.

The Account package is the current 1.0.32 workspace dependency; its implementation
is unchanged by this feature. Replace both local references with the reviewed
registry release during the later deployment PR sequence, regenerate the lock,
and rerun the full Admin tests before merging that deployment change.

The Operations preview archive is `operations-client-workflow-preview.tgz`.
