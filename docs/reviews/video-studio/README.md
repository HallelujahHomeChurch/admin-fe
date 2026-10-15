# Video Studio UI review

Local mock data, 2026-10-15 Asia/Taipei; these screenshots do not prove production or OBS acceptance.

- One existing application sidebar; fixed Stream now / Scheduled tabs and visible return to the Live library.
- Desktop preview and detail card; editing in a dialog; settings, stream health, comments and analytics below.
- Named-key settings update the parent selector only after a confirmed mutation. Uncertain mutations preserve the exact intent and block navigation.
- Direct mode has no title setup wizard or public-start/auto-end/auto-publish switches. Scheduled creation supports fresh or copied settings.
- Recorded replays retain live origin and the same recording/watch URL.
- Viewports checked: 1440×1000, 1920×1080, 1024×900, 390×844. No horizontal document overflow in the checked waiting state. Mobile remains secondary.

![1440 control room](control-room-1440.png)
![1920 control room](control-room-1920.png)

Final local full Admin suite passed 126 files / 1,330 tests. Build, TypeScript project build and lint passed. Screenshots show waiting-state mocks; live/archived/error behavior is additionally covered by component tests, not a production screenshot claim.

Release dependency resolved: official hhc-web-client 1.0.66 is published and pinned in package/lock. A clean registry install replaces the earlier local producer override. Updated consumer CI remains required before merge. No local dependency path is committed.

Official registry validation (1.0.66): clean frozen install, 126 files / 1,330 tests, lint and production build passed. An initial concurrent Admin/Website local run had eight time-sensitive Admin failures; the unchanged full Admin suite passed when run alone (43.12 seconds). No timeout or assertions were relaxed. CI remains an independent gate.
