# Bulletin editor experience implementation plan

**Goal:** Apply the user-approved PDF/header corrections and content-first online editing design, with truthful public status and server-enforced publication eligibility.
**Architecture:** CMS retains separate availability and current-source evidence. Public availability does not grant new publication authority. Admin uses a compact public badge and contextual update feedback; the editor keeps one content workspace, optional preview/source comparison, and contextual recovery.
**Tech stack:** Existing React/TypeScript UI, published SDK 1.1.38, Go/PostgreSQL. No new service, dependency or renderer change.
**Spec:** User-approved design in this chat: three general PDF editions visible; only children collapsed; save/publish in header; no three-destination panel; online content/outline first, optional evidence/preview, one relevant exception; published existing issues cannot be recast as unpublished drafts.

## Constraints and review focus
- Preserve actual drafts, metadata corrections, partial publications, worker fencing, stored unsaved edits, comparison, review and authorization.
- A historical failed/superseded job is not evidence of a current user-requested update.
- Existing publication with no new source cannot gain publish authority from freshness comparison alone. An explicitly withdrawn edition can be restored while other editions remain public.
- Real new draft attached over an existing publication remains explicitly publishable as an update.
- Do not mutate real published content during acceptance; reuse the authorized synthetic issue for upload acceptance with notifications disabled and withdraw afterward.
- Keep private content and identifiers outside public source/test artifacts; use synthetic fixtures.

## Tasks
- [x] CMS: regression cases for existing public projections with stale/missing checksum evidence, historical superseded derived work, new draft source, active automatic update, withdrawal and first publish. Reject spurious publish at the transaction boundary. Retain currentness evidence independently.
- [x] PDF UI: small badge in header, header action, no destination panel; general locales always visible, children disclosure only. Regress old-server outcome and dirty/pending request controls.
- [x] Online editor: content/outline default, language navigation, preview/source on demand; one primary action; remove duplicate overview/journey/conversion presentation while preserving task-specific review, comparison and recovery behavior. Regress read-only, draft, published, unsaved edits, historical-job and genuine-error states.
- [x] Validate required Go/DB and full Admin suites, lint/build; inspect desktop/mobile mock layouts with synthetic fixtures and complete an edit/preview/return exercise.
- [x] One independent consultant per review round; address evidence-backed findings before release. Do not equate CI or review count with usability acceptance.
- [ ] Authorized normal CI/release, then read-only existing-issue acceptance and synthetic upload/withdrawal acceptance. Record all limitations and keep worktrees until verified.

## Ownership / provenance
Current Ray-authorized Codex coordinator and implementer on macOS. Planning cfde666a26abbb8d0cfef58a0f98d95d92531429; Feature BUL-02 / Project 待驗收. Start Admin a0fdecc4e6e4c97062d2455c3bed4d1f21c5b51f; CMS 9b0fb866a0d142f5c941089007fde0482baa339d. Separate native managed worktrees, no unrelated checkout changes.

## Source acceptance evidence
- CMS: `go test -race ./...`, `go vet ./...`, `go build ./...` passed after installing the pinned conversion dependency; disposable PostgreSQL race regressions matching product/publication/metadata/withdrawal passed. No production data was used.
- Admin: 159 test files / 1,766 tests passed; targeted editor suite passed again after contextual feedback consolidation. Lint and build passed (existing unrelated lint warnings and bundle-size advisory retained).
- Local browser: uploaded a synthetic PDF with automatic publication enabled, opened the resulting content workspace, edited an article title, exercised dirty-navigation protection, saved/published the correction, and checked source comparison. This mock exercise does not establish real extraction or public availability.
- Desktop and 390px mobile inspection: three general PDF editions, children disclosure, compact status, content/outline, source comparison, mobile outline drawer and More menu. Menu stays within viewport and scrolls internally. Screenshots are local acceptance artifacts, not private content in this repository.
- Independent consultant round 1 found lost stale-source Simplified regeneration and historical/current content mismatch. Both fixed with integration regressions; round 2 confirmed the source fixes and reviewed mobile screenshots. Review did not execute tests or establish live acceptance.
- More-menu recovery actions retain their mounted reconciliation state while rendering new-operation entries inside the menu; pending operation feedback remains visible outside it.
- Live release/acceptance is still pending. Reuse only the already-authorized synthetic bulletin; existing published issues are read-only.

## Final boundary checks
- A final consultant pass found that generic polling feedback could suppress a confirmed metadata error. Deduplication now applies only to preparing; a 15-minute polling-expiry regression retains the actionable metadata error and link.
- Full CMS CI caught the existing partial-withdrawal restoration scenario. Explicitly withdrawn editions retain publication eligibility while stale history alone does not grant it. Keep the existing end-to-end Simplified restoration assertions unchanged and rerun them with the new eligibility regressions.
