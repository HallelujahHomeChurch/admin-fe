# Bulletin publication controls implementation

Base Admin66281846c8dac8e4d73d62aa7b91d6b380e517a3; source branchfix/bulletin-publication-controls-ui-20261113. Parent owns coordinator assignment and approved design. Canonical FeatureBUL-02 https://github.com/HallelujahHomeChurch/hhc-planning/issues/8 . Project status unavailable: Resource not accessible by integration; do not infer sync.

1. Add reproducible isolated candidate verifier pinned to producer e83a726a39e72006ddf42801393b56e19660fac3 and tarballSHA25632bcd5f8b5b213e6d90739f589e0521f65cc8d8d94badcfca4b52a2c889efbc8. Install frozen registry dependencies first, local pack only in verification copy, restore manifests before checks and label candidate results. Never publish or alter CI.
2. Test then implement explicit publish options, default-off capabilities, durable reason/time and typed CmsApi forwarding. Preserve legacy options when unsupported and notification policy.
3. Test then implement qualified-draft recovery confirmation, scoped minimal pending idempotency metadata, exact receipt validation, uncertain-result replay, conservative blocker handling and explicit current-state refresh. No automatic write/re-extraction.
4. Test then implement five-phase presentation plus monotonic/source-bound snapshot handling in Detail/editor. Semantics use automation.update; assembly is not semantic acceptance. Test unknown totals, delayed snapshots, source change, terminal re-entry, transport failure and channel independence.
5. Update synthetic mock behavior, run focused/full candidate tests with bounded workers, candidate tsc/lint/build and mock browser checks. Compare registry build separately without weakening checks. Fresh read-only review; source PR remains draft/unmergeable until actual SDK publication and registry pin/lock.

Every test change observes a failing test before implementation. No production calls or package publication. Exact candidate versus registry evidence is recorded separately. No source push to PR318.
