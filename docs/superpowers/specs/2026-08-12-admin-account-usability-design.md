# Admin and Account Usability Design

## Goal

Resolve the confirmed Account and Admin usability issues without changing the public website video-title behavior. The implementation keeps existing service ownership, authentication, RBAC enforcement, and first-party OAuth client data intact.

## Scope

1. Use the same LINE icon treatment in Account linked identities and login/registration.
2. Align Admin role and user detail headers with the existing editor header pattern; move user-role save to the header action area and use icon-only actions on narrow screens.
3. Reshape the Admin user detail page into clear account, role, sign-in, effective-permission, and danger sections. Show localized role descriptions and never expose role or permission codes in ordinary UI.
4. Give the Admin users table a separate Name column and a readable mobile layout.
5. Replace the Roles/Permissions tabs with one role-management view. Permission definitions remain code/migration-owned; role assignment uses localized enable/disable controls.
6. Remove OAuth client management from Admin navigation, routing, dashboard counts, and search. Seeded first-party clients and backend compatibility endpoints remain unchanged.
7. Put campaign/schedule basic settings in a desktop left rail and localized content on the right. Mobile uses a single logical column with no sticky or horizontal-overflow layout.
8. Replace the raw timezone and native datetime-local inputs with the existing shared DatePicker and Select controls. The selected IANA timezone determines the stored UTC instant; Taipei is the default.
9. Add a spinner while AI previews run and keep the action disabled for the server-declared cooldown after success. The existing limiter remains scoped by actor, resource type, resource id, source version, and target locale.
10. Route every dirty-page navigation through one router blocker so discard confirmation is shown exactly once.

## Non-goal

Point 11 is intentionally unchanged. The homepage already renders the exact localized video title when available and falls back to Traditional Chinese when it is not. Existing public cache behavior is not part of this change.

## Architecture and data flow

- `account-fe` changes only the linked-provider container styling; `SocialIcon` remains the single icon source.
- `admin-fe` reuses existing `editor-page-header`, `Button`, `Switch`, `Select`, and `DatePicker` components. No new shared package component is needed.
- `hhc-web-api` adds `retryAfterSeconds` to a successful translation preview. The value is the configured resource-target cooldown rounded up to whole seconds. Error responses keep the existing standard `Retry-After` header.
- `admin-fe` reads the optional success value, starts one local countdown, and keeps the action disabled. Older backend responses remain accepted during rollout.
- One-time schedules keep the existing API contract (`runAt` as an RFC3339 instant) but use `@internationalized/date` to convert the selected wall time and IANA timezone safely, including DST rejection.
- RBAC mutation APIs remain authoritative. Role permission switches continue to call existing assign/remove endpoints; user role changes are committed by the existing batch of add/remove requests.

## Responsive behavior

- Desktop at 960px and above: editor headers use back/title/actions; campaign and schedule editors use a 34/66 left-rail/content grid; user details use two columns where the content is independent and full-width for role/danger sections.
- Mobile below 960px: headers retain accessible icon actions, all forms become one column, tables become labelled stacked rows, and no control relies on horizontal scrolling.
- All icon-only actions retain localized `aria-label` and `title`. Loading motion stops under reduced-motion preferences.

## Error and safety behavior

- Role changes refresh from the server after mutation. Partial failure is surfaced and the canonical server state is reloaded.
- Unknown legacy timezone values remain visible as an extra option rather than being discarded.
- Invalid or DST-impossible one-time wall times block save with localized validation feedback.
- AI content is never auto-saved or auto-published. A successful preview only changes local draft state and starts the cooldown display.
- Dirty navigation uses the existing router blocker and `beforeunload`; programmatic navigation after a successful save/delete explicitly bypasses it.

## Verification

- TDD regression tests cover each behavior before production edits.
- Each frontend runs focused tests, full Vitest, lint, build, and release-policy checks.
- `hhc-web-api` runs focused Go tests, full tests, race tests, vet, build, OpenAPI checks, migration policy, and release policy.
- Admin mock-mode browser checks cover desktop and mobile layouts, keyboard focus, one-confirm navigation, timezone/date/time controls, RBAC labels, and AI cooldown.
- Delivery is one PR per changed repository, required CI green, squash merge, immutable release, then live smoke.
