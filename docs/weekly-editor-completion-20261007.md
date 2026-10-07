# Weekly editor completion

Scope: all semantic components, not a Welcome-only or issue-1741-only patch.

## Remaining work and verification

- [ ] Unified semantic editing: cover paragraph / worship song / Work item / question / verse; body heading, credits, paragraphs; hymn sections as multiline text; summary and notice/prayer items. Preserve block/sentence identities and inline roles. Test round trips, editing, insertion, read-only state, undo, comparison.
- [ ] Actionable review: deduplicate issues, show component and source pages, locate editing, distinguish saved-but-unvalidated preview from unsaved content. Preserve hard validation and explicit human review.
- [ ] Sticky chrome: opaque header, status actions and tab spacing; no source content visible through gaps while scrolling. Verify narrow and wide layouts.
- [ ] Conversion recovery: full verified Wingdings numbering, known fixed-text variation explicitly reviewed, bounded exception-only LLM classification with partial failure, duplicate review issues removed.
- [ ] Source pagination: fit variable cover text by compacting spacing before reducing typography; never silently add cover pages, drop text, or move content from another PDF page. Regress 1739, 1740, 1741.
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
