# Shared cover settings Admin implementation plan

> Execute inline using executing-plans and TDD; one whole-branch review.

**Goal:** Edit the approved three shared Traditional Chinese church values in the
existing bulletin workspace, without changing existing issues or publication.
**Architecture:** A compact house Modal from the bulletin-list toolbar, three
labelled fields, one explicit Save, optional version history. Selected history is
copied into the unsaved form and saved with the current version, never silently
restored. Existing route-level useUnsavedChanges owns all nested drafts.
**Spec:** Adaptive-conversion approved decisions; API192/194/195, gateway160 and
published Website client1.0.59 are prerequisites. V9 paper/ebook consumer update
uses the same released UI package1.0.59; no local tarball may be committed.

## Constraints

- Use existing auth/CmsApi, house Button/Modal/TextField/styles; no canvas,
  extra cards, separate locale editor, handwritten fetch or duplicate RBAC.
- UI labels follow the three Admin locales; stored values remain Traditional.
- Only cms:bulletins:write edits; read-only users may inspect values/history.
- Current-version save, conflict preserves input, explicit reload/discard only.
- No mutation on opening/history selection/locale switch; saving does not publish.
- First read is abortable; close and navigation are blocked for dirty or saving state.

## Task 1: Minimal direct settings editor and integrations

Files: src/pages/bulletins/BulletinTemplateSettings.tsx and .test.tsx,
src/pages/CmsPage.tsx, src/lib/cms-api.ts, src/lib/mock-cms-api.ts and tests;
exact released package versions and lock, README.
Interfaces: CmsApi forwards get/save/listBulletinTemplateSettings methods from
shared SDK; MockCmsApi implements the same in-memory version/history semantics.
Parent CmsPage combines create/settings dirty state and passes confirmDiscard.

- [ ] Baseline full suite. RED tests: three recognizable labels, exact current
  CAS/text save, conflict preserving draft, history selection does not save,
  read-only does not mutate, dirty close confirmation, locale switch retains input.
- [ ] Implement three fields using existing primitives, house modal spacing and
  one concise scope hint; saved/error/loading states and explicit reload.
- [ ] Add real/mock adapters and list entry; retain publication/creation controls.
- [ ] GREEN focused then full suite/lint/build; browser light/dark and narrow/wide
  visual/keyboarding checks in a task-owned workspace. No production content writes.
- [ ] One whole-branch review, fix pass, required CI, merge/normal release,
  deployed hashed asset/live route smoke. Physical/operator acceptance separate.

## Review focus

Conflict or network loss must not erase input; lazy-history failure retains form;
late reads must not replace a new session; busy Escape/backdrop/navigation must not
allow duplicate mutations; applying history is unsaved until explicit Save.
All get regression tests. UI uses the existing neutral form layout, not a new
theme. Production contract and exact released package availability gate delivery.
