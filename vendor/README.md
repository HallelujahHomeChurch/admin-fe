# Local service preview client

`operations-client-workflow-preview.tgz` is generated from the integrated
`admin-service-20261005/frontend-platform` worktree by running the Operations
client generate, build, and pack scripts. It includes current main contracts
alongside the service roster contract. Account uses the normal registry package;
there is no global Account override.

Before production deployment, publish the reviewed frontend-platform release,
replace the Operations tarball dependency with that registry version, regenerate
the lockfile, and rerun Admin verification. The archive is a reproducible review
artifact, not a published package.
