# Published bulletin frame consumer

Approved scope: use released shared UI 1.0.56 for paper previews; no source content,
saved renderer versions, editor behavior, permissions or other package pins change.

- Pin UI 1.0.56 with registry integrity in the lockfile.
- Run complete tests, lint and build.
- Independently review the complete branch once; open a PR and require all CI.
- Merge through the existing release workflow; verify the deployed index/assets.
- Real 1739–1741 conversion/editor acceptance remains a separate gate.
