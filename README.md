# HHC Admin Console

## Recording covers

The existing recording editor offers three automatic candidates and a shared
16:9 JPEG/PNG crop/upload flow (5 MiB source limit). Uploading is not selection:
the operator explicitly saves the ready cover; this never publishes a recording
or extends its expiry. Pending processing and unsaved selections participate in
the existing navigation guard. Selection retries preserve the operation key and
version. Published recordings additionally require publication permission.

Cover previews use authenticated API reads and private object URLs, never public
image URLs or the generic Blob/scan upload path. After current account/permission
and resource metadata checks, the recordings/live libraries and cover editors
reuse account-bound JPEGs in memory and IndexedDB. Account, resource and cover
revision isolate entries; reopening the browser restores unchanged images without
re-downloading them. HTTP responses remain no-store.

Reusable cache entries are bounded to 64 images / 32 MiB and seven days, capped
by known recording expiry. Mounted viewers retain URLs through cache eviction.
Logout, account change and authorization denial invalidate private images;
persisted epochs fence late writes from other tabs. Disabled/full storage falls
back to memory. Demo mode is local only.

React/Vite admin console for `admin.alive.org.tw`.

## Local Development

Mock mode is the fastest way to review the UI without starting backend services:

```bash
NODE_AUTH_TOKEN="$(gh auth token)" corepack pnpm install
corepack pnpm dev:mock
```

Open:

```text
http://127.0.0.1:5175/
```

For real account-api integration, start account-api on `127.0.0.1:8080` and run:

```bash
corepack pnpm dev
```

The Vite dev server proxies `/api/account/*` to `http://127.0.0.1:8080`.

## Runtime Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_ACCOUNT_API_BASE_URL` | `/api/account/v1` | API base for token exchange, refresh, `/me`, and admin APIs. |
| `VITE_ACCOUNT_SITE_URL` | environment account host | Hosted sign-in and account navigation origin. |
| `VITE_PUBLIC_SITE_URL` | production website on the production admin host, test website elsewhere | Official site and legal links. |
| `VITE_BOOKING_SITE_URL` | matching booking tier on known admin hosts, test booking on loopback | Booking navigation origin. Set explicitly on custom previews to enable the link. |
| `VITE_HHC_WEB_API_BASE_URL` | `/api` | Website CMS API base. |
| `VITE_OPERATIONS_API_BASE_URL` | same origin | Operations API base. |
| `VITE_ADMIN_CLIENT_ID` | `admin-web` | OAuth client id seeded by account-api. |
| `VITE_ADMIN_REDIRECT_URI` | `${window.location.origin}/oauth/callback` | OAuth callback URI. |
| `VITE_ADMIN_OAUTH_SCOPE` | `openid profile email` | OIDC identity scopes only. Admin capabilities come from the authenticated session's opaque permission list and remain enforced by the API. |
| `VITE_ACCOUNT_API_MOCK` | `false` | Enables in-memory mock account/admin data. |
| `VITE_DONATION_SANDBOX_ENABLED` | `false` | Enables the local Sandbox workspace; requires `donations:sandbox:test` and an independently enabled backend/gateway. Does not select a bank environment. |

## Verification

For general Traditional Chinese bulletins from issue 1739, publishers upload a
PDF with automatic publication selected by default. Clearing the checkbox keeps
the result as a draft. The online editor uses the same automatic update and
publication flow; saved corrections are authorized using the returned draft
version. Conflicts and uncertain responses require a read-only refresh before a
new action. Manual comparison, publication and recovery remain under advanced
actions. Simplified Chinese status follows the derived publication through to
completion. Backend permissions and source/version proofs remain authoritative;
the mock flow is only local UI verification.

```bash
corepack pnpm test:run
corepack pnpm lint
corepack pnpm build
```

For annual registration layout changes run `node scripts/test-annual-layout.mjs`
with Chrome and Playwright available. If Playwright is installed outside the
checkout, set `PLAYWRIGHT_MODULE` to its absolute `playwright/index.mjs` path.
The local fixture blocks API and off-origin requests. It checks toolbar positions,
table scrolling, sticky headers and columns, and page jumps from 320 to 1280 px.

Vitest runs at most two test files concurrently by default, and one on
runners with one or two available CPUs. This limits contention during browser
tests and coverage collection. On a busy shared host, use
`corepack pnpm test:run --maxWorkers=1` and avoid overlapping full suites.

Tests use jsdom and the shared DOM cleanup by default. Reviewed pure helpers opt
into the Node project with `*.node.test.ts`, avoiding browser setup they do not
use. UI, storage, API integration, and browser File/Blob tests retain jsdom. Both
projects keep file isolation and run together through `pnpm test:run`; moving a
test to Node must preserve its assertions and audit its runtime imports.

## CI and documentation changes

The required `admin-pr-ci` check records the result of PR CI. Full verification
runs dependency scanning, application tests, lint, the production-configured
Vite build, policy tests and Bicep. Proven human documentation changes can skip application
verification. Generated, fixture, contract, schema, snapshot and test paths,
renames, symlinks, mixed changes and unknown events retain full PR verification.

A production release looks up the merged PR and confirms that successful full
CI checked the same Git tree. The proof binds the CI run and attempt, immutable
artifact ID and digest, public production configuration fingerprint, exact
parent commit and signed static file hash manifest. Release downloads that artifact and verifies its exact
bytes and configuration before deploying it. If the proof is absent, expired,
stale or lacks the current signed artifact format, the separate `fallback_ci` job runs the
complete CI workflow against the merged main candidate and supplies its
verified artifact. Proven documentation-only pushes skip deployment.

CI supplies only public Vite build settings, including the current secure
transfer and donation sandbox flags and public Sentry configuration. The
release marker and Sentry release identify the actual CI checkout, run and
attempt (Sentry uses the checkout commit); the release summary records the
separate merged candidate. A squash merge therefore preserves the exact
tested browser bytes and their version marker.

## Scope

The console includes:

- Shared HHC hosted login and session refresh.
- Protected admin route guard.
- User search, detail, and role-assignment management.
- Role and permission management.
- OAuth client listing/creation/secret rotation.
- Website content workspaces for weekly bulletins, news, history, and videos.
- Typed draft, publish, unpublish, revision restore, and scanned asset upload flows through `hhc-web-api`.

`hhc-web-api` owns the website content lifecycle. `asset-api` owns bytes,
ClamAV scanning, derivatives, grants, and stable downloads. The browser never
operates Azure Blob credentials or asset grants directly.

## Production delivery

`azure-infra` owns the storage account, default Blob service (including retention
and versioning), and public `site` container. This repository references those
existing resources and verifies the container before publishing; it no longer
provisions or updates their platform settings, or runs an empty ARM deployment.
Provision them centrally before
an initial release. The explicit `provisionPermissions` bootstrap option and
existing publisher RBAC remain unchanged. Content upload, verification and index
rollback remain owned by this release workflow.

GitHub Actions promotes the verified Vite artifact to the public
`site` container in the `hhcadminfeprod` storage account. Hashed assets are
uploaded before `index.html`; a failed verification restores the previous
index. `api-gateway` remains the public origin for SPA fallback, security
headers, and `/api/*` routing.

The frontend checks `GET /version` every three minutes while visible, and on
return or reconnect when due. Release publishes the JSON after verifying the
live entry; a changed version is confirmed against `/index.html`. A confirmed
change reloads the current URL once per tab and artifact pair. Dirty editors, payment
operations and an active broadcast control room can defer the reload; no check
requires login credentials or sends the current route.

### Static release recovery

Production checks the live main ref before staging and again before the
conditional index write. A superseded release must stop. A manual
release also requires full CI evidence for the current main tree. The
30-day CI artifact retention period applies to reuse; expired proof, a
documentation-only candidate or legacy unsigned proof invokes full main CI before
admission. Use a reviewed revert PR for an intentional rollback. Never rerun
historical workflows from before the stale-release guard. The
automatic recovery step only restores the captured predecessor while the failed
candidate still owns the index ETag.
A failed read, conditional-write conflict or ambiguous upload needs inspection
of the actual origin and public entry point before a new release.

## Bulletin member access

Weekly bulletins are member-only. Staff capability controls bulletin management;
an active church membership and language-specific entitlements separately control
member download access. The Memberships workspace manages the initial
Traditional Chinese, Simplified Chinese, and English bulletin entitlements.
CMS staff roles never need direct Asset Library permission: `hhc-web-api`
performs the allowlisted file operations as its service identity.

## Legal publication

Service account provisioning, delegated administrator permissions and credential
rotation are documented in [Service account operations](docs/service-accounts.md).

`/content/legal/common` captures all five published public privacy/terms
translations into a versioned immutable publication. Edit common copy through
the existing CMS pages first, then capture and save the reviewed pair.
The legal page editor can translate the current Traditional Chinese draft into
the selected language before or after saving. It replaces that language's
document with the source's current section structure, including removals, and
requires a separate draft save. Translation never publishes either document.
`/content/legal/verified-member` reuses the legal editor for private supplements;
its drafts and publications never enter public projections. Permissions remain
`cms:pages:read`, `cms:pages:write`, and `cms:pages:publish`. Publication requires a
saved exact draft version and matching common version references. Activation is
a separate backend rollout step. This console does not load Google Analytics.

## Donation Sandbox development gate

`/donations/sandbox` and `/donations/sandbox/result` use the shared Donation
client/form and the existing Account session runtime. Checkout stays disabled by
default. Hosted redirects accept only `https://sandbox.sinopac.com`; no card-entry
form or bank environment selector is provided. Bank return is pending until an
authenticated own-order response contains verified outcomes. Authorization,
capture and settlement are separate facts; receipts and tax reporting remain open.

Session storage contains only actor-keyed recovery metadata: an opaque order
UUID, or a pending intent's idempotency key, amount in minor units and creation
time. The pending intent is written before POST and survives reload for 15 minutes.
A successful correlated create/retry response clears it. Owner GET/return results
cannot prove correlation to a pending create, so existing pending metadata becomes
only `{blocked:true}`; a lookup of an unrelated owned order never enables a new
intent. Expired/malformed metadata also becomes this minimal blocked sentinel and
requires operator recovery. A mounted expiration timer removes retry fields;
startup/submit revalidation remains necessary because suspended tabs can delay
timers. No bank URL, token, card data
or person-identifying fields are stored. Return-reference polling stops after
60 attempts at five-second intervals; server references expire after 15 minutes.

The Donation packages and Account Admin destination catalog use the published
frontend-platform version `1.0.32`; no local tarball override is needed.
Production builds enable the Sandbox workspace only when repository variable
`DONATION_SANDBOX_ENABLED` is exactly `true`. Set it only after backend/gateway,
permissions and runtime configuration are verified. This flag enables only the
Admin testing UI, never production bank credentials or Website giving.

## Recording settings and live thumbnails

The recordings list `Retention` dialog contains only the bounded day input and
preview/confirmation flow, with its irreversible-deletion hint associated with
the input. The broadcasts list `Broadcast defaults` dialog owns the existing
live thumbnail default, preserving its stored selection and permissions. New
broadcasts inherit that default; each control room can change its own thumbnail
independently. Moving the entry point does not change legacy capture inheritance.

Automatic capture is once per event. Fixed JPEG/PNG uses the existing 16:9 crop
and upload processing, then requires an explicit ready-state save. Changes require
both recording write and publish permissions. Revision conflicts preserve the draft
until an explicit reload; response-loss retries preserve the save operation key.
Image previews use the private cover cache; temporary uncached URLs are revoked on scope changes/unmount.
Selected previews retry temporary unavailability at most 12 times and reload when
cover readiness changes. Recording status polling recovers temporary failures
with backoff and stops after six consecutive failures, retaining edited metadata.
Authorization denials and missing recordings stop immediately.
Before readiness, broadcast-owned recording thumbnails show their current mode
and state with a control-room link; only a confirmed missing broadcast opens the
legacy capture editor. Ownership lookup errors never enable legacy writes.


This consumer requires the published shared Website client and CMS/Gateway live
cover producers before release. Local packed verification does not prove a formal
package release or real OBS end-to-end acceptance.

### Broadcast operator workflow

Create a draft with details and stream options, then review its thumbnail in the
control room before publishing the announcement. Announcing enables the member
waiting page; it is distinct from the manual **Start broadcast** action.
Scheduled time is informational, not an auto-start clock gate. Auto-start can
start early when the announced stream is ready. Auto-stop responds to a normal
OBS stop, not a transient disconnection. Bound start/stop policy remains locked.

The control room groups preview/signal, details, thumbnail and stream options.
Metadata and stream-option edits share **Save changes** in the header; thumbnail
selection retains its independent, revision-checked save. End requires confirmation.
Sharing uses the stable member watch URL with clipboard-failure fallback; it does
not grant public access. Archived events link to recording management.

**Reuse details** copies title, description and policy into a new draft with a
fresh operation key and no scheduled time. Users without publish permission do
not inherit auto-start or auto-publish. Thumbnail selection comes from current
defaults; per-event custom thumbnails are not copied across ownership scopes.
This is intentionally narrower than YouTube's reuse-all-settings action.

These Admin changes do not alter B1/C1 contracts, OBS commands, segment validation,
CLI uploads, or feature flags. Preview/real playback, normal-stop boundaries and
reconnect/DVR behavior still require Windows end-to-end acceptance after release.

Staff preview uses the shared UI player with Auto quality, muted autoplay and
verified live timing. Renewal and bounded recovery preserve the current staff
preview's DVR position, pause, speed and quality; changing account, client or
capture resets that state. Its staff-only grant exchange, cookie renewal and bounded
media retries remain in Admin; member grants and member viewing telemetry are
not used. Source polling retains the key controls while refreshing their status.
This integration requires the published `@hallelujahhomechurch/ui/player` entry
point before its consumer dependency can be finalized. Local packed builds are
verification only and do not prove registry CI or deployed playback.

## Membership and email reviews

The membership directory reads 50 members per page. Name and email search
applies to that directory alone. The independent queue shows up to 20 pending
requests per page with the actions Operations allows for each request. A row
without an identifiable applicant or church has no decision controls. Opening
church details uses the same queue scoped to that member. Recheck an uncertain
result before deciding again. Reloading only reads the latest records.

These screens depend on the Operations member-directory and
membership-request-queue GET routes and the published Operations client that
excludes membership decisions from automatic replay after token refresh.

Email corrections use the current batch of 20. The visible page refreshes every
30 seconds and retains its position on return from a request. Approval is
available only for a current, verified, eligible request. If the result is
uncertain, check the original request. Returning to the list never resends it.

## Member feature grants

Membership management and authorized church pages open the shared **Grant feature**
dialog. Choose a feature and scope; Operations resolves a fixed current cohort and
returns the number of new grants. The dialog never defaults to all members and
requires a positive, current count before Confirm. Only selected-member scope
loads qualified names/emails through the bounded candidate search.

Confirm submits the counted snapshot once. Operations accepts and executes it in
the background; closing the browser does not stop accepted work. The page reports
processing, completed, or incomplete results without showing a job-management UI.
The browser never invokes execute or reads result items. Per-member revoke remains
in member details and later revocations are not undone by recovery.

Local storage contains only opaque pending operation IDs, keyed by the signed-in
actor. Multiple pending requests survive reload; no member identity, selection,
scope or token is stored. Ambiguous confirmations replay the same snapshot and
operation key. Polling is bounded to 60 attempts per mounted pending set; returning
to the page resumes status checks. Legacy entry links open the dialog; saved legacy
preview links only check status and never authorize a grant.

Mock mode uses 101 synthetic members and completes confirmed operations on an
independent timer, including changed/failed outcomes. This is local demo behavior.
The consumer uses Operations client `1.0.62` from the registry and requires the
deployed durable runner. The release uses the committed registry lockfile; a
local SDK pack does not replace formal publication.

### Reusable OBS connection

Creation offers **Go live now** (no scheduled time, auto-start/auto-stop enabled
for publish-capable staff) and **Schedule for later** (a required valid time,
manual start and auto-stop by default). Both create a private draft. Immediate
automatic broadcasts use **Enable auto-start**; scheduled and manual broadcasts
use **Publish announcement**. These retain the explicit announcement action and
open the member waiting page. Creating or preparing a broadcast never announces it.

Use **OBS connection** on the broadcasts list to configure the shared stream key
once in the **HHC panel in OBS**. The key-only plugin does not require HHC login, event selection or title entry. Console owns the receiving event and its metadata. OBS keeps
using that key for subsequent broadcasts; update it only after an explicit reset.
Reloading Admin does not require resetting a key already saved in OBS. The server
returns configuration status and a suffix, never the saved raw key. New keys use
32 WebCrypto random bytes and remain only in page memory until the dialog closes.
Reset requires confirmation; ambiguous saves retry the same key and operation.

Each control room's **Prepare broadcast** action selects that exact event as the
OBS destination, separately from announcement or going live. Preparing checks both
the source and event revisions, does not bind a capture from the browser, and
refreshes the event without overwriting unsaved metadata. The connection shows the
current destination; an active input blocks switching to another broadcast.
Normal stop and server-confirmed input release are required before the next event;
temporary disconnection or ending the member broadcast does not imply OBS stopped.

Existing configured per-event keys retain their original plugin connection and
show a compatibility message with their existing reset controls. They are not silently migrated or offered as a
second key setup for new broadcasts. Source key management and preparation require
both recording write and publish permissions. These changes preserve B1/C1,
cover workflows and legacy API compatibility. The final consumer dependency must
be the published K2 Website client after CMS/Gateway producers are deployed;
local candidate builds do not prove Windows end-to-end acceptance.

## Completed live recordings

Both recording libraries support selection and confirmed multi-delete. The batch
toolbar appears only with a selection or while deleting. Select all includes only
loaded, deletable recordings; published items require publish permission as well
as write. Each delete preserves its confirmed version. Successful items leave the
list; failures and unprocessed items remain selected with a persistent result.

Deletion is sequential. A 429 pauses the entire batch for Retry-After (seconds or
HTTP date), retrying the same ID/version at most twice. Missing/invalid headers use
one- and two-second backoff; cooldowns over 30 seconds stop for a later user action.
Authorization denial or exhausted rate-limit retries stop remaining items. Account
and permission changes invalidate confirmation and stop further requests, including
pending cooldowns. Navigation is blocked while running; browser closure does not
continue the batch. CMS success schedules media cleanup, not immediate byte removal.

The Live library uses recording metadata for processing/archived broadcasts. Its
thumbnail/title and Open link go directly to recording settings; completed
control-room links redirect there after any unsaved details are resolved. Back
and delete return to the Live library. Publication and expiry are recording
values, not a separate Replay state. Both libraries share the thumbnail row.

Live dates use the first verified public-live observation supplied by CMS;
unknown history is labelled Not recorded. The optional metadata requires
hhc-web-client 1.0.71 and the corresponding CMS producer. OBS contracts and
member watch URLs are unchanged. Drafts and active broadcasts remain in Studio.

Media synchronization status and bounded meeting-binding loading are documented in
[Media sync status](docs/media-sync-status.md), including producer rollout order.

## Simplified online publication

Published Traditional online content is the source for automatic Simplified
conversion, native layout validation and publication. The editor waits for
Traditional publication and polls automatic work; it offers recovery for genuine
failures and keeps legacy manual confirmation available. A newer unpublished
Traditional draft does not block or become the source. This consumer requires
the source-bound publication producer in hhc-web-api before release.

## Source-map publication

Full CI generates hidden maps and injects debug IDs locally. It encrypts exact
private assets for the configured public age recipient, removes all maps from
the public `dist`, then uploads the manifest-bound release artifact. The
GitHub artifact contains the public site and encrypted private assets. The
`CI_RELEASE_ARTIFACT_IDENTITY` secret is supplied only in the protected
production environment for decryption. Release checks that the private
non-map assets exactly match the public artifact and retains them by digest in
the existing private ACR before publishing the normal immutable assets and
index. An independent `upload_sourcemaps` job uploads the digest to Sentry
with the tested checkout commit as release. Provider failure stays visible as
a failed job after website deployment; retry that job alone without rebuilding
or publishing the site. Private retry artifacts are retained.

Staff preview renewals reuse the successfully exchanged scope within one
account/capture/epoch binding. This keeps the media URL and cookie path stable so
normal renewal does not recreate the player. Requires CMS support for optional
`playbackScopeId` before deploying this consumer; the existing SDK forwards the
field unchanged. Unknown/expired/denied scope responses stop playback without
silently acquiring a replacement. Fatal media recovery and capture changes still
recreate the player. Grant expiry and live holdback are unchanged; this does not
prove the cause of every observed production reload.

## Online bulletin review

Issue review distinguishes corrections that cannot be waived from visual checks that staff can accept after comparing the original. Metadata findings show current issue values and open bulletin details; published PDF titles/subtitles are read-only until that edition is unpublished, corrected and republished. Extract the PDF again after a correction. This recovery requires the canonical-metadata extraction refresh in hhc-web-api; old completed evidence must not be reused for changed values.

The review summary shows the next action above the findings. Checkboxes remain temporary until **Confirm reviewed version** persists the exact saved, layout-validated revision. Editing content requires another review. Confirmed checks remain checked and read-only; online publication is still a separate action requiring a matching source, validated layout and publication permission. Unknown and hard findings remain fail-closed.

## Guided online bulletin production

Online editing now groups work into actual corrections, permitted PDF comparison
and informational findings. Staff can restore allowed source text/images from an
exact saved extraction, choose its section/reading position, provide image alt
text and revalidate a new draft. Missing image bytes keep authoring available for
removal; publication is still a server decision against the matching saved proof.
Successful correction returns to the affected online preview and review task.

Review choices survive browser navigation only for their exact account, issue,
source/canonical/local revision and layout evidence. Server confirmation remains
required. Zero-finding drafts direct staff to check/confirm the saved preview,
without inventing a checkbox task. Traditional and Simplified status/retry stay
separate; failures retain existing publications and report an older Simplified
edition honestly.

This is a dependent source PR: publish the reviewed shared UI/SDK through its
normal authorized workflow, then pin actual registry versions/locks here before
merge. Packed local candidates and mock smoke are development evidence only.
Previous-issue, held-out source, independent staff and real-device acceptance are
separate gates; no production data or publication changes are included.

## LINE browser handoff

Ordinary LINE entries load only the branded browser handoff before the normal
application, router, session or telemetry bootstrap. Cancel/Escape leave that page
with retry/manual guidance; external links preserve the original URL. Existing
OAuth callback and one-time-token entry safeguards remain separate.

### Helper public-search settings

Full Account administrators can open **會務管理 → 小哈搜尋設定** (`/operations/helper-search`). The page controls public-search enablement and daily defaults (60 per direct user, 300 shared per group; Asia/Taipei midnight), without changing ordinary conversation or writing. Limits accept 0–10,000; 0 disables that source type. Saves use the current revision, preserve Redis usage, and append a PostgreSQL audit record. Conflicts or uncertain saves require reload before another write.

`GET/PATCH /api/line/search-settings` is bearer-authenticated on the admin host only. The LINE backend rechecks current Account administrator permission for every request. Release Account authorization, LINE settings, and the gateway route before this UI. No new frontend secret is required.

## Annual passport desk

After ticket registration is complete, the roster uses explicit Account
capabilities to offer first submission or a photo-only upload. A photo-only
submission sends the current document version and image without editable
passport fields. Both use a server-generated audit reason. Staff corrections
still require a reason, with an inline explanation when submission is disabled.
Refresh the roster after saving. Older Account responses hide the new actions.

## Operations SDK integration

The Admin list uses the generated `AdminMeetingList` DTO from the published Operations client `1.1.35`. Runtime validation still treats missing/malformed collection IDs as unavailable during old-producer rollback and rereads detail/version before editing.

The committed registry pin and lockfile use the official [frontend-platform v1.1.35 release](https://github.com/HallelujahHomeChurch/frontend-platform/actions/runs/42758270490) from commit `258c1275e3d8f9e20e76e957f04734bc51686d93`. Required CI and render smoke verify this consumer before merge; deployment and authenticated production acceptance remain separate checks.

## Bulletin publication SDK integration

Bulletin publication controls use the exact registry package
`@hallelujahhomechurch/hhc-web-client@1.1.36`, released from frontend-platform
commit `596e7052677127b6fcb4ac18bd72bca96c6865e7` under tag `v1.1.36`.
The lockfile records the published registry artifact integrity. Validate this
consumer with a fresh installation using the supported Node/pnpm versions:

```sh
pnpm install --frozen-lockfile
pnpm test:run
pnpm lint
pnpm build
```

Do not reuse a packed-candidate `node_modules` directory for registry acceptance.
Required CI must pass on the updated consumer head before any separately
authorized merge. SDK publication does not deploy Admin or enable producer flags.

### Historical packed-candidate evidence

The retained candidate verifier reproduces the earlier development experiment
only: Admin commit `b1ea64a3ed6a2b3580e2a700b0bb618dff6820c4`, SDK commit
`e83a726a39e72006ddf42801393b56e19660fac3`, and local Website client tarball
`1.1.35`. That Admin snapshot deliberately kept registry `1.1.34` in its manifest.
The verifier rejects the current `1.1.36` manifest; do not change its pins or use
it to claim formal registry validation.

Use separate historical checkouts and frontend-platform's supported `pnpm build`
and `pnpm pack:packages` to reproduce that development artifact. Stop if its
SHA-256 differs from
`32bcd5f8b5b213e6d90739f589e0521f65cc8d8d94badcfca4b52a2c889efbc8`.
This historical checksum is not the published `1.1.36` artifact checksum.

```sh
node --test scripts/test-verify-bulletin-candidate-sdk.mjs
node scripts/verify-bulletin-candidate-sdk.mjs \
  --source /path/to/admin-at-b1ea64a \
  --producer /path/to/frontend-platform-at-e83a726 \
  --tarball /path/to/hallelujahhomechurch-hhc-web-client-1.1.35.tgz
```

The historical verifier installs the pinned tarball only in a temporary snapshot,
restores its manifest/lock and explicitly labels its remaining `node_modules`
**LOCAL PACKED CANDIDATE**. Its source commit/dirty flag/copied-source digest and
producer/artifact identities remain historical evidence; they do not substitute
for fresh registry installation and new-head CI. `--prepare-only` performs the
same historical preparation without running the checks.

New mutations stay unavailable unless the producer explicitly advertises the
corresponding capability. Recovery stores only scoped IDs, versions, proof hashes
and a random operation key in session storage. An uncertain result can only be
checked explicitly with that same request; a receipt describes the original
outcome and never proves current online availability. Server qualification and
current channel status remain authoritative. Synthetic mock progress/receipts are
local UI evidence, not recognition, production publication or device acceptance.

### LINE file management

Full administrators open **LINE groups and files** to search across all folders or filter by the collection
captured at receipt time. **Files needing attention** also includes retained,
failed receipts without an Asset item. A supported retry resumes the eligible
stage, and removing sharing previews the single selected file before submitting
its revision. Uncertain writes retain the actor-scoped operation ID for explicit
recovery. Reopening setup still requires the originating group administrator and
announcement before activation. Downloads use the separate, same-origin Asset
reader endpoint with a source deadline; metadata access alone cannot read bytes.

Release the Harness managed-file and setup-card producer and matching Gateway
routes before this consumer. The admin UI reports server publication state;
device download and offline readiness are verified in Presenter.

### Separate registration permissions

Use the registration workspace for account-verified family requests,
TWD ledger entries and corrections, reviewed reminder instructions and
event group plans. View, collection, reversal, notification, family and
logistics controls require their respective named grants. Existing profile
conflicts block transfers. Flight assignment awaits verified ticket answers.
A reminder confirmation queues an instruction only. External delivery and
public intake remain disabled. Never substitute a wildcard or staff
assistant permission for these capabilities.

### Registration party review

Use the event's 申請審核 queue only in the approved isolated pilot.
Each row is one whole application. Check the event, original exception
and current regular and additional seats before choosing a reason.
A changed count requires a fresh review. Unknown outcomes require
reconciliation, never a second write. The separate 取消待審 queue keeps
the existing cancellation contract. Neither workflow opens new intake.

### Isolated handoff, reports and reminders

Use the local registration pilot with synthetic records only. For an emergency
contact export choose 報表與統計 → 緊急聯絡人. A short-lived proof must cover the
event version, staff member, people, purpose and exact columns. The identifier
is mandatory. The screen shows aliases only. Never paste a password or MFA
code into a proof field. No approved issuer means no download.

For group tickets use 旅行社交接 with the authorized destination and proof.
Confirm the complete count. A single Excel download includes the entire
authorized selection, even when the preview spans several pages. If the response is lost while switching tabs,
re-enter the same destination and fresh proof in this workspace, then retry
the original operation. For corrections recheck the same parent and person.
Only the pending operation identifiers survive hiding the workspace. A full
reload, signing out or a change of grants clears those identifiers.
Keep the batch ID. Download once, recheck the recipient, explicitly begin
handoff and reconcile each verified receipt. After any interruption check the
existing batch before acting. Never resend the whole file. Record erasure
evidence for invalidated copies. Corrections have their own single-person batch.

For unpaid balances choose a notification channel before checking recipients.
Changing it requests a new selection. Review aliases and the scheduled text,
then confirm separately. Queued does not imply receipt. External delivery,
production intake and unverified special-needs exports remain unavailable.

### Registration schedules

With an explicit registration management grant, open 活動報名 → 報名排程與名單.
建立排程 loads the annual form. For another event select its saved program
from the current overview page and enter the new dates. All times are in
Taiwan time with an exclusive cutoff. Search the Account membership directory
(with membership read or management permission), verify names and addresses,
and explicitly select active members. Preview before applying any change,
including a pause. Operations owns eligibility, version checks and intake.

Within the same tab, switching apps can preserve unsent schedule edits for
up to 15 minutes. Returning requires renewed authority and a matching source.
Review the restored fields and preview again. Reloading, closing the tab or
leaving the workspace can lose edits. Once a save starts, an interrupted
response leaves only a reminder to check that event. Check the event ID and
current schedule before dismissing the reminder. Never create a replacement
based solely on a missing response.

For annual events only, choose 提前報名名單 during setup. Once the event is
activated, these members can register before the public opening. Their
applications use the same live desk, review and original entry throughout.
The client requests only live rows and rejects mismatched responses. Ordinary
events do not expose this list or gain early access from old configuration.
An uncertain result requires a fresh read before another action.

Global administrators can use ⋯ → 另建新場次 on an annual schedule. If the desk
opens directly, choose 返回排程 first. Verify the copied name, Taiwan dates,
early members only. Annual schedules ignore legacy general reviewers. The new event uses the current standard
annual template and a fresh ID. Existing applications and event-specific
sensitive assignments stay with the original event. Choose 預覽排程, then
確認建立新場次. The new schedule starts paused. Check 場次綁定資訊 for the
event ID and version, complete the reviewed binding and assign any authorized
event managers separately before resuming intake. Never edit a protected
schedule to change the early list. Deploy Operations and its authenticated
Gateway routes before this consumer.

Assigned staff open 活動報名 in the admin console. A single assignment opens
the live desk directly. With logistics access, the first visit loads the
searchable roster for an eligible nonempty live event. Search and sorting
only affect the display. 完整 Excel requires document and export access
in addition to logistics and covers the whole authorized event. Hidden pages
discard the protected table.

Use the Account office challenge handler that accepts the authenticated
session and the scoped action without an extra code before deploying this
client. Views, downloads, document inspection and confirmation still require
separate proofs. Family verification and the isolated pilot remain separate.

## Encrypted messages

The avatar menu links confirmed church members to the public website's
`/{locale}/secure` page when account permissions are available. Enable that
page on the matching production or test website before releasing this menu.
Sending is independent of the Admin inbox switch and receiver permission.

`VITE_SECURE_TRANSFER_ENABLED` defaults to off. Production reads the repository
variable `SECURE_TRANSFER_ENABLED` during build. The /secure route and sidebar
require an active, verified profile with the explicit
`operations:secure-transfer:receive` grant. Wildcard permission alone is insufficient.

Deploy the password-transfer Operations API and Gateway before enabling this
consumer. Use the matching published Operations SDK for release. Authorized
staff see the sender and time before opening. Obtain the password separately.
Rows marked reusable allow fresh password entry until expiry or revocation. Older rows open once. After an interrupted request, check
the latest list before asking the sender to resend. Leaving the page or hiding
the tab clears the viewer, as does expiry or the 60-second display limit.

The visible inbox polls every 15 seconds and the sidebar requests the count
every 60 seconds. Both loops pause in the background.

### Annual office access

Use the current global administrator role or a current assignment for one event.
The administration list and authority are checked again after a change. A former
assignment never becomes valid when the person is added again. Opening the basic
desk after a rejected sensitive operation requires a separate request. Only retry deadlines are shared across tabs. Failed proof requests and
writes require an explicit retry or result check. A visible active roster
requests a new proof before expiry, without extending the original grant.
The annual workspace warns after 29 minutes of inactivity and locks at 30.
Roster and ticket views last up to 10 minutes, subject to earlier server deadlines.
The tab clock includes time in the background and during sleep. On return,
fresh authority and version checks precede restoration of temporary
navigation or eligible form fields. No passport or confirmation is saved. The server must bind
sensitive operations to an approved event and version. Until then, the office
tables are unavailable. The Admin host routes require their own Gateway release.

Open a participant’s details in the protected annual roster to see their
emergency contact name and phone when supplied. These values are excluded
from search, ticket lists and downloads. An older roster response may omit
them.

While a protected table, basic review, room list or manager directory
is visible, the console rechecks the event summary every thirty seconds on a shared schedule. Cached
rows, answers and special needs require a fresh check before expansion.
Switching back from rooms requests a fresh list.

In the new annual workspace, `annualRoomManagement` in
`src/pages/operations/annual-room-feature.ts` is off during Phase 1. The 住宿
button stays in place but cannot open the room desk. Saved room locations fall
back to the roster. Group labels and room information remain readable. Room
allocation and lock controls are deferred, not removed from the server. This is
not an access policy; existing original-entry reviews and legacy desks are
unchanged.

This check does not request another sensitive proof. An authority change,
an unavailable summary after bounded transient retries or a ten-second timeout clears the view and aborts
pending operations. Temporary interruptions can restore in-memory drafts after fresh authorization and revision checks. Search input is debounced locally and never sent as part
of this check. Hiding the page discards the result immediately. The server
remains responsible for authorizing each new read, decision and download.
Only annual events expose the manager list. Supplement deadlines also require
the protected annual form.

### Annual ticket work

Only global or current event managers can enter ticketing. A historical
ticket-only assignment no longer grants access. Managers can record and
update purchases for eligible cases and append attributed notes without a
transfer. Transfer targets must have a current event assignment. Staff notes are shared within the event team.
The reconciliation download requires management access. Before a write
the tab stores only its operation ID scoped to the user and event version.
Check its status on return. Clear an unresolved notice only after verifying
the order with a manager.
Open 機票 and use 新增航班 to set up the first itinerary. Select a name to check the latest passenger details before buying externally. 登記購票 opens the form for one or several passengers. A single itinerary is automatic. For multiple groups choose one itinerary for the transaction or preserve existing mixed assignments after checking the receipt. Existing locked bookings retain their snapshots. Selection alone does not write to Operations. Saving records the fare, locks identity and captures flight details in one transaction. Use 查看紀錄 to update ticket numbers or booking codes. Resolve registration holds in 總覽. Verify uncertain results against the existing operation before any retry.
Under 匯出與對帳, authorized managers can confirm a 12-column 訂票工作表 (one row per authorized passenger, including those without purchases and the latest legacy ticket note) or the 17-column reconciliation (transaction lines without notes). Both use the audited reconcile read, ignore UI filters, exclude new staff notes and use Excel XML with numeric amounts and text identifiers.

### Annual person and ticket workspace

With `ticketRegistrationEnabled`, managers with document access use 總覽,
護照 and 機票 to open the same passenger drawer. Viewing a person only reads
their record. 開始訂票 resumes an office draft. 登記機票 records overseas or
special travel. Wait for 草稿已儲存 before leaving; retry a failed save in the
dialog. Drafts are stored by Operations and can be resumed by another
authorized manager.

總覽 defaults to 已報名. Use 報名狀態 or 待處理 for other applications.
機票 starts with all booking methods and progress states. 家園 lists distinct
home groups, falling back to families only when a person has no home group.
Selecting any listed home matches that person.

Only an explicit `canViewOverseas: true` in the event summary enables overseas
group records and shared workbook management, subject to existing grants.
Members who fly from overseas remain visible under the 海外 booking method.
Excel exports include the authorized active roster regardless of filters.

Overseas travelers enter flights directly without a group preset or payment.
When Operations returns `canChooseArrangement`, select 辦公室代訂 or 自行安排
for each new direction in the individual form. A mixed round trip posts only
the office direction. Existing directions keep their arrangement when edited.
The fee desk uses the server's net fare per office-booked direction. A
round trip counts twice, a mixed or explicit one-way trip once, and a
self-arranged direction never participates. The office control counts
travelers, not legs. A missing charge for an office direction still needs
review before settlement.

Use 登記此航段 for the first half of a split purchase, or 只需要單程 for a
one-way trip. 批次登記機票 records a shared payment, one payment per traveler, or just
the itinerary with 稍後補款. Filter 待補票款 to select matching unpaid
directions. Edit a shared receipt from the fare column, including all its
travelers. The Operations bill command is required before enabling this UI.
A quoted amount alone does not prove payment. Open a
purchased passenger with 編輯機票 even if externally issued flights are still
blank. For separate purchases, enter one direction at a time. Use 編輯航段
to switch between the remaining direction and the existing flight. Confirm
a new advance before saving. The original financial record remains linked. Change fees and platform refunds remain disabled
in the annual desk. The member workbook contains sensitive documents.

### Annual workspace and assisted review (legacy client)

Use 管理名單 to open 總覽. Search the roster or open a name for details.
機票 holds the single passenger worksheet, flight manager and purchases.
The 住宿 tab is disabled for Phase 1. 費用 requires annual finance access.
Only global administrators with form studio access see 報名表單.
場次設定 holds deadlines and access controls. 更多 contains supplemental
lists. Passport details use
the single English name or a complete legacy pair. Search state stays in
memory. Only ticket column preferences are saved in local storage.
In the current annual workspace, use 更多 → 欄位 to adjust optional columns
on the roster, ticket and fee tables at any screen width. Filter 登記狀態 in 機票 and use
the plane beside 匯出名單 for flights. Authorized staff can still open
匯出與對帳 under 更多. Use the page selector to jump within a result.
Keep wide tables inside DataTableFrame with annual-matrix-frame, fitAnnualTable
and AnnualPagination. Verify horizontal scrolling, a visible header and a
reachable footer at 320 and 390 px with 1, 20, 21 and 41 results.
When a roster expires, 重新整理 requests a fresh authorized view.
Manual hiding still allows separately authorized code-only accounting.
Ordinary events keep their basic review and pagination.

The annual roster shows document tasks separately from booking progress.
Older Operations responses can omit `documentTasks` and `officeCases`.
In that case the console uses the existing status column. An assignment is
read-only unless its own order case is available. For overseas and special travel requests, record the
confirmed arrangement or schedule the next contact in Taiwan time. A
contact result does not change the participant's booking authorization.

Before assigning a ticket, open the selected participant's details only
after checking their code. The console verifies a fresh ticket batch against
the selected roster row and initially hides the ticket details. If a query
or update fails, reopen the roster and verify the original order before
taking action. Do not submit the order twice.

Use 核對新版再交辦 if the only remaining ticket issue is a previous
download that predates the verified details. Check the current ticket,
retire the old file and confirm there is no duplicate booking. This path
only accepts the newly queried batch. Existing orders stay in follow-up.

Recording payment or a ticket reported by the platform requires document
access. It leaves the original assignment open. Staff with document access
can verify issuance against the original order and ticket evidence, or
release a voided or absent order with no outstanding balance. These actions
do not charge, refund or contact the platform. Check any subsequent changes
in the issued ticket's tracking panel.

報名與修改期限 uses four exclusive cutoffs in Taiwan time when the event
reports `passportUntil`. After registration closes, the basic and booking
deadline precedes or equals both the overseas passport and lodging cutoffs.
Older events keep their three existing cutoffs. Preview and
confirm only the authorized changes in 場次設定.
In 費用, use 登記費用 for 設定團費 and 登記預收款. For ordinary settlement
use 登記收款 or 登記退款 in the participant row. For a specific deposit,
open the person's details and use 退回指定預收款. The limit is the smaller
of the verified credit and the unreturned amount on the original receipt.
Choose 沖銷錯帳 from an entry or 更多 to preview the effect, select a reason
and confirm. If recalculation leaves unresolved items, resolve them before
settling. A reversal corrects the journal without transferring funds. 更多 contains
欄位 and the authorized 新增代墊人 and 沖銷錯帳 actions. 帳務摘要 opens a
drawer for totals, allocation, history and the current settlement action.
Closing it preserves the list filters, page and scroll position.
Ticket purchases stay in 機票 when unified ticketing is active.

Authorized managers filter passport receipt status in 總覽. The passport
tab reads the selected participant's authorized fields on entry and after
a verified roster renewal. Switching tabs or losing access clears the fields.
Photos still require a separate preview. Other roster views retain their
on-demand read and one-minute timeout. Individual deadline changes refresh the roster
summary. Only full entry and subject IDs can associate the summary with
an Operations participant. Overseas groups appear in the overview even
without member rows and do not feed ticket, fee or export inputs.

The alignment page initially loads counts only. To review a previously
approved group, the same global administrator enters the Taiwan timestamp of
the original query and compares its verified breakdown before confirming.
Staff checks run sequentially, with independent inspection and decision
proofs, up to ten people per run. Keep this tab visible. Expiry, loss of
visibility or any failed response stops the queue. Recheck the totals after
every run. No automatic retries, passport display, export or booking.

### Registration workspace
The annual desk groups tasks by current review, missing passport information,
follow-up and pending changes. Counts may overlap and are independent of search.
Header export remains mounted only with a readable roster and uses the existing
full-event confirmation. Settings retain the separate pause confirmation.

The form editor requires a compatible published Operations client and current
global authority. Supplemental questions and versioned answers are independent
of admission. Protected events support drafts only. Templates contain question
definitions only. Deploy the service and edge contract before enabling the SDK.

### Annual expenses

Open 年會費用 from the registration overview or schedule list, or 費用
from the authorized annual roster. The independent list remains available
until the existing purge deadline, including after the event. Only the
active roster can supply temporary names for a matching event and version.
The journal and exported CSV use codes. If a roster is hidden or
temporarily unavailable, 費用 still opens with codes only. During a
rate limit the affected action shows a countdown. Check the result of a
previous action before retrying. The console never resubmits an uncertain
office command and uses the pending operation ID to find its receipt.

A global administrator or current event manager can perform annual finance
operations for the bound event through the office summary and decision
routes. An ended event can still appear in 年會費用 without an active roster.
The export button requires both registration management and export grants
and a fresh server decision. 管理單場權限 is limited to global administrators and supports
listing and removing assignments through the existing management service.
Additions remain in the live desk. The normal event finance routes and
older annual server mode keep their named permissions.

In 機票 select the passengers on a single receipt. Enter the actual payer and total once. New records distribute whole currency units by passenger and leg automatically. Historical amounts remain unchanged. Registration records the charge in the 費用 ledger. The annual desk does not offer a supplementary charge on the same purchase or new ticket refunds and change fees.

Switching apps or choosing 暫存並回訂票 hides the ledger and clears aliases.
For up to five minutes the same tab can keep unsent codes, dates, leg
selections and numeric input in memory. Returning requires the same
identity, office authority, assignment, event version and ledger version.
Verify the restored values, payment method and confirmation before posting.
Closing the drawer discards its draft. Refreshing, signing out or leaving
the workspace also discards the draft. An actual ticket change can invalidate
it. A submitted command is never restored as editable input.

Use separate internal references for a purchase order (O-0001), each charge
or receipt (T-0001), and an external payer (P-0001). Record actual integer
TWD amounts, passengers, legs and payer. Link changes and returns to the
original transaction. Verify issuance separately in 訂票. The purchase form
does not charge a card, issue a ticket or refund anyone.

In 費用, review exceptions by person and follow the links to 總覽 or 機票.
一次設定 N 人團費 lists everyone in scope and everyone skipped. It covers all
eligible people without an assessment, including those outside the current
filter. Enter zero explicitly for a waived fee. Once blockers clear, the
table shows balances and offers 登記收款 or 登記退款 with the remaining
amount filled in. Adjust it for a partial payment and select 現金 or 轉帳.
Record only actual payments. The desk assigns the transaction reference at
submission. If another payment conflicts, review the refreshed ledger before
recording anything else. The desk never replays a payment automatically.
Find references in expanded history entries or the authorized export.
帳務摘要 links to unsettled people. Once every balance
is zero, 確認結案 rechecks the current version. Reopen to correct a receipt.
The journal retains prior receipts. There is no publication or notice step.
Transactions involving the operator or someone they
assisted require another authorized operator.

### Annual passport name rollout

The current ticket table has twelve columns with one passport name. Load
the compatible Admin reader before switching Operations. The reader also
accepts the previous thirteen-column ticket table, combining only complete
legacy pairs in recorded order. Never infer a surname or duplicate a mononym.
Ticket detail disclosure, reconfirmation, copy and visibility checks retain
the selected participant and revision. Both XML exports show the current
authorized passport name, not an immutable record of a prior ticket spelling.
The separate travel agency handoff still requires approved split fields.
