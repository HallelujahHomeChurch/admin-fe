# Admin and Account Usability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the confirmed Account and Admin usability fixes while leaving public video-title behavior unchanged.

**Architecture:** Reuse the existing Account icon, Admin editor/header/form components, and current RBAC/OAuth service boundaries. Add one backward-compatible translation cooldown field in `hhc-web-api`; keep all other changes in the owning frontend.

**Tech Stack:** React 19, TypeScript 6, React Router 7, HHC UI 0.6.7, Vitest, Go 1.25, PostgreSQL-backed translation limiter.

## Global Constraints

- Point 11 is a non-goal: do not change homepage video title or fallback behavior.
- Do not change JWT validation, RBAC enforcement, canonical roles, LINE direct permissions, or OAuth client seed data.
- Do not add a new UI framework or a new shared package component.
- All layout changes must work on desktop and mobile with keyboard and screen-reader labels.
- Every repository uses its own branch, PR, required CI, squash merge, release, and live smoke.

---

### Task 1: Account linked LINE icon consistency

**Files:**
- Modify: `account-fe/src/index.css`
- Test: `account-fe/src/pages/SecurityPage.test.tsx`

**Interfaces:**
- Consumes: existing `SocialIcon({provider: 'line'})` and `.social-icon-button--line` color contract.
- Produces: compact linked-provider container with white surface and LINE-green icon.

- [ ] Add a failing SecurityPage assertion that the LINE provider uses the shared icon and a non-inverted provider class.
- [ ] Run `corepack pnpm vitest run src/pages/SecurityPage.test.tsx` and verify the assertion fails.
- [ ] Remove the green container/white-icon override from `.social-provider-icon--line`; retain compact geometry and use `color: #06c755`.
- [ ] Re-run the focused test, then `corepack pnpm test:run && corepack pnpm lint && corepack pnpm build`.
- [ ] Commit `fix: align linked LINE identity icon`.

### Task 2: Translation cooldown success contract

**Files:**
- Modify: `hhc-web-api/internal/translation/types.go`
- Modify: `hhc-web-api/internal/translation/service.go`
- Modify: `hhc-web-api/internal/translation/service_test.go`
- Modify: `hhc-web-api/internal/httpapi/translation_handlers_test.go`
- Modify: `hhc-web-api/openapi/openapi.yaml`

**Interfaces:**
- Produces: `translation.Preview.RetryAfterSeconds int64` serialized as `retryAfterSeconds` on successful preview responses.
- Consumes: existing `ServiceConfig.Cooldown` and existing 429 `Retry-After` behavior.

- [ ] Add failing service and handler tests requiring a 600-second successful cooldown and no provider/body leakage.
- [ ] Run `go test -count=1 ./internal/translation ./internal/httpapi` and verify the new assertions fail.
- [ ] Populate `RetryAfterSeconds` with `ceil(Cooldown.Seconds())`, minimum one, only on success; document it in OpenAPI.
- [ ] Re-run focused tests, then `go test -race -count=1 -p=1 ./...`, `go vet ./...`, build and repository policy scripts.
- [ ] Commit `feat: expose translation preview cooldown`.

### Task 3: Simplify Admin access management

**Files:**
- Modify: `admin-fe/src/pages/AccessPage.tsx`
- Modify: `admin-fe/src/pages/RoleDetailPage.tsx`
- Modify: `admin-fe/src/pages/UserDetailPage.tsx`
- Modify: `admin-fe/src/pages/UsersPage.tsx`
- Modify: `admin-fe/src/lib/rbac-catalog.ts`
- Modify: `admin-fe/src/preferences/locale-context.tsx`
- Modify: `admin-fe/src/index.css`
- Test: `admin-fe/src/pages/RoleDetailPage.test.tsx`
- Test: `admin-fe/src/pages/UserDetailPage.test.tsx`
- Test: `admin-fe/src/pages/UsersPage.test.tsx`

**Interfaces:**
- Consumes: existing `roleLabel`, `permissionLabel`, assign/remove role APIs, and assign/remove role-permission APIs.
- Produces: localized role descriptions, code-free role UI, header save action, grouped enable/disable permission controls, and responsive users table.

- [ ] Add failing tests for the editor header, mobile save label, localized descriptions, hidden codes, single role view, grouped switches, and separate Name column.
- [ ] Run the three focused test files and verify behavior failures.
- [ ] Remove the Permissions tab and code rendering; keep permission loading only for role editing and effective-permission display.
- [ ] Move user-role save to `editor-page-header`; localize canonical role descriptions and render effective direct/inherited permissions read-only without codes.
- [ ] Redesign role permission rows as grouped `Switch` controls using existing assign/remove APIs and localized labels.
- [ ] Add responsive desktop/two-column and mobile/stacked table/detail styles without horizontal overflow.
- [ ] Re-run focused tests.

### Task 4: Remove OAuth client management from Admin

**Files:**
- Modify: `admin-fe/src/App.tsx`
- Modify: `admin-fe/src/components/AdminShell.tsx` or the actual sidebar owner found by caller tracing
- Modify: `admin-fe/src/pages/DashboardPage.tsx`
- Delete: `admin-fe/src/pages/OAuthClientsPage.tsx`
- Delete: `admin-fe/src/pages/OAuthClientsPage.test.tsx` if present
- Modify: related Admin shell/dashboard tests

**Interfaces:**
- Preserves: account-api first-party OAuth clients and backend compatibility endpoints.
- Removes: Admin route, navigation/search entry, dashboard metric, lazy chunk, and user-visible mutation surface.

- [ ] Add failing App/shell tests asserting no OAuth management route, navigation item, search result, or dashboard request.
- [ ] Run focused tests and verify failures.
- [ ] Delete the page and all entry points; do not change account-api in this plan.
- [ ] Re-run focused tests.

### Task 5: Campaign and schedule responsive editor layout

**Files:**
- Modify: `admin-fe/src/pages/CampaignPages.tsx`
- Modify: `admin-fe/src/pages/CampaignSchedulePages.tsx`
- Modify: `admin-fe/src/index.css`
- Test: `admin-fe/src/pages/CampaignPages.test.tsx`
- Test: `admin-fe/src/pages/CampaignSchedulePages.test.tsx`

**Interfaces:**
- Produces: `.campaign-editor-sidebar` containing basic/schedule settings and `.campaign-editor-content` on the right.

- [ ] Add failing structure tests for desktop left rail/content order and mobile single-column order.
- [ ] Run focused tests and verify failures.
- [ ] Reorder markup and replace independent sticky sections with one desktop rail; disable sticky layout below 960px.
- [ ] Re-run focused tests.

### Task 6: Timezone-aware schedule controls

**Files:**
- Modify: `admin-fe/package.json`
- Modify: `admin-fe/pnpm-lock.yaml`
- Create: `admin-fe/src/lib/schedule-time.ts`
- Test: `admin-fe/src/lib/schedule-time.node.test.ts`
- Modify: `admin-fe/src/pages/CampaignSchedulePages.tsx`
- Modify: `admin-fe/src/pages/CampaignSchedulePages.test.tsx`
- Modify: `admin-fe/src/preferences/locale-context.tsx`

**Interfaces:**
- Produces: `scheduleWallTimeToISOString(value: string, timezone: string): string` and `scheduleInstantToWallTime(value: string, timezone: string): string` using `@internationalized/date`.
- Consumes: existing API `runAt` RFC3339 field and IANA `timezone` field.

- [ ] Add failing unit tests proving `2026-08-12T09:00` Taipei becomes `2026-08-12T01:00:00.000Z`, New York conversion differs, legacy timezone is retained, and invalid DST wall time is rejected.
- [ ] Run focused unit/page tests and verify failures.
- [ ] Add exact `@internationalized/date` dependency already present in the workspace lock graph.
- [ ] Replace `datetime-local` and free-text timezone with shared DatePicker plus hour/minute/timezone Select controls; default to Asia/Taipei and append unknown stored values.
- [ ] Use the conversion helper in load/save and surface localized invalid-time help.
- [ ] Re-run focused tests.

### Task 7: AI preview spinner and proactive cooldown

**Files:**
- Modify: `admin-fe/src/lib/cms-api.ts`
- Modify: `admin-fe/src/lib/cms-api.test.ts`
- Modify: `admin-fe/src/pages/content/ContentEditorPage.tsx`
- Modify: `admin-fe/src/components/CampaignTranslationSection.tsx`
- Modify: `admin-fe/src/index.css`
- Test: `admin-fe/src/pages/content/ContentEditorPage.test.tsx`
- Test: `admin-fe/src/pages/CampaignPages.test.tsx`

**Interfaces:**
- Consumes: optional `TranslationPreview.retryAfterSeconds` from Task 2 and existing 429 `Retry-After` errors.
- Produces: success-driven disabled countdown and accessible `LoaderCircle` status icon.

- [ ] Add failing API parsing and UI tests for success cooldown, spinner, replacement mode, and reduced-motion class.
- [ ] Run focused tests and verify failures.
- [ ] Parse only positive integer cooldown values; after each successful target set the countdown to the maximum returned value.
- [ ] Render the spinner beside localized generating text and keep all translation actions disabled until the countdown reaches zero.
- [ ] Re-run focused tests.

### Task 8: Single unsaved-change confirmation

**Files:**
- Modify: `admin-fe/src/pages/content/ContentEditorPage.tsx`
- Modify: `admin-fe/src/pages/CampaignPages.tsx`
- Modify: `admin-fe/src/pages/CampaignSchedulePages.tsx`
- Test: the three corresponding test files

**Interfaces:**
- Consumes: existing React Router `useBlocker`, existing `beforeunload`, and existing programmatic-navigation bypass refs.
- Produces: one dialog per dirty route transition.

- [ ] Add failing tests that edit history/campaign/schedule, press Back, confirm once, and arrive at the list; cancellation stays on the page.
- [ ] Verify the history regression fails because two dialogs are currently chained.
- [ ] Remove header-local dirty dialogs and always navigate through the router blocker; keep explicit reload confirmation separate.
- [ ] Re-run focused tests.

### Task 9: Full Admin verification and commit

**Files:** all Admin files from Tasks 3–8 plus this spec and plan.

- [ ] Run `corepack pnpm test:run` and confirm zero failures.
- [ ] Run `corepack pnpm lint`, `corepack pnpm build`, release-policy, Bicep, frozen-lockfile, and `git diff --check origin/main...HEAD`.
- [ ] Run mock-mode browser checks at desktop and 320px mobile for RBAC, user detail/table, campaign/schedule layout, timezone/time controls, AI cooldown, and one-confirm navigation.
- [ ] Commit `feat: improve Admin access and editor usability`.

### Task 10: PR, CI, release, and live smoke

**Files:** no new production files.

- [ ] Push each of the three branches and open focused PRs against `main` with verification evidence.
- [ ] Wait for every required CI check; fix failures on the owning branch and never bypass checks.
- [ ] Squash merge in compatibility order: `hhc-web-api`, `account-fe`, then `admin-fe`.
- [ ] Wait for each immutable release workflow.
- [ ] Verify deployed revision/asset, health/readiness, Account linked LINE icon, Admin RBAC/user layouts, schedule controls, AI cooldown response/UI, and one-confirm navigation.
- [ ] Record point 11 as verified unchanged; do not modify or release `hhc-web` for that point.
