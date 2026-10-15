# Mac Studio delivery — 2026-10-15

Status: implementation and local validation, not production rollout or Windows acceptance. Official client 1.0.66 is published; Admin/Website now pin its registry artifact and await their updated CI. Do not enable new features or start formal K4 testing from this document.

## Fixed producers and reviews

| Repository | Review | Implementation commit |
| --- | --- | --- |
| CMS runtime | #225 | 166ff89 (runtime CI passed) |
| CMS interactions/metrics | #226 | c87ae1f66df52f1a97b9fa0f786204f81e70c883 |
| Gateway | #166 | a2b5ebc1fdeaa079c2d718700fd5c0f804446e08 |
| Shared client | #124 merged, v1.0.66 released | 68ade4cea150785964895107aaed96363a8264d2 |
| Account DSR | #157 | 0afd427e6c3335e6acbbef9f790a395e4c0d0b9d |
| Website | #213 | bb9b031c0a8b6b702b3bd4c11865d83a9d618cbe |
| Admin | #238 | This document's branch; see immutable document commit for final UI evidence |

CMS foundation #223/#224 precede #225/#226. Separate PRs and CI/CD remain required for every repository. Consumer worktrees remain preserved; no recordings, stream keys or production settings were changed.

## Validation and limitations

CMS full Go/PostgreSQL, focused race and policy checks pass locally. Real database tests include concurrency, durable output recovery, source exclusivity, media boundaries, DSR fences, private comment visibility, viewing deduplication and bounded signal observations. Account's full DSR integration was rerun with local PostgreSQL/Redis after updating the old coverage fixture. Client package contracts, 116 tests and packed Vite/Next builds pass. Gateway full Go suite, current image build and isolation/response-drain smoke pass.

Admin and Website test/build results are recorded in their review documents. Earlier consumer tests used local built/packed artifacts. Both manifests and lockfiles now pin the official registry client 1.0.66; clean installs replace those development overrides. Updated consumer CI must pass before merge.

Current-viewer/like/comment UI and statistics do not modify player recovery or encoder behavior. New flags remain false. Private DSR video-v1 support must be deployed before enabling social/analytics. Legal text review, authenticated deployed smoke, shared-NAT/HTTP load and cloud-cost measurements are not claimed complete. Local DB burst numbers are not production capacity claims.

## Windows contract remains frozen

K4: `k4-2026-10-15.rc1`.
Fixed handoff: https://github.com/HallelujahHomeChurch/hhc-web-api/blob/5e8c33ec1b3ca5628605fab0a578ca8312d67d1d/docs/obs-capture/studio-v2/windows-handoff.md
Manifest SHA-256: `e984a5a54b80c817ba701f6923d73c02b57bf9c5b7d238f15442543c5ae18464`.
B1/C1/inventory 1, 30000/1001 fps, 900 frames/30.03 seconds, digest, idempotency and media verification are unchanged.

## Copyable Windows continuation

Mac 已完成這輪平台／介面實作與本機驗證並開 PR；共用 client 1.0.66 已合併發布，但平台與前後台尚未部署，不可據此開始正式 K4 驗收。請沿用已收到的固定 K4 文件與 manifest；本輪控制室 tabs、返回、留言及統計不要求修改 OBS wire 或媒體格式。

可繼續外掛本機／CI：固定金鑰、outputSessionId 持久化、open 回應遺失重試、重啟接回原 capture、已終結輸出不得重選場、來源／容量衝突與既定錯誤恢復。不要要求 OBS 選場、輸入標題或增加公開開播按鈕。

阻擋：Mac 正式部署、前後台整合 CI／smoke、正式功能開關確認尚未交付。收到下一份含實際 revision/digest/flags 的正式就緒通知後，先確認當時不是聚會期間且授權仍有效，再做最小直接／預排短場與雙 Console 衝突驗收；不重跑已通過的長場和播放器全套。

回報固定 plugin commit、capture/recording ID、含時區時間、ACK 公開邊界與解碼／播放位置證據。歷史 379/388 秒延遲、弱網 seek 等證據保持原判定。不得刪除診斷錄影、重設金鑰或以手動發布取代自然結果；不得回傳憑證或 signed URL。

## Official package release

PR #124 merged at 2026-10-15 20:41:10 Asia/Taipei (12:41:10 UTC). Tag `v1.0.66` points to `68ade4cea150785964895107aaed96363a8264d2`. [Release run 38736582097](https://github.com/HallelujahHomeChurch/frontend-platform/actions/runs/38736582097) succeeded. Registry readback confirmed `hhc-web-client` 1.0.66 with integrity `sha512-mDLHTydiwnj+S3d8fBtRE/h0U4fMCKDD9wOOTr02DsRtObYHD0O6liqqDLrRfSH7LCBDPrgrMXpBunlNElk8kg==`. This is a package release, not a platform deployment or Windows acceptance.
