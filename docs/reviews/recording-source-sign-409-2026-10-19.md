# Browser source signing 409 follow-up

The uploader starts up to three Blob block workers. Each independently called
signRecordingSource for the same source at once. Asset deliberately uses
pg_try_advisory_lock in WithSessionLock; a concurrent contender returns
ErrConflict, projected through CMS as HTTP 409. The first rejected worker
cancels its siblings. This can fail before the first Blob PUT.

Browser evidence on 2026-10-19 Asia/Taipei: sign at 13:56:26.439 returned 409
in 100ms, with a sibling cancelled in 102ms; the normal retry repeated the
pattern at 13:56:39.020. Gateway confirmed upstream 409, with CMS request IDs
b007fe3b7d2271ccc7d29265c9498866 and dc7cbbfaef07550bf1e9b2758b9c3038.
The old logs did not retain the specific Asset conflict branch. The overlapping
signing defect is reproduced deterministically, including against the real
PostgreSQL source service with no Event worker, and matches this failure pattern.
Do not claim a historical branch-specific trace that was not recorded.

Both the three-worker uploader (Admin aacf792, 2026-10-02) and Asset session
exclusion predate Event cutover. No Event execution is required to reproduce.
The same original source later resumed successfully and reached ready:
recording 9aeabdcd-9de4-41da-aff4-3b6e6a94530b,
source bda79f40cd6ea1364aa33a4ac1302095,
package 9eef7bf5f909b116e0bee2af6871e5ff.
Preserve it; do not reupload, reset its attempts, publish or delete it.

Serialize only signing within an upload. Retain three concurrent Blob PUTs,
existing bounded PUT retries, source identity/hash/resume checks and durable
completion. A failed signature cancels queued signatures and remains an error;
there is no generic 409 retry, server-lock relaxation or wire change.

Regression: the old uploader fails the delayed mutually exclusive signer and
starts all three signature requests after rejection. The fix passes both cases,
proves three PUTs can still be active together, and retains sibling-abort tests.
Real PostgreSQL diagnostic also reproduces overlap conflict followed by successful
sequential signing without changing source state or running Event workers.

Post-maintenance read-only check: original private source and 1280x720 cover
images remain intact. Existing member VOD decoded 1920x1080 after seek180,
with advancing frames/time, rate1 and no MediaError. No original bytes were sent.
Formal fresh-upload acceptance after deployment is distinct from these read-only
checks and deterministic regressions; do not claim it was performed on this source.
