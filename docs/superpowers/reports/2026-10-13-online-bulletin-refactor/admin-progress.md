# Admin Tasks 1 and 3 candidate

2026-10-13. Authorized implementation only; no merge, release, deployment, package or production changes.

Baseline: freshly fetched origin/main `6abde58`; isolated branch `refactor/online-bulletin-admin-20261013`. The baseline moved from the design's `b815519` only for recording-cover work. Bulletin findings still exist; caller inventory was repeated before edits.

Plan sources: workspace `docs/superpowers/specs/2026-10-13-online-bulletin-refactor-design.md`, `docs/superpowers/plans/2026-10-13-online-bulletin-refactor.md`, and all four adjacent review reports including rereviews. Those central files are local planning inputs, not committed by this repository. Repository AGENTS, README and workflows were read.

## Scope and ownership

- Task 1 (`9f2a5fb`): full `rg 'splitSentence|mergeSentence' src scripts` found only definitions and their obsolete unit case. Removed both exports and only that case. Existing rich-text conversion and StructuredComponentForm tests untouched.
- Task 3: `resolveReviewIssue` centralizes matching and inferred component ID; `reviewIssueLocation` retains immutable source-page resolution. ReviewIssueList passes current unsaved components for locate/content and the immutable document separately for PDF pages. Deleted editable blocks never gain stale editor links from source evidence.
- `withoutSource` uses the exact existing JSON stringify replacer/parse. `editableComponents` delegates for save/recovery/merge; ThreeWayCompare delegates for initial manual choices. Existing null, stable IDs, array order, sourceLabel and typography remain. Only `source` keys are stripped. No mutation of input; this remains JSON-domain-only.
- Callers traced: OnlineBulletinEditorPage saved-state/apply/recovery/draft-save and source-location paths; compareRecoveredComponents/mergeRecoveredComponents; ReviewIssueList and ThreeWayCompare. No wire, version, recovery, auth, CSS, package, lockfile or renderer changes.

## Candidate verification

- Frozen pnpm install succeeded; unchanged lockfile. Offline install first lacked a cached private tarball; authenticated frozen install completed without printing credentials.
- Task 1 targeted suites: 3 files, 18 tests passed.
- New Task 3 helper assertions first failed for missing resolveReviewIssue and withoutSource (2 failed/4 passed); confirmed meaningful red before implementation.
- First new manual-comparison test fixture accidentally reused a sentence ID in two blocks; duplicate-anchor guard correctly prevented Apply. Fixed the fixture to unique stable IDs; production duplicate guard unchanged.
- Typecheck caught readonly provenance assignment in two new fixtures. Corrected fixture construction; candidate `pnpm build` then passed.
- `pnpm lint` passed; `pnpm build` passed (existing large chunk advisory).
- `scripts/test-ci-concurrency.sh`, `scripts/test-pnpm-cache-policy.sh`, `scripts/test-release-policy.sh` passed.
- `az bicep build --file infra/main.bicep --stdout` passed; local compile only, no resource change.
- Full/targeted final tests and pinned Trivy scan: receipts to be appended when complete. Initial overlapping default-fanout runs caused existing 5-second UI timeouts under host load; cancelled full fanout and reran bounded workers. Those runs are not passing evidence.

## Open gates

Independent candidate reviewer and finding dispositions, fresh required PR CI, final test/scan receipts, and browser evidence remain pending. No authenticated live editor, physical-device or production mutation acceptance was attempted. Worktree remains for unmerged follow-up.

## Independent review and verification follow-up

Independent reviewer report: [admin-independent-review.md](admin-independent-review.md). Source findings Critical/Important/Minor = 0. Reviewer correctly left test, CI and browser gates open; no code fix requested.

- Focused final run: 3 files passed (38 tests); OnlineBulletinEditorPage had 3 failures (two 5s timeouts and missing Simplified preview). Unchanged editor file subsequently reran with `pnpm exec vitest run --maxWorkers=1 src/pages/bulletins/OnlineBulletinEditorPage.test.tsx`: **47/47 passed**, 20.88s. No timeout/assertion relaxation. Thus all 85 targeted cases passed across this run and the isolated rerun.
- Pinned CI Trivy image completed: `pnpm-lock.yaml`, zero HIGH/CRITICAL fixed vulnerabilities. Same command/options as CI, no dependencies changed.
- Earlier serial full log stopped at startup and session no longer existed when resumed; not counted as pass. Verified no stale task test process before starting one fresh full serial run. Final full result pending below.
- Static review is accepted; runtime/CI and browser/live gates remain independent. No merge or release authorized.

## PR and required CI receipt

PR: https://github.com/HallelujahHomeChurch/admin-fe/pull/230

Reviewed code is unchanged from `ca77cbb`; evidence head `d8a227f` passed required `verify` in run https://github.com/HallelujahHomeChurch/admin-fe/actions/runs/38372731053 (job 115213456519).

Fresh CI evidence: **115 test files / 1196 tests passed**, 316.44s; lint 0 warnings/errors; build, frozen install, CI-pinned vulnerability scan, all three policy scripts and Bicep compile succeeded. This is candidate CI evidence, not the historical design baseline. The documentation-only receipt successor must also pass its own required check.

Local serial full run had one existing App restricted-schedule case reach 5135ms against the unchanged 5000ms timeout; the complete identical candidate suite passed in CI. Local run remains recorded separately rather than called green. Editor isolated rerun was 47/47 passed as above. No timeout was relaxed or test bypassed.

Independent source review C/I/M remains 0. No Admin contract/package/container runtime changes require new compatibility fixtures. Authenticated browser/editor, physical devices, production revision/live route/mutation acceptance remain unverified; no deployment or production-readiness claim. PR stays open and worktree retained under explicit no-merge/no-release authorization.

Local serial completion: 114 files passed / 1 failed; 1195 tests passed / 1 failed (582.36s). Only failure was the App schedule timeout above. Exact single-case rerun with unchanged 5s timeout passed in 2.81s test time (`pnpm exec vitest run --maxWorkers=1 src/App.test.tsx -t 'preserves restricted schedule users without loading or changing them'`); 100 other App cases were deliberately not selected, so this is a targeted retry receipt, not an additional full-suite pass. The full candidate-suite pass remains the CI run linked above.
