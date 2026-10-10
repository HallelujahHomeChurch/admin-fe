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
