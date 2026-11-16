# Bulletin product flow acceptance

Feature: https://github.com/HallelujahHomeChurch/hhc-planning/issues/8
Engineering: admin-fe #324, hhc-web-api #28, frontend-platform #236, api-gateway #284.
Coordinator: bulletin-product-flow-20261116. Planning revision: ca186f025d021c5e2cfe849c05cafcc3f20ada57.

## Product contract

The normal publisher submits one form with the PDF, issue number and date. Publication is selected by default; an explicit draft remains supported. A custom title is optional; without it the issue uses its date as the display title. The PDF's article titles remain source content. The page reports a single outcome and current availability of PDF, Traditional and Simplified reading. Internal receipts, job codes and recovery histories are not ordinary UI instructions.

The CMS owns durable stage continuation, staged metadata correction, retained healthy publications and deletion eligibility. Admin retains original accepted-request parameters for ambiguous replies, rather than inventing a fresh publication request. Children and other PDF editions retain their manual publication controls. Editing an already published issue uses a coordinated command instead of asking the administrator to unpublish and rebuild each channel.

Never-published working data can be deleted with background-work cancellation. Published history is retained; withdrawal stops availability but does not promise permanent deletion. Existing reader entitlement, notification deduplication and immutable renderers remain authoritative.

## Local evidence

- Admin final full suite: 159 files / 1751 tests passed after all consultant fixes, using two workers. Lint and production build passed (existing lint warnings and bundle size warning retained).
- SDK: test, lint, build, package contracts, packed artifacts and packed consumer builds passed. The initial validation used a packed candidate. Version 1.1.38 is now published by the normal tag workflow; Admin installs the exact registry version with its published integrity in pnpm-lock.yaml.
- Gateway: Go tests and race suite, vet, 18 route-generation tests, generated config check, OpenAPI lint and the image-backed bulletin route/auth fixture passed. The fixture checks both required scopes, exact path/method, private response headers and unchanged CAS/replay headers/body. OpenAPI has pre-existing catalog warnings.
- Browser mock: one form creates, uploads and reaches the single published outcome; no second publish action. Desktop and 390px checks performed. This proves UI integration only, not an LLM/provider or production release.
- CMS final source passed 4,895 Go race tests with 52 skips and no failures, plus vet/build, PostgreSQL, migrations and OpenAPI checks. CI identified the literal hexadecimal alphabet as a secret-scan false positive; an exact file/line exception passed full-history scanning and its negative control. This evidence is separate from browser mocks.

## Independent consultant rounds

Round 1, one independent read-only seat: found that broad automatic-mode UI suppression removed additional-edition publication, and pending metadata was locked despite an update-metadata recovery action. Both findings accepted. Regression tests first failed, then passed after restoring the actions. A delayed-current-read test also prevents clearing the pending command from aborting its own reconciliation.

Round 2, one fresh independent read-only seat: found missing whole-bulletin publication after choosing an explicit draft, missing feedback when local request persistence failed before attachment, and a deletion message that promised deletion after withdrawal despite retained publication history. All three findings accepted and fixed. Exact publication requests now include a current source token; request-storage failures preserve the form, and retained history is explained honestly.

Round 3, one fresh independent read-only seat: found publication could discard unsaved fields, and partial multi-edition saves could retain a stale canonical version. Added save-before-publish protection, preserved fields and successful versions, and made Retry repeat the save. Regression tests first failed, then passed.

Round 4, one fresh independent read-only seat: found an unconfirmed local request could promise background completion, and an empty title could report save success while discarding edits. Added a separate submitting message, leave/close protection and title validation preserving all inputs. Existing deterministic Simplified-title fallback remains supported.

Round 5, one fresh independent read-only seat: found create-then-upload failure discarded selected file/title, and pending replacement attachments were missing from leave protection. Preserve the created draft and form, replay the same ambiguous attachment without uploading bytes again, and include pending uploads in unconfirmed-request protection.

Round 6, targeted read-only follow-up by the round-5 consultant: confirmed both remaining findings resolved with no concrete residual gap within the reviewed scope. It did not execute tests or claim production acceptance. Desktop and 390px mobile screenshots show a clear outcome and channel destinations; final browser measurements were 390px viewport / 390px document width.

## Live baseline, before release

Read-only member checks of existing published issue 1747 on 2026-11-16:
- Traditional reader: rendered 226 paragraphs, image loaded, no visible error.
- Simplified reader: rendered 226 paragraphs, image loaded, title visibly Simplified, no visible error.
- Member PDF download completed through the public UI. The downloaded artifact parsed as a 20-page A4, 4,515,179-byte PDF, without encryption or embedded JavaScript. SHA-256: 081662f47a77372915ec5af2983e6d312a8d9144b25d307406094cb299b3452c.

This baseline does not validate the candidate's production upload, correction or deletion behavior. No live issue was created, changed, unpublished or deleted. The user's existing synthetic issue 990001 remains untouched.

## Delivery gates

Separate PR/CI in each repository; normal producer migration/release and Gateway route first, reviewed SDK registry release next, then exact Admin registry pin and release. No local production deployment. After release, verify deployed revisions and repeat download/bilingual reading, then use an explicitly scoped synthetic-data acceptance for upload/correction/cancel/delete. Preserve all task worktrees until the complete release and smoke checks pass.

## Reviewable changes

- CMS: https://github.com/HallelujahHomeChurch/hhc-web-api/pull/29
- Gateway: https://github.com/HallelujahHomeChurch/api-gateway/pull/285
- SDK: https://github.com/HallelujahHomeChurch/frontend-platform/pull/237

Admin now pins published registry version 1.1.38; no local tarball override is used. Its final CI and release remain required before production UI acceptance.

## Authorized release progress

The user explicitly authorized the reviewed dependency-ordered releases and a limited production-data acceptance: remove unpublished test 990001, create one clearly marked synthetic issue without notifications, verify its PDF and both readers, then withdraw it while retaining published history.

- CMS PR29 merged as febe929a695316f76323bf50089d70d6bbc5dc2f. Production Release 43829658118 succeeded; API revision hhc-web-api--0000332 and extractor report the same source revision.
- Gateway PR285 merged as 02f12786beb717919969e8db6d9d75e1e99034eb. Release 43829665055 initially stopped before updating the gateway while a private receiver was transitioning. The same read-only receiver preflight passed after CMS became ready. The unchanged failed job was rerun; attempt 2 succeeded, revision api-gateway--0000289. The previous healthy revision served during the stop; no safety check was relaxed.
- SDK PR237 merged as f40633e4980b729e746135e46b66f0bf7659cc35. Tag v1.1.38 points to that commit. Release packages 43834310062 passed all required checks and published the registry packages.
- Admin PR325 pins the real registry package; the new full validation passed 159 files / 1,751 tests, lint and production build before submission to CI. Production data acceptance has not yet run at this checkpoint.

## Production acceptance follow-up

All authorized releases completed: CMS #29 (`febe929a`), Gateway #285 (`02f12786`, normal release retry after receiver readiness settled), SDK #237 (`f40633e4`, published v1.1.38), Admin #325 (`190a95f3`). Required CI passed before each merge. Admin release run 43837257227 passed.

Live administrator UI successfully deleted never-published test 990001 and confirmed its removal from the list. One authorized synthetic issue 990002 was created with notifications disabled. Its first PDF used unsupported paper dimensions and lacked the privacy boundary anchor; a corrected replacement is undergoing diagnosis before claiming end-to-end acceptance. No published production issue was altered.

Live replacement revealed mutation receipts omit the current publication projection. Applying that receipt directly temporarily restored legacy controls, and leaving the successful request in pending storage incorrectly triggered recovery feedback. The follow-up retains a checking view until authoritative GET completes, retries failed reads, ignores older terminal snapshots, and clears only the confirmed request's pending packet. It also clears recovered feedback when a delayed success arrives after polling. No old outcome or command token is copied into the new version. Other mutation receipts use the same readback boundary.

One additional independent consultant seat confirmed both causes and identified two timing fixes during its bounded follow-up; both were applied. Validation: 159 suites / 1753 tests passed before final timing adjustments; final targeted detail suite 101 tests passed, including delayed receipt, delayed GET and GET failure. Build passed; lint has only the two pre-existing warnings. Full CI remains required before merge. Production PDF download and both online readers for the synthetic issue remain pending; do not treat release success as acceptance success.

## Live acceptance checkpoint after CMS #30 and Admin #326

Both follow-up releases passed: CMS #30 `cce1ebd7` (43847483820; API revision `hhc-web-api--0000333`, extractor at the same revision) and Admin #326 `44ed3398` (43845442441). A fresh replacement of the same synthetic issue then automatically completed PDF, Traditional and Simplified publication without manual publication or relaxed validation. The four-page downloaded PDF was 620,663 bytes; SHA-256 `2093c53b6d452ede9145e96336bda3105843745ac1a307e1e7c5f9f10fd45cf3`. Both readers rendered content and their image; 390px mobile readers used the readable layout with a 390px document width. Simplified content was checked against the Traditional source. Notifications remained disabled.

Three additional read-only consultant rounds reviewed upload receipt timing, retry-state projection and the strict native layout fallback. CMS keeps the exact original layout only when the unchanged native validator and persistence boundary both accept it; immutable renderer files were not changed.

Acceptance then exposed two further issues: background-created Simplified metadata caused a false unsaved-changes guard, and the paired PDF/online withdrawal left an already published Simplified reader available. Two independent read-only consultant rounds reviewed the field reconciliation and transaction/late-worker boundaries (eleven rounds total). Field reconciliation now preserves only actual local edits; the paired withdrawal explicitly includes both online languages. Regression coverage includes clear/edited titles, edited issue number, untouched date and subtitle updates, target-audit rollback including PDF state, and a claimed Simplified worker arriving after withdrawal.

The test issue was fully withdrawn through existing authorized controls while these last fixes await required CI and release; both reader URLs reject reading, and the PDF listing no longer contains 990002. Published history is retained. This checkpoint does not claim the final paired-withdrawal implementation has passed production acceptance yet.


## Final functional production acceptance

CMS #31 merged `9b0fb866a0d142f5c941089007fde0482baa339d`; Production Release 43854479009 succeeded, API revision `hhc-web-api--0000334`, with API/extractor at the same release. Admin #327 merged `0d911b493af40303c3782eb32fe5511c6659c75f`; Production Release 43857364586 succeeded. All required PR checks passed before merge.

The same authorized issue 990002 was uploaded again with automatic publication and notifications disabled. It completed all three outputs without manual publication. Immediately after confirmed upload, navigation to the list succeeded without a false unsaved warning; returning showed continuing server progress. After publication, the Save button remained disabled until a real local title edit. That edit triggered the leave guard; restoring the original value allowed leaving again. No title edit was saved.

- Actual final PDF download: four readable pages, 625,655 bytes, SHA-256 `132728b76c4ced6b4c1ef1e873ed8ebe03692da8d8fcb528ff08f06e268b74e8`.
- Traditional and Simplified readers: 43 paragraphs and a loaded image each; Simplified title/body conversion verified. Both mobile readable layouts and Admin measured 390px viewport / 390px document width.
- A single paired withdrawal confirmation (both languages selected by default) removed PDF, Traditional and Simplified availability. Both reader URLs then refused reading, and the PDF list omitted 990002 while retaining 1747. The test record remains as published history. 990001 remained absent.
- Visual inspection of the confirmation found a checkbox inheriting text-field dimensions. Reusing the existing `content-checkbox` markup fixes this last presentation issue; it does not change the verified withdrawal behavior. Its normal CI/release and deployed visual readback remain required at this checkpoint.


## Final CI interaction follow-up

Admin #328 CI 43860431847 rejected an existing recovery-panel test: its synchronous synthetic click entered the evidence-changed state. The unmodified full local suite (1,760 tests) and a temporary 202-case stress run passed, so the original cause is unconfirmed. A twelfth independent read-only consultant review identified a possible passive-effect/click timing race, but did not establish a production fault. The panel tests now await user-event clicks, matching the recovery component's existing tests; the three-read/one-write expectations remain, and the unchanged-evidence case explicitly rejects the warning. No production cancellation guard or timeout was relaxed; temporary diagnostics were removed. Required CI must pass before merge.
