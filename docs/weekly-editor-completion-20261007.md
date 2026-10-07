# Weekly editor completion

Scope: all semantic components, not a Welcome-only or issue-1741-only patch.

## Remaining work and verification

- [x] Unified semantic editing: cover paragraph / worship song / Work item / question / verse; body heading, credits, paragraphs; hymn sections as multiline text; summary and notice/prayer items. Preserve block/sentence identities and inline roles. Test round trips, editing, insertion, read-only state, undo, comparison.
- [x] Actionable review: deduplicate issues, show component and source pages, locate editing, distinguish saved-but-unvalidated preview from unsaved content. Preserve hard validation and explicit human review.
- [x] Sticky chrome: browser-verified opaque header, status actions and tab spacing at desktop and 768px; no source content visible through gaps while scrolling. Header action wrapping also verified at 390px with no horizontal overflow.
- [ ] Conversion acceptance: recovery code includes verified Wingdings numbering, explicitly reviewed fixed-text variation, bounded optional LLM classification and deduplicated issues. Actual 1741 still requires font-role and section review; geometry success is not publication readiness.
- [x] Source pagination: fit variable cover text by compacting spacing before reducing typography; never silently add cover pages, drop text, or move content from another PDF page. Regress 1739, 1740, 1741.
- [ ] Traditional-only editing, derived Simplified, save/retry/compare/publication gates: full repository tests and builds, then review. Production release and human content acceptance are separate gates.

## Decisions

- Reuse installed Tiptap and existing shared controls; no new editor dependency.
- Preserve original semantic block IDs inside grouped editing; grouping the UI does not flatten the stored document.
- The known church mission word-order variant requires explicit human acceptance; never silently certify source equivalence.
- Do not publish the real issue or confirm human review automatically.

## Progress

- Existing isolated branches retained in Admin, API and frontend-platform.
- Admin full suite: 908 passed (96 files). Latest paste/semantic tests: 12 passed. Build and lint passed before shared V3 package update; rerun with packed package pending.
- V3 Docker composition suite: 35 passed, including real overflow rejection, whitespace ink bounds, contributors, back panels and source-page correspondence.
- Actual private sources: 1741 24 pages, 1740 16 pages, 1739 12 pages; all have zero overflow with V3. This is geometry evidence, not human content acceptance.
- Native Simplified conversion/composition proof passes with V3. API full race suite and platform full test/build/lint/package contracts pass. Packed consumer builds pass.
- V1/V2 artifact hashes remain unchanged. Ruling: V3 is a new immutable compiler using frozen V1/V2 templates; old failing drafts get V3 through re-extraction/comparison, not a silent renderer rewrite. Cost: one explicit re-extraction for existing drafts.
- Fresh whole-change read-only reviewer dispatched. Browser TaskSpace 60 remains delegated to the user; sticky-scroll visual acceptance is pending Return to agent.
- Final review: fixed delete/undo/redo identity and paragraph-style loss using trusted editor history; regression observed failing then passing. Fixed locate to scroll the selected paragraph and move its text selection; regression observed failing then passing. No deferred minor findings. Browser acceptance, production readiness and real-content review remain explicit unverified gates, not waived findings.
- Admin final suite: 911 tests in 96 files pass; final targeted editor tests 27 pass after helper extraction, lint and build pass. Shared runtime PR #98 is pending CI. Website 739 tests pass with one expected exact-registry-pin guard failing while local tarballs are installed; restore published package pins before release.
- Release sequence: platform 1.0.40 package/runtime, then Admin and hhc-web consumer support, then API extractor. Local tarball dependencies must be replaced by published exact versions before consumer commits.
- Platform PR #98 passed CI and merged as 2fe6e4c; release tag v1.0.40 pushed. API PR #155 and Admin PR #187 pending CI. Local extractor isolation test passed (962 readiness probes; 1CPU/2GiB; peak 489676800 bytes). Website final local suite 740 passed; registry-resolved lockfiles remain gated on package publication.
- Platform 1.0.40 release succeeded. Both consumers now resolve published registry packages, not local tarballs. API #155 and Admin #187 initial CI passed; follow-up dependency/parser changes require fresh CI.
- Actual 1741 exposed a false hard failure: excluded footer QR positions changed. V3 extraction now requires only the visible logo, not omitted contact/QR content; unknown images remain reviewable. New regression passes, and 1741 again composes to 24 pages with zero overflow. Unknown font names (including `Undefined`), inferred heading geometry and semantic kinds remain explicit review gates; they were not automatically waived.
- User approved the renderer release pin update; `BULLETIN_RENDERER_IMAGE` was set and read back as `ghcr.io/hallelujahhomechurch/hhc-bulletin-renderer@sha256:59a1512211dd07b38a215eabbae38e31f22fb986b688d0b423c1853903dce0a9`. No bulletin was published or human review accepted.
- Unbounded concurrent registry test runs hit timeouts under local resource contention; discarded as failed runs. Re-running with one worker per repository before making a passing claim.
- Published-package website verification: 740 tests pass, production build passes, lint has zero errors and one unrelated existing Next.js navigation warning. Consumer PR #157 opened; not merged.
- Admin published-package run currently has six App integration timeouts. Isolated bulletin-only routing and page-title checks pass; the recurring Web Push scenario still exceeds its 5-second limit. Longer-timeout diagnostic is not a replacement for the default required CI gate. Do not report this suite as passing until resolved.
- Subsequent default-timeout App run passed all 101 tests (20.19s); the other 95 test files passed. All three PRs passed remote CI. Browser control recovered; verified grouped Welcome editing, body paragraph controls and opaque sticky scroll masks. A shared mobile header `display:flex` override squeezed the title; one scoped grid override fixes it without changing shared pages. Responsive editor regression: 21 tests, lint and build pass. Real 1741 content approval remains separate.
