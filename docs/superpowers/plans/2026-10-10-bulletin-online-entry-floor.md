# Online entry starts at issue 1739

Hide the online-editor entry before issue 1739, matching the approved API policy.
Keep PDF upload/publish/download behavior and private-history deletion protections
unchanged. Historical state lookup remains necessary for those protections.

- [x] RED/GREEN entry tests for 1738, 1739 and an unnumbered issue; maintain the
  existing style/history/metadata positive test on a supported issue.
- [x] Add only the issue-number condition to the existing entry.
- [ ] Full tests, lint/build, release policy; one whole-branch review and normal
  PR/required CI/CI-CD/live smoke. No new archive interface or data deletion.

## Verification

The unsupported/unnumbered cases failed before the entry guard; all 30 connected
tests passed after it. The first full run had three unrelated failures during
heavy local test contention. Those three passed unchanged in isolation. The quiet
full run passed all 1,119 tests in 109 files with the unchanged five-second limit
(`/tmp/bulletin-online-entry-floor-full-quiet-20261010.log`). Lint, production
build, cache/concurrency/release policies and diff checks passed. Independent
whole-branch review, required remote CI and release/live smoke remain gates.
