# Admin console refinement QA — 2026-09-06

## Local checks

- Vitest: 42 files, 456 tests passed; lint and production build passed.
- Independent review covered summary state/draft preservation, retention, selector payloads, input surfaces and scroll containment. Follow-up removed the remaining list-frame height floor and aligned search/native select surfaces.

## Real browser measurements

Using the mock development server, wait for each route's rendered workspace/form before measuring:

- At 1470×726, all 19 checked routes had document dimensions exactly 1470×726: dashboard, users, access, data requests, page list, Home, About, Privacy, Terms, news list/new, bulletins, campaigns list/new, schedules list/new, meetings list/new, media sync. Media-sync mock transport displays its load-error state; real selector success is covered by component tests and requires production read-only smoke.
- At 1280×720 and 1920×1080, Home/news/meeting editors did not grow the outer document.
- At 390×844, those editors used natural vertical page scrolling without horizontal overflow (document width 390). About also passed this width check. A 640×360 CSS viewport (large-text/zoom layout proxy, not a real browser zoom assertion) used the mobile layout without horizontal overflow.
- News date group and author input have equal top and 44px height. Both editable surfaces compute to rgb(255,255,255) in light theme.
- Real mouse wheel on news editor: workspace scrollTop 504.5, document scrollTop 0. About previously verified editor scrollTop 800, document scrollTop 0.
- At 1280×500, news table frame ends at y476; pagination y427–475 remains fully visible; table body owns overflow:auto.

## Root cause and policy

The production About editor's document extended to 3881px because absolute screen-reader-only labels inside embedded table Select controls had the document as containing block. Making the editor content positioned contained these labels. The checked-in layout additionally gives desktop shell/workspace/editor a bounded minmax(0,1fr) height chain. Mobile retains normal page scrolling and an accessible section-jump select.

Screenshots timed out in the browser transport; the measurements above are DOM/layout and actual input observations, not screenshot acceptance. Production deployment and authenticated smoke are separate release gates.
