# Simplified publication consumer acceptance

This guide records the historical candidate experiment at Admin `ea11f8c` and
SDK `c66a796`, using tarball SHA256 `6be4a658db7cc048569b7afc325ea8ae8899bca2191782f25c81688f4b9e9df7`.
Its manifest and lock used the formal `hhc-web-client` 1.1.36 baseline while the
isolated installation used different, unpublished candidate bytes. Replay these
commands from that archived Admin commit; the historical verifier pins remain
unchanged. Current formal-registry installation and CI require their own exact
version, artifact and validation evidence; this experiment does not replace them.

Use Node 24.22.1 and pnpm 10.12.1. Obtain the independently reviewed immutable
producer commit and exact tarball SHA256 from its release evidence, then run:

```sh
node scripts/verify-simplified-publication-candidate.mjs \
  --source /path/to/admin-checkout \
  --producer /path/to/reviewed-sdk-checkout \
  --tarball /path/to/reviewed-sdk.tgz \
  --producer-commit EXACT_REVIEWED_COMMIT \
  --sha256 EXACT_REVIEWED_TARBALL_SHA256
```

The verifier rejects mismatched commits, artifact bytes, dirty producer package
source and non-regular source entries. It creates a fresh snapshot, preserves
source modes, hashes its paths/modes/bytes, installs the frozen baseline and then
the exact captured candidate bytes. It restores snapshot manifests and compares
every installed package file with the captured archive. The source checkout's
manifest, lock and installed registry baseline are unchanged. Evidence identifies
the actual installed package digest and candidate status. `--prepare-only` supports
running full verification, policy checks and browser acceptance independently in
that same snapshot. `--allow-dirty` is limited to interim diagnosis and explicitly
labels its output unreviewed; it is not final release acceptance.

Start Vite from the verified snapshot with a local address. Browser acceptance
uses a separately installed Playwright 1.63.0 and the prepared Chromium runtime:

```sh
node scripts/accept-simplified-publication-candidate.mjs \
  --base-url http://127.0.0.1:5182 \
  --playwright-path /path/to/playwright/index.mjs \
  --evidence /path/to/snapshot/candidate-evidence.json \
  --output /tmp/simplified-publication-browser-evidence
```

Every viewport starts with a fresh browser context and navigates directly to the
Detail page, then independently exercises both Traditional and Simplified editors. All Account and CMS calls are synthetic
local interceptions; no real bulletin, token, notification or feature activation
is used. Assertions cover four separate channels, cold Detail stylesheet loading,
1440/390 layout, keyboard Escape/Enter and qualified Advanced takeover of an active automatic operation on both surfaces, an unknown response after a committed
publication, reload, exact original request replay despite changed source, absent
Local and disabled new-operation capability. Only two recovery POSTs occur: one
original request and its exact original replay. No other product or notification
mutation occurs. The historical receipt remains separate from current availability.

## Staged consumer release

1. Keep the existing published SDK/Admin baseline available. Complete independent
   producer and consumer reviews, candidate suites, policy checks and synthetic
   browser evidence without changing runtime features or real content.
2. After separately approved compatible CMS/Gateway rollout, retain the Simplified
   recovery capability off and confirm all writers use the compatible contracts.
3. Authorize the new SDK publication, verify its immutable registry artifact, then
   update only the consumer's exact version and lock. Run required CI against
   those registry bytes; candidate acceptance does not substitute for this gate.
4. Review the staged deployment, rollback and capability decisions independently.
   Deploying, enabling recovery, and performing human/member/content acceptance
   each require their own release authorization. The existing real unpublished
   bulletin is not changed by these tests.

Permission, CAS, source lineage, receipt identity and notification deduplication
remain server responsibilities. UI controls preserve the exact confirmed tuple
and key; they do not bypass those boundaries or create conversion/layout work
when recovering saved publication evidence.
