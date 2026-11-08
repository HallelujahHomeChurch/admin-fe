# Online bulletin operator workflow

Approved conversational direction: automated overview first; focused correction for exceptions; authored changes remain a draft until explicit publication. Preserve existing reader identity, confirmation, mapping, permissions and concurrency gates.

The staff's normal task is to see whether the uploaded weekly PDF became readable online. The existing screen opens a full editor with five manual steps even after automatic publication. Use the incumbent admin design and components; this is a scoped Operate refinement.

- Default to a compact overview with processing/publication state and an article title/person table. Published content offers the reader link. Editing stays available through one clear entry; exceptions retain focused review/source navigation and comparison.
- Reduce the progress indicator to source, automatic processing, and publication; show human corrections as an exception, not a routine required stage. Keep exact status and retained-publication context.
- Show Save while editing or unsaved. Show Publish/Publish correction for unpublished changes only. For a clean draft with no unresolved checks, explicit publication intent can perform the existing confirmation before the existing mapping dialog. Reviewable issues still require their existing explicit decisions. No background authored publication.
- Reuse the visibility-aware bounded poller for the full processing window. Allow a bounded handoff to publication after active jobs complete; stop on publication, failure or Incoming. Never resubmit on polling timeout.
- Put source repair and re-extraction behind advanced handling when content exists. Keep recovery, navigation blockers, historical preview, RBAC and version-conflict behavior intact.
- The Simplified edition remains derived/read-only with its existing automatic conversion/publication and recovery controls.

No new wire contract, dependency, model setting or service. Delivery remains separate admin PR/CI/release, after producer correction and latest1746 publication acceptance. Private source data never enters tests or Git. Future unseen uploads and physical-device acceptance remain separately observed.
