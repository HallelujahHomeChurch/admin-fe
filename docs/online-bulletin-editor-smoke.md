# Online bulletin editor browser smoke

CSS scroll geometry needs a real browser; jsdom's `scrollIntoView` mock cannot
verify visibility under the sticky editor header.

## Read-only issue source navigation

Run at a desktop viewport and a compact viewport below the Admin shell's 960px
breakpoint. Use an existing saved draft or read-only incoming revision with a
source-page finding. Do not save, confirm, apply a comparison, or publish it.

1. Open **Issue review**, then scroll to a finding farther down the list.
2. Click **Original PDF**. Verify that the source preview selects the finding's
   actual PDF page and renders its canvas without a checksum mismatch.
3. Verify the complete preview controls remain below the opaque editor header
   and sticky tabs. In browser layout coordinates,
   `.online-preview.getBoundingClientRect().top` must be at least
   `.online-editor > .hhc-tabs > .hhc-tabs__list`'s bottom (allow 1 CSS pixel of
   rounding).
4. Verify that no review checkbox changes and no draft, confirmation,
   comparison, or publication request is sent.

The preview and focused editor controls share the measured shell/header scroll
inset. Do not replace it with a separate viewport-specific hard-coded offset.
