# Studio control room audit — 2026-10-16

Baseline: Admin afc1e7a446c8eec44d778c8706318f5500321782. Read-only production browser, local mock interactions, source inspection. This document is findings/acceptance scope, not proof of fixes.

Reference priority: user's current YouTube screenshots and explicit HHC product decisions; YouTube Help for behavior, not exact current pixel layout.
- https://support.google.com/youtube/answer/9854503?hl=zh-Hant
- https://support.google.com/youtube/answer/2853833?hl=zh-Hant

## Required corrections

| Area | Observed gap | Target |
| --- | --- | --- |
| Monitor geometry | Desktop max-height and empty-state min-height override aspect ratio | One 16:9 frame for waiting, loading, video, processing, failure and archive; contain media without stretching |
| Monitor structure | Signal in normal document flow under monitor can affect overlay placement; repetitive state messages | Key controls and signal inside the frame; one concise status strip; errors actionable |
| Route consistency | Direct entry wrapper and recording-specific route render different headings/spacing | Same return/mode navigation/header structure from either entry |
| Key controls | Extra eye/reveal UI and masked-secret field | Selector, reset, copy only; keep authenticated audited reveal API for copying; no plaintext DOM |
| Key selector | Second trigger click leaves menu open, reproduced in production | Trigger toggles; outside/Escape close; keyboard focus returns; distinguish selected from disabled |
| New key dialog | Narrow input in wide body, inline action, unrelated empty-list message | Full-width named field, consistent padding, footer Cancel/Create, no unrelated list state |
| Create completion | Creation leaves blank input and Cancel despite committed creation | Clear success/close state and selection behavior; do not imply cancel can undo creation |
| Manage keys | Packed text buttons, raw target UUID, stale target presented as prepared | Aligned rows, clear name/status, compact labelled actions; target title/state from confirmed data; unavailable is not idle |
| Details dialog | Nested touching cards, inconsistent input/textarea, no consistent content width | Single spaced form; same outlined title/description controls; bounded scroll and stable footer |
| Thumbnail | Two radio options, separate save, can save cover while discarding metadata | One custom-upload switch, upload only when on, one final metadata+cover update with same revision/idempotency |
| Thumbnail transitions | Upload processing/error and unsaved choice separate from parent | Upload stages bytes only; final Save blocked until ready; Cancel never selects staged upload; preserve retries/conflicts |
| Monitor tabs | Comments tab; order differs from reference | Stream settings / Analytics / Stream health; comments remain in existing video management |
| Stream health | Capture IDs/raw reasons and platform-observation language | Human signal state, timestamped events and meaningful recovery action; internal evidence remains logs |
| Scheduled entry | Global key selector and reload before event list; no-key state gates management | List events independently; choose key as event input, not as navigation prerequisite |
| Schedule form | Different textarea/thumbnail UI; no local cancel/back | Reuse detail controls; explicit cancellation; source and scheduled time in one form |
| Reuse settings | History shown even with new settings; label says previous while selectable history exists | Explicit new/reuse choice; show history only for reuse; show what is copied; keep new scheduled time distinct |
| Completed live | Large black waiting frame and repeated ready message | Archived presentation with cover and clear recording/replay action; retain original URL and Live classification |
| Library | Replay table dominated by planned time (direct empty), raw archived language | Present content thumbnail/title, meaningful recorded/scheduled date and processing/replay state; no drafts/active direct items |
| Loading/error/empty | Initial sources=[] appears as no keys while loading; read failures can look like missing setup | Distinct loading, empty, permission, conflict and failure states; no fake idle/no-keys |
| Action placement | Multiple creation/save actions with inconsistent footer order | One primary action per dialog, Cancel then Save/Create; consistent icon hit targets/tooltips/focus |

## Required verification

- Desktop 1280/1440/1920 widths, light/dark; measured 16:9 in all monitor states, no overlap or horizontal overflow.
- Open/close every dropdown/dialog via pointer, Escape and keyboard; retain unsaved navigation guard.
- Metadata-only, cover-only, combined save; auto/custom switching, crop cancel, upload pending/failure, conflict, lost response retry; never two independent saves.
- New/reuse schedule, no prior history, no key, occupied key, two concurrent Consoles; preserve existing backend exclusivity, not fabricated frontend idle.
- Archived original and list classification; same URL; no new capture or formal data mutation for UI smoke.
- Source preview state coverage uses mocks; real OBS follow-up only normal direct Stop and secure legacy-key copy after authenticated open. Passed scheduled/long/player tests need not repeat.

## Preserved differences and boundaries

HHC branding, member authorization, one active input, fixed encoding and K4/B1/C1 stay unchanged. Do not add unavailable RTMP selectors, bitrate controls, vertical stream, monetization, live chat, visibility options, or fake metrics to imitate screenshots. Charts remain deferred. Available analytics are real aggregates. Preview latency remains HHC's existing media path, not YouTube low latency.

No runtime changes made in this audit. Old direct publication recovery and deployment readback remain in the existing release handoff scope.

## Implementation verification (local candidate)

2026-10-16, browser TaskSpace 295, local mock build on port 5197:
- Create key: full-width field, successful completion and Close; rename reflected in selector; delete confirmation cancelled without deletion. No secret text rendered.
- Shared Menu: three real pointer open/close cycles; Escape closes and restores trigger focus after overlay teardown. Initial candidate failed real browser and was repaired before release (deferred portal ref prevented dismissal listener registration).
- Details: metadata-only save, staged upload/crop cancel, crop acceptance, combined title+cover Save, reopening, dirty Cancel/discard. One commit action; no separate cover Save.
- The custom thumbnail expanded dialog exposed a hidden footer. Fixed bounded body scrolling; browser measured footer bottom 708.5 px in 738 px viewport.
- Scheduled: accessible without keys, new/reuse choice and empty-history presentation, create with title/description/time/key, cancel and dirty guard. Native datetime input automation needed a DOM input/change event because browser fill left it empty; this is not native date-picker usability evidence.
- Stream tabs: Settings, Analytics, Health; no Comments, raw capture IDs or internal reasons. Analytics empty state is explicit.
- Frame geometry: at viewport widths 1280/1440/1920, waiting frames measured 973×547.3125, 1133×637.3125, 1613×907.3125 respectively (exact 16:9), no document horizontal overflow. Dark/light screenshots inspected.
- Independent review found definitive-save-rejection lock and unchanged pending-cover blocking. Fixed and covered by focused regressions, including pending→ready prop updates without marking draft dirty.
- Full local suite: 120 files / 1226 tests passed (two workers; default parallel run was interrupted after resource-contention timeouts). Build and lint passed. Package candidate and production release checks are recorded separately in handoff.

Limits: local mocks do not prove OBS preview decoding or backend concurrency; preserve existing backend exclusivity tests and Windows acceptance. Dates absent from the frozen BroadcastView are shown unavailable rather than fabricated. Published/scheduled timestamps are labelled by their actual meaning.
- Additional browser-only local fixture exercised processing, archived and failed control-room renders: all retained 16:9; archive links to the same recording ID. No production fixture/state changed. Actual decoding remains Windows evidence.

- Preview-access failure was also rendered through the real component using a local-only fixture: frame remained 16:9; loading and retry text stay within the frame. Video is absolutely contained so recovery controls cannot change its geometry.
- Switching direct → scheduled now refreshes key names/revisions; regression covers a key renamed in the control room before opening the scheduling form.

- Replay library thumbnails now reuse the existing authenticated JPEG preview with bounded transient-error recovery and object URL cleanup; regression covers temporary 404 → successful retry. Focused preview/list suite: 25 tests passed; build/lint passed.

- Follow-up browser check entered native datetime segments with real pointer/keyboard actions (year/month/day/hour/minute/AM): value 2026-10-17T10:30, native validity true. Full native popup calendar interaction remains outside this evidence.

- Published UI 1.0.69 installed from registry after official release 38866394135. Final consumer verification: 120 files / 1226 tests, build, lint, CI/cache/release policy scripts and Bicep compile passed. No local tarball dependency remains.
