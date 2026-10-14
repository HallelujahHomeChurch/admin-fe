# K3 publication, ended-replay and Console finalization follow-up

Evidence cutoff: 2026-10-14, Asia/Taipei (UTC+8). Read this together with the
fixed Windows report:
https://github.com/HallelujahHomeChurch/hhc-obs-plugin/blob/4bdb86f70904e2db40964e7063483783b2cdb096/docs/reviews/windows-k3-mac-followup-2026-10-14.md

## Preserved contracts and ownership

K3 `k3-2026-10-14.rc1`, B1 `b1-2026-10-10.rc1`, C1 `c1-2026-10-08.2`, inventory
schema 1, 30000/1001 fps, 900 frames / 30.03 seconds, digest, idempotency, full
media validation and member authorization remain unchanged. No scaling, event
bus, cloud transcoding or CLI/OBS wire change was introduced.

Frozen contract commit: `27337f71a50472b9b848af16ef6d8205749baa0d` in hhc-web-api,
`docs/obs-capture/key-only-ingest-v1/`:

- `contract.md`: SHA-256 `9b4706092921fd96a37c0b616da7858e325a03340e112d8dc81514106dbdf423`.
- `openapi.snapshot.yaml`: SHA-256 `f85eb10aee6c88676113454c9f7e61792309a60005eb27736049bc306bd196b6`.
- `wire-fixtures.json`: SHA-256 `e46f1df639956e54fc0fd165b194f0bef53eb52641b8df1b498a1d8f2940961f`.

## 1. First automatic publication: diagnosed and naturally recovered

Recording `b7a8d3f4-54cc-4a69-88b6-ccda0d8b7136`, capture
`63163a8265f4f2cc31f97bfddec93665`, public `[0,14)`.

The image generator's 50% sample landed 2.842170943040401e-14 seconds before a
30.03-second fragment boundary, leaving no decodable frame at that offset.
Ordinary auto and live-auto VOD image jobs exhausted their three attempts while
the live source thumbnail was already ready. Publication waited for the inherited
VOD thumbnail, before its independent Account permission check. Start sequence
zero is not the cause; both the arithmetic reproduction and Windows' successful
`[0,47)` outage field disprove that inference.

Asset #104 snaps optional image sampling within 1e-9 seconds of the measured
boundary to the next fragment. Media validators and segment rules are unchanged.
Migration 041 grants one bounded fresh three-attempt budget only to affected
failed auto/live-auto jobs for ready, unexpired, unrevoked, undeleted B1 packages.
Both preview reads selected exactly two derivatives belonging to this first field;
all original attempts, identities and object keys were retained. An old-image
worker attempt failed during rollout; subsequent new-image attempts succeeded.

CMS #219 clears an inherited-ready publication backoff only while automatic
publication is pending. Existing permission, cancellation, generation, media and
exactly-once publication/notification fences remain in force. This field inherited
its cover before the new CMS rollout, so its old backoff remained until the normal
publication loop; the new wakeup did not retrospectively remove that wait.

Actual first-field stages (2026-10-14 UTC+8):

| Stage | Time |
| --- | --- |
| Stop accepted | 10:56:44.095812277 |
| Seal accepted | 10:57:51.836961 |
| Media ready persisted | 10:59:42.370251 |
| Original live cover ready, SQL transaction time | 10:52:53.566931 |
| Inherited VOD cover ready, SQL transaction time | 13:18:35.297879 |
| Cover selection audit | 13:18:43.488711082 |
| Ordinary automatic candidates ready, SQL transaction time | 13:23:21.606846 |
| Publication permission checked | 13:29:28.653278741 |
| Automatic publication audit | 13:29:28.653278841 |

Cover transaction times derive from successful Finish's `next_attempt_at - 5 minutes`
(SQL `now()`), not a separately persisted wall-clock commit instant.
Final state: archived / published / version 3, automatic attempts 8, next attempt
null, one publication notification. No manual publish, recreate, cancel, delete,
Stop/seal replay, duration adjustment or re-upload was performed.

Selected inherited cover `7da9d43b51c5d9cb6f1db7462012c771-1` and original live cover:
both 65539 bytes, SHA-256
`01816b45b363ac1701cd6cd24ef2b947e0d75351d4d5f77d90b8e69108629785`.
Production original-URL VOD decoded at 13:37:12.807: 854x480, duration
420.41999999999985, four decoded frames, no MediaError. This is playback smoke,
not a complete watch or precise startup-time measurement.

Second comparison field `21edf722-0533-4081-a416-580ab69517f6` was not a publication
failure: media ready 11:13:59.451790, inherited cover ready SQL time
11:16:20.173227, selected 11:16:43.180648186, automatically published
11:17:43.477818008. Windows' 11:20:16.797 observation was an upper bound.
Seal-to-publication: 5m22.169135008s; ready-to-publication: 3m44.026028008s.
Live/VOD cover identity remains 64114 bytes, SHA-256
`9766b863f7bd6f54cf6659890befbbc7f62ed6ebbb0d07dde21afe655d6c21de`.

## 2. Ended-live replay: source-rebuild error presentation fixed, field retest pending

Website #211 separates planned quality-source rebuilding from terminal errors.
Observed decode/media errors during that rebuild receive at most 30 seconds of
recovery grace; persistent errors still surface. Network/authorization and unknown
fatal failures remain immediate. Slow buffering alone does not get a new timeout.
The held frame/loading state ends only after media is ready and saved position is
restored. Timers clear on success, failure, teardown and rapid switching.

Actual historical error emitter cannot be recovered from sparse Windows samples.
Code-path tests reproduce the transient media-error case. Player tests: 83 passed;
full CI/release passed. Real Chromium synthetic 29.97 ENDLIST testing decoded
480p EOS, then 1920x1080 at Home; Auto rebuilt at time 6 while paused with rate
1.5, no false alert. Production second VOD smoke decoded 854x480 / 210.21 seconds.
These checks do not replace true OBS ended-live replay acceptance.

## 3. Console stale instruction: UI-only correction

The control room unconditionally displayed the old instruction to stop capture in
OBS during both end_pending and processing, including after accepted Stop/seal.
That text and the same instruction in End confirmation are removed in all three
locales. Confirmation explains that recording processing follows End and other
OBS outputs continue. Existing ending, processing, awaiting-publication and
attention states remain; no backend polling, commands or contracts are changed.

The focused original-page polling regression covers end_pending -> processing /
validating -> ready -> archived / published and confirms that no stop-OBS
instruction appears. End confirmation retains its explicit confirmation gate.
Admin CI, merge/release and deployed static-asset proof are recorded in the final
handoff response rather than predicting them here.

## Fixed producer/Website deployment proof

Confirmed 2026-10-14 13:37:53.470116 UTC+8:

| Service | Merge/deployed commit | Revision | CI / release run |
| --- | --- | --- | --- |
| Asset | 57322952a2ec5d5a45f886794cb73adc17bdf5f6 | asset-api--0000093 | 38512403100 / 38513683475 |
| CMS | 9407873882a70cc70d9a2d03d9b810a131d19eb6 | hhc-web-api--0000194 | 38511244363 / 38513685530 |
| Website | 8c15a85e7a9326a807eea23c8e746ab6d1e2469f | hhc-web--0000207 | 38511245332 / 38511640612 |

Actual digests:

- Asset: `sha256:61cebb53da09f518a72bf2aecd7c428e670c83c1f80941995b14cbf920ad0ea0`.
- CMS: `sha256:0469a2d598ec32c720271bebe9de8710f7a41e0a2d08c21233cf8e784583ef17`.
- Website: `sha256:0d3a0e4ab0c652cc3e62be1b471d95f368f9dc20ff0706f55e0ea3982d2ecfa2`.
- Recording worker: `sha256:deee0900b4f14b2f877b51e4b86e4db30460ec2e2f2316d07d6a07e7b0d6f04c`.

Asset and CMS are healthy/running with 100% ingress traffic. Website is a healthy
private Dapr runtime without an ingress split; public/member routes returned 200.
BROADCAST_WRITERS_ENABLED=true; ASSET_RECORDING_HLS_ENABLED=True;
ASSET_RECORDING_SOURCE_ENABLED=True. Worker remains 4 CPU / 8 GiB, once per minute.
No key/token/permission/feature-flag change was made.

Earlier immutable detailed fix document:
https://github.com/HallelujahHomeChurch/asset-api/blob/57322952a2ec5d5a45f886794cb73adc17bdf5f6/docs/reviews/windows-k3-publication-replay-followup-2026-10-14.md
SHA-256 `0c9fa0c7e6f4173b79d83e1761bcf6434a653d130778b25458edcf3fd7cf5cb0`.

## Targeted Windows continuation

1. Before true OBS, confirm current meeting times, continuing authorization and
   that the single HHC input is free. Preserve currently installed plugin identity;
   report the actual commit, not merely the candidate package.
2. Without a new capture, read the retained first field's natural published state,
   same URL and cover bytes. Do not re-upload, manually publish, reStop/reseal,
   recreate or delete either retained comparison field to obtain a pass.
3. Use one new disposable short capture for ended-live replay, since the second
   field is now VOD and its original replay window expired. If necessary select
   auto-publication off at creation to keep the replay window; never alter the
   retained fields. Keep original Console/member tabs without reload.
4. Confirm Console End leaves global OBS/YouTube/local recording alone. Through
   accepted Stop/seal, processing, ready and publication, the original Console
   must no longer ask to stop OBS. Preserve diagnostics for actual failures.
5. Test natural 480p EOS -> Home -> 1080p -> Auto; separately test a nonzero paused
   position and 1.5x. Record actual videoWidth/videoHeight, decoded-frame count,
   currentTime, duration, paused, playbackRate, MediaError and visible alerts/frame
   retention at each transition. Recovery must not overwrite DVR/pause/position.
6. Report capture/recording IDs, timezone-qualified times and each stage result.
   Do not estimate exact switching latency from sparse polling samples.

Latest Windows 16-minute process-outage field
`f6d3c5a8-d79b-41a6-add1-268eaccaa6e0` / `44e833a888b7bb57c3ee6d40612192ca`,
public `[0,47)`, resumed, became ready at 13:06:16 UTC+8 and naturally published
observed 13:10:53.804; same-URL VOD/cover passed. Windows cleaned that completed
disposable field and retained local evidence. Do not recreate it or repeat its
completed acceptance merely for this correction.

Retain both first/second fields through the targeted comparison; no cleanup is
authorized by this document. Designated read-only and formal church recordings
must never be deleted. Normal OBS + YouTube workload recovery, weak-network ABR,
DVR/pause/rate, five-minute outage/ten-minute catchup, expiry/revocation and 2.5-hour
work remain separately gated by Windows. Keep original 379/388-second lag and
32.730-second uncached weak-network seek evidence; these fixes do not pass them.

Additional platform risk observed during read-only diagnostics at 13:30:
PostgreSQL rejected connections with SQLSTATE 53300 (reserved slots), also present
in an Asset derivative outbox warning. Configured max_connections=50; peak active
connections reached 39. Later reads/playback succeeded. Cause and pool/capacity
remediation are not yet established; no scaling or connection killing was done.
This is not proven as the root of the retained publication/image or replay issues.

Never include keys, credentials, cookies or signed media URLs in reports.
