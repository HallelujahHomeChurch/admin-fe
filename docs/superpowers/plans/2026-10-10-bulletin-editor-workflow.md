# Bulletin editor workflow implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the existing structured editor navigable by editorial meaning and unresolved checks.

**Architecture:** Keep component IDs and existing forms/preview. Group navigation at presentation only; select the initial workspace once per edition/draft arrival, never on subsequent polling or save. Reuse the existing issue evidence and locator.

**Tech Stack:** TypeScript, React, published HHC UI, Vitest/Testing Library.

**Spec:** `docs/superpowers/specs/2026-10-10-bulletin-editor-workflow.md`.

## Global Constraints

- No API mutations on entry, automatic review acceptance, publication, new dependencies or document schema changes.
- Preserve recovery, comparisons, source/anchor identity and read-only/Hans behavior.
- Retain incumbent styles and responsive drawer/preview topology.

## Review Focus

- Mixed component order must remain unchanged within each editorial group.
- Empty/missing titles need a human fallback, not an ID or invented title.
- A confirmed revision with retained findings is not pending review.
- Polling must not reopen review after the operator deliberately selected editing.
- Initial issue without a content locator must not manufacture evidence.

### Task 1: Four-group content rail

**Files:** `ComponentTree.tsx`, new `ComponentTree.test.tsx`, `online-copy.ts`, `online-editor.css`.
**Interfaces:** consumes existing `components`, `sourceDocument`, `selected`, `onSelect`; no payload changes.

- [x] Write tests for four human-labelled groups, article titles, empty-title fallback, preserved source IDs and source-page context.
- [x] Observe RED, then render grouped disclosures with existing shared Buttons, selected group open and no global index numbers.
- [x] Run component tests GREEN. Commit with the cohesive workflow slice.

### Task 2: Issue-first initial workspace and aligned proof

**Files:** `OnlineBulletinEditorPage.tsx`, `OnlineBulletinEditorPage.test.tsx`.
**Interfaces:** existing `replace(OnlineBulletinState)` initializes mode/selection once; subsequent refresh preserves operator mode.

- [x] Write tests: pending check selects review and source page; confirmed/no-check selects editing; deliberate edit remains after polling refresh; unlocated check does not invent a location.
- [x] Observe RED, then initialize once when the first local draft arrives and reset only on edition change.
- [x] Run editor tests GREEN. Commit with the cohesive workflow slice.

### Task 3: Contextual check recovery

**Files:** `ReviewIssueList.tsx`, `ReviewIssueList.test.tsx`, `online-copy.ts`, `online-editor.css`.
**Interfaces:** same issue list/evidence/accept callbacks; specific guidance adds no new acceptance rights.

- [x] Test body-kind, font-role and source mismatch guidance, preserving non-waivable checks and technical detail disclosure.
- [x] Observe RED, add concise issue-specific actions, run issue/editor suites GREEN.
- [x] Full tests: 103 files / 1,072 tests; lint and build passed. Batched desktop/narrow/drawer visual QA retained incumbent topology without overflow. The historical missing-source-page assertion now requires omission, never an invented output-page locator.
- [ ] Independent whole-branch review, then PR/green CI/CI-CD/live smoke under the existing authorization.
