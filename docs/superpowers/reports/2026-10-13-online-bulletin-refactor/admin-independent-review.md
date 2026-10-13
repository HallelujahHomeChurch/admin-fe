# Independent Admin batch A review — Tasks 1 and 3

Date: 2026-10-13. Candidate: `a3558efec37caefe678c45a7d626986e38cc2d58`, isolated `admin-fe` task worktree; baseline `origin/main` is the branch's fetched baseline. Read-only product review using the ponytail-review skill. No production, package, release, merge or source edits.

What this change does: It removes two unused sentence helpers and centralizes the existing review-anchor matching and JSON source stripping. Editable draft navigation continues to use current components, while PDF evidence continues to use the separate immutable document.

## Review scope and evidence

Read the central design, plan, review summary and all three initial/re-review reports; workspace and repository instructions/README; actual helpers, ReviewIssueList, ThreeWayCompare, and connected OnlineBulletinEditorPage paths. Searched every caller of removed helpers and changed helpers across `src` and `scripts`. Read added tests and preserved recovery, evidence, rich-text insertion and undo/redo coverage.

- `online-content.ts:17–28`: the resolver uses the same conjunction of optional component/block/sentence anchors and the same unambiguous inferred component ID as before. Explicit unknown component IDs remain explicit but cannot create a valid editor link without a component. Missing provenance does not invent a PDF page.
- `ReviewIssueList.tsx:9,18–22`: editable components and document evidence remain separate. `OnlineBulletinEditorPage.tsx:284` passes unsaved `content` and the historical/source/local document independently. The deletion regression demonstrates an absent editor destination with retained PDF page 7.
- `online-content.ts:30–41`: issue, series, locale, source checksum, page count, exact anchor/text and duplicate-evidence bindings in `withSourceEvidence` are unchanged. Its result remains display-only.
- `online-content.ts:45–50` and `ThreeWayCompare.tsx:83`: the stringify replacer/parse is byte-for-byte the same operation previously duplicated. Its callers are JSON component arrays, block/component/order values, or null, not arbitrary undefined/cyclic values. Stable IDs, array ordering, typography, null and sourceLabel preservation and input nonmutation have explicit tests.
- `OnlineBulletinEditorPage.tsx:96,107,144,261`: saved-state, replacement, recovery and draft API serialization retain the same editableComponents boundary. Comparison choice/recovery ownership, validation, CAS versions and publish/confirmation policy are unchanged.
- `rg 'splitSentence|mergeSentence' src scripts` returns no current matches. The removed unit test was specific to those dead helpers. Current Tiptap paragraph insertion and StructuredComponentForm delete/undo/redo tests remain.

## Findings and disposition

Critical code findings: **0**. Important code findings: **0**. Minor code findings: **0**. No fix requested for Tasks 1/3 source. Code review passes within this scope; this does not establish completed candidate validation.

| Gate | Observed evidence | Disposition |
| --- | --- | --- |
| Targeted final candidate tests | `/tmp/admin-targeted-final.log` ends with 1 failed / 3 passed files, 3 failed / 82 passed tests. Two editor cases hit 5000 ms timeouts; the Simplified readonly preview case could not find its link. | OPEN. Do not count as pass or infer harmless host contention solely from symptoms. A clean bounded rerun and investigation if failures repeat are required. |
| Full candidate tests | `/tmp/admin-full-tests-serial.log` contained only test startup at review time. | OPEN; no final receipt yet. |
| Lint/build/policy/security | Owning progress report records lint/build, policy scripts and Bicep compilation; pinned security result pending there. | Not independently rerun; attach exact final receipts. |
| Required PR CI | No candidate CI proof supplied to this review. | OPEN; no bypass. |
| Browser/live/device acceptance | No authenticated editor/browser/device receipt reviewed. | OPEN where applicable; no production acceptance claim. |

Verdict: source review passes. Finish the listed candidate verification gates before declaring the batch accepted or CI green.

## Additional requested Web fixture precondition review

Reviewed `hhc-web/scripts/bulletin-refactor-browser-fixture.mjs`, actual `readerFixture`, stage/commit logic, and OfflineContentPage. This is a useful **Task 4 synthetic component fixture entry**, not a full application upgrade/rollback harness. It binds only `127.0.0.1:7143`, writes its entry to a temporary directory, has no production route, imports actual offline/list code, and labels its synthetic account and absent SW. `stageOfflineSave` calls verifyReaderAccess and verifies real fetched asset SHA-256; commit uses the actual epoch/lock transaction. Fixed receipt times and original lock operation are appropriate. The test-only flag define does not change a production feature gate.

**F1 — Important acceptance-precondition gap, not a product defect.** At reviewed state, the script builds fixtures from whichever candidate `source` argument is selected and does not itself persist or compare a pinned baseline fixture manifest. Its manifest omits explicit renderer/template version and build/package/browser identities. A caller could accidentally compare different fixture or dependency bytes and still receive a plausible memory result. Smallest fix: capture a baseline seed/manifest with explicit supported version/locale identities, commits/lock integrity/browser identity; assert candidate fixture/resource manifest equality before measurement. This can live in the measurement driver/receipts rather than adding product code. Disposition: OPEN pending those companion artifacts; do not mark Task 4 memory acceptance complete from entry existence alone.

The requested N=1/5/20, three fresh-profile trials, cold/fourth warm mount, fixed two-GC/two-frame procedure, ten-cycle snapshots and list/React retaining-path analysis are not implemented by this entry. That is acceptable division of responsibility only if the driver executes and records them. Retained ownership and backing-store evidence remain mandatory; total heap alone cannot close the gate.

For Task 7b/8/9, this entry cannot prove normal app/SW upgrade behavior, reader rendering, offline navigation, mutation/dedupe, or dirty-note recovery: it mounts only OfflineContentPage and declares no SW. Keep those gates separately open; do not stretch Task 4 component profiling into rollback/member/backend acceptance.

Not checked: no heavy test rerun, CI query, browser profiling, production or physical-device operations performed by this reviewer.
Risk: outstanding receipts remain unverified; static review and synthetic component execution cannot substitute for required CI or live/device acceptance.
