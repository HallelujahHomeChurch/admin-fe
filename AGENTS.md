# Repository Instructions

## Delivery Policy

- Treat `main` as the production branch. Do not commit or push directly to `main`.
- Create a focused branch for every task and submit changes through a pull request.
- CI must pass before merge. Do not bypass, ignore, or merge around a failing required check.
- Keep changes small and reviewable, and use squash merge unless the repository explicitly requires another strategy.
- For deployable applications and services, a merge to `main` is the release boundary: build an immutable artifact, deploy it through CI/CD, then verify health and the production route.
- Never deploy an unmerged local commit or replace the CI/CD path with an ad hoc production command.
- If deployment fails, preserve the last healthy revision, report the failure, and use the repository rollback path.

## Architecture and local verification

- React/Vite administration UI for IAM and CMS/Operations workflows. Owning APIs enforce permissions and business state; the UI must not treat a visible control or mock session as authorization.
- `src/auth` owns session integration, `src/pages` contains workspaces, `src/components` shared UI (including reusable page archetypes in `src/components/patterns/`), and `src/lib` typed adapters/helpers; reuse versioned Account, CMS, Operations and domain-specific Donation clients/UI instead of duplicating their wire contracts.
- For any new page or visual/layout change, follow [DESIGN.md](DESIGN.md) and [docs/ui-patterns.md](docs/ui-patterns.md): compose `@hallelujahhomechurch/ui` primitives inside `src/components/patterns/`, use semantic `--admin-*` / `--hhc-*` tokens from `src/styles/admin-tokens.css` (never raw hex colors or heavy card drop shadows), and do not add new ad-hoc layout classes to `src/index.css`.
- Read [README.md](README.md), [package.json](package.json), [vite.config.ts](vite.config.ts) and [.github/workflows/ci.yml](.github/workflows/ci.yml). Use manifest Node/pnpm versions and `corepack pnpm install --frozen-lockfile` with authorized GitHub Packages access via NODE_AUTH_TOKEN; never obtain or print a token implicitly.
- `corepack pnpm dev:mock` serves 127.0.0.1:5175. Real `corepack pnpm dev` needs Account API at 127.0.0.1:8080 and the task's CMS/Operations/Asset services. Run `corepack pnpm test:run`, `corepack pnpm lint`, `corepack pnpm build`; test:run includes both jsdom and approved pure Node suites. CI additionally owns policy/Bicep/security validation.
- Preserve explicit draft/publish and private-media access boundaries. Donation Sandbox flags and real bank/provider operations require separate authorization; a UI build or mock does not enable them.

The commands above are source-defined entrypoints, not a record of successful execution. Report installation, local tests, Linux startup, CI and live acceptance separately.

## Multi-repository Codex tasks

Read the checked-out `hhc-planning/AGENTS.md` and
`hhc-planning/docs/cloud-environments.md` first and record its revision.
Sibling repositories do not inherit it automatically. This repository owns its
setup/tests; use the task’s smallest runtime set and preserve active writers in
isolated worktrees. Follow explicit review/merge/deployment authority. Pure human
documentation uses lightweight checks; source, workflow/configuration, executable
skills and mixed changes retain full verification.

If no sibling planning checkout exists, use the [single-repository fallback](https://github.com/HallelujahHomeChurch/hhc-planning/blob/73ee1af2a1ff828d72421a73626f45ff4ce04a6f/docs/cloud-environments.md#single-repository-checkout)
to read the same entry documents through authorized GitHub access at the task’s
immutable planning revision. Record that revision; report the exact inaccessible
target/error without expanding permissions or copying private text here.
