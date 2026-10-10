# Bulletin correction rules — operator view

Continue task 4 of the approved confirmed-learning plan. Keep the existing
three-pane issue-first editor and house components; no new canvas or independent
Simplified editor.

1. Reuse the published Website SDK's three private rule operations through CmsApi.
   Add faithful local mocks for cursor reads, CAS controls and audit history.
2. Add a compact `Conversion rules` dialog beside the existing bulletin tools.
   List title, speaker, known section type, status and independent issue count.
   Detail shows immutable source issue/revision/page links and version history.
   Write permission controls explicit disable/restore; pending or conflicting rules
   cannot be enabled. Do not mutate bulletin content or publication.
3. Abort stale reads on close/selection changes. Serialize mutations and keep the
   dialog open while a control is pending. A 412 requires explicit reload, never a
   replay of the previous choice. Empty/loading/failure states remain actionable.
4. Improve remaining issue guidance using source/title/font context, without
   concealing unknown judgments or treating warning acceptance as learning.
5. RED/GREEN operation, permission, cursor, abort, conflict and mock regressions;
   full tests/lint/build/policy, one whole-branch review and visual QA at wide/narrow
   light/dark sizes. Publish only after SDK/API/Gateway releases pass; normal PR,
   required CI, release and live smoke. No production content changes here.

Temporary packed SDK is local verification only; replace it with the published
version before commit/CI/release. Existing shared settings changes arrive by rebase
after their own independent delivery gate.

## Verification ledger

The one whole-branch review found a stale cursor on reopen after a first-page
failure. The new regression failed before clearing the cursor and passes after
the one-line fix. Related rule/detail/guidance/mock tests pass (57 tests); the full
unchanged five-second suite passes (111 files, 1134 tests). Lint, production build,
cache/concurrency/release policy and diff checks pass. Shared-settings integration
preserves the existing navigation guard and blocks navigation during rule writes.
The isolated mock was checked at narrow width; no horizontal dialog overflow
remains. Browser screenshots timed out, so pixel/physical-device acceptance is
not claimed.

After the approved issue-floor PR #221, this branch was rebased onto its merged
main without changing reviewed rule logic. Registry SDK 1.0.60 is now published
from the exact approved tag/merge commit; package and lockfile use that version,
not either temporary local tarball. Fresh final verification passes all 111 files
and 1,137 tests, lint, production build, cache/concurrency/release policies and
diff checks. Required remote CI and live delivery remain separate gates.
