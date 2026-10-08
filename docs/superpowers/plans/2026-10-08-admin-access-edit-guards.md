# Admin access and unsaved edits implementation plan

**Goal:** Implement the approved role/direct-permission title tabs, membership icon link, and missing unsaved edits protections across Admin.
**Spec:** User-approved design in this chat: title tabs without explanatory copy; preserve drafts across tabs; warn before navigation, unload and editable dialog dismissal; no warnings for saved or restored drafts.
**Architecture:** Reuse existing API clients and UI controls. Add one small route guard hook, used once per affected page; aggregate nested editor dirtiness explicitly. Keep existing CMS blockers.
**Constraints:** No dependency or backend changes. No production mutation or merge. Preserve unrelated worktrees. Authorization stays enforced by account-api.

- [x] Shared guard: test route/back cancellation and discard, unload, explicit local dismissal, intentional post-save navigation. Implement `useUnsavedChanges(dirty)` in `src/lib/use-unsaved-changes.tsx`.
- [x] User access: title tabs and both assignment types, icon-only membership link, guarded role/direct/quota drafts. Test permissions, inherited sources, draft preservation and failed saves.
- [x] Operations/memberships: guard page and dialog drafts; successful creation may navigate without stale-draft warning. Preserve partial successes.
- [x] Media/DSR: aggregate nested draft state, guard case/collection switches and modal dismissal.
- [x] Remaining pages: role and service-principal route protection; legal publication unload protection; inspect other create dialogs for draft loss.
- [x] Verify full suite, lint, build, repository policy scripts, Bicep when available; review diff and create draft PR, attach PR, verify CI (pending remote run).

**Review focus:** Restoring baseline clears guard; cancelling leave preserves inputs; successful saves clear only saved drafts; overlapping dialog/route guards show one prompt; permission changes cannot silently erase role or quota drafts.

**Local verification:** 99 test files / 978 tests passed; lint, build, policy scripts and Bicep passed. Read-only review resolved all findings. Mock-browser smoke covered tab draft preservation, cancel/discard navigation and 390px layout.
