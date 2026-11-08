# Bulletin workflow overview implementation plan

> Use superpowers:executing-plans inline, with one fresh whole-branch review at completion.

Spec: docs/superpowers/specs/2026-11-08-bulletin-workflow-overview-design.md

1. RED tests for default published overview/article-person visibility, no redundant publish, and explicit clean-draft publication intent. Reuse blockText and typed state.
2. Implement overview, conditional editor/review/compare access, three-stage progress, progressive advanced actions and locale copy using existing components/tokens.
3. Preserve the existing confirmation/mapping boundary while allowing explicit clean-draft publish intent. Extend bounded job polling and publication handoff; test conflict, failure, timeout and recovery behavior.
4. Run complete test:run, lint and build with manifest Node/pnpm. Inspect desktop/narrow view together once, fix the resulting batch and confirm once. Run Impeccable detector once.
5. One independent branch review; fix Important/Critical with RED→GREEN. PR/allCI/merge/normalrelease/live acceptance after producer publication. Archive evidence and remove only this task's clean temporary checkout.

Keep source/CI, release, live reader state and future-week/device observations distinct. User has already approved implementation and ordered delivery; no additional routine approval is required.
