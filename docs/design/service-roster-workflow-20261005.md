# 服事表管理：三顧問審查與實作基準

日期：2026-10-05。狀態：API／client／Admin／Gateway 本機實作完成；PR／CI 與視覺驗收另列。

## 目標與邊界

讓有效團契負責人完成選月、建立任務、安排人員、檢查、發布與後續代班／求助處理。
團隊沿用 fellowship OrgUnit；管理權限沿用該團契有效 unit responsibility。
不新增平行角色、名冊、微服務或排程引擎。成員自行協議代班不增加管理員審批。

這輪實作 Admin 完整流程。手機管理本輪只完成可行性評估，不視為已實作或已批准擴充。
既有 App 已推送 hhc-apps；這份審查不修改其分支。

## 審查證據與結論

三位顧問分別檢查產品 UX、前端／共用 UI、API／權限與一致性。
檢查的是隔離 worktree 中實際程式與 canonical contract，未以 mock 畫面推論正式上線狀態。
現有 ServiceRosterPage 是未來 30 天的單筆 CRUD，不是月份排班工作區。
現有 API 支援建立、改派、清空、取消、處理求助與成員代班，尚無草稿／發布契約。

必修問題：

- 切團契仍留舊列；舊 mutation 閉包再次 load 可覆蓋新團契資料。success/error/finally 都要驗證查詢範圍。
- 權限 loading 被當作沒有團契；載入失敗沒有正確重試團契查詢。
- 路由、導航與首頁落點沒有統一的團契管理能力判斷。
- 人名從候選人反查，資格失效者被錯誤顯示為待補；應保留 assignment 的人名與資格異動提示。
- client 丟棄除 412 外的具體錯誤狀態，UI 難以正確處理重試／權限／冪等衝突。
- 草稿若只在列表隱藏，仍可能被 detail、command、自動 reconciliation 或提醒旁路讀取／發送。

## 好的 UI／UX 的可驗收定義

1. 管理者能直接看見日期、聚會、任務、人員與需要處理的項目。
2. 操作保持上下文，點調整不需捲到整張列表底部找表單。
3. 說明只在操作有影響時出現；狀態、命名與版面負責日常引導。
4. 錯誤可恢復，失敗不丟草稿，舊資料不能覆蓋新結果。
5. 一般情況以最少操作完成，清空與取消等有影響的動作明確且可辨識。
6. 鍵盤、窄螢幕、深色與文字放大都可完成主要流程。

## 推薦版面

```text
[團契 ▾]  [‹ 2026 年 10 月 ›]  [時區]       [新增任務] [發布 N 項]
[全部] [待處理 N] [草稿 N]

10/11 日 09:00  主日聚會
  詩歌主領     陳以恩       草稿          調整
  詩歌伴唱     待補         待補          指派

10/18 日 09:00  主日聚會
  詩歌主領     王大明       需要協助      處理
```

- 按日期／聚會分組的緊湊清單；沒有任務的可排場次顯示尚未排班。
- 編輯用共用 Drawer，固定場次上下文；人員用 SearchableSelect。
- 發布用共用 Dialog，精確列出將發布的 N 項草稿及待補／重疊警示。
- 清空人選保留任務；取消任務置於次級操作，不能和取消編輯混用。
- 已發布異動會立即生效。只有存在有效代班時，確認介面才提示該請求會結束。
- 標記求助已處理不改人選。求助時間若需要呈現，先補契約，不從任務時間推測。
- 已取消任務以篩選查看，不算待補。代班中是狀態，不自動等於管理員必須介入。
- 移除常駐表單、頁首規則段落、裝飾 KPI 與日常全頁刷新按鈕；失敗提供就地重試。

## 共用 UI 與前端責任

直接沿用 @hallelujahhomechurch/ui 的 Button/IconButton、Select、SearchableSelect、
Field/Form/FieldError、StatusBadge、DataTableFrame、Drawer、Dialog/AlertDialog、Menu、
Skeleton/EmptyState、Toast。沿用 Admin toolbar、locale 與樣式 token。
不新增日曆或拖拉套件；業務專用編輯器與月份檢視先留在 Admin。

以頁面協調、一個局部讀寫 hook、編輯器及發布確認組件承載必要複雜度，
不要為單頁創建通用排程框架。讀取、保存、發布分開 pending；查詢 scope 包含
teamId、month、displayTimeZone。切換立即清除舊 editor；所有非同步完成路徑驗證 scope。
送出期間鎖定範圍切換，並保留成功寫入但重新載入失敗的明確狀態。

完整讀完分頁才顯示統計／允許發布檢視；失敗不能拿部分資料當整月。
412 保留使用者輸入，載入最新版本供重新確認，禁止自動覆寫。
重試相同意圖沿用 idempotency key；意圖改變則使用新 key。

## 月份與檢查的精確語意

月份區間、日期分組與主要時間顯示統一使用選定 displayTimeZone，預設 Asia/Taipei，
可切換相關聚會時區。用既有 @internationalized/date 計算當地月初至下月月初，
傳 RFC3339 邊界。聚會原始時區不同時在詳情補充；occurrenceDate 始終保留 resolver 原始鍵。
不以 now + 30 days 或瀏覽器本地時區定義月份。

待補只代表已建立但未指派的任務；零待補不代表所有必要崗位都已建立。
本輪只提示目前團契、已載入月份範圍內的同人時間重疊，使用 [start,end) 半開區間。
不宣稱跨團契或全域無衝突；跨月邊界涵蓋不足也不得顯示保證無衝突的文案。
缺額與時間重疊可確認後發布；取消、過期、資格失效、越權與版本衝突阻擋。
管理歷史補登不納此輪日常編排；已取消任務只讀，若需修正歷史另定權限與通知語意。

## API 與發布模型

- 保留現有 /api/operations/me/service 邊界，不另建 admin API。
- CreateInput 增加可選 draft；Admin 新建固定傳 true。省略保持舊 client 立即生效語意。
- Assignment 增加 draft；既有 payload 缺值視為已發布，保持相容。
- includeDrafts 只供目前有團契管理權限者使用，List 與 Get 都需明確授權。
- 草稿禁止成員代班／求助命令；在事件、提醒排程、推播 eligibility 共用入口禁止投遞。
- POST /teams/{id}/publications 接收明確 ids + expectedVersions，限定同團契、去重、最多 100 項。
- 發布全有或全無；重新驗證權限、目前 occurrence、人員資格與版本。
- 先按序取得所有 meeting share locks，再按序鎖 assignment，保持既有鎖順序。
- 新增 publication receipt 小表記錄 actor/key/fingerprint/result，不冒用單筆 assignment receipt。
- receipt replay 先檢查目前權限；同 key 不同 body 拒絕。
- 發布、版本、audit、通知／outbox 與 receipt 在同一 transaction，重試不重複通知。
- 發布後不退回草稿，後續變更立即生效；不新增整月 aggregate 或 pending revision。
- UI 稱發布本次 N 項，不宣稱整月鎖定完成。超出批次上限不悄悄拆批假裝原子。
- 每任務通知沿用既有機制，本輪不宣稱整月摘要通知。

同步 canonical OpenAPI、contract tests、產生型別與 operations-client typed methods。
新 migration 包含治理／DSR 範圍與回復考量；Gateway 三個 host 補 exact path、POST whitelist
及 protected route smoke。feature flags 保持預設關閉，local tarball 不當作已發布套件。

## 沿用上月與場次範本（使用者追加同意）

月份工具列可載入上月班表。預設依同一 meeting 的場次順序對應，使用整個目標月份
決定序號，再排除已過期或已有安排的場次；額外場次沿用最後一場。
也可選上月某一場作為同聚會其他空白場次的範本。確認前逐項預覽日期、任務與人選。
預設只複製任務、人選留空；可勾選保留仍在有效候選名單的人員。
使用原子 drafts endpoint（上限 100），網路重試沿用 key，伺服器再檢查目標未被其他管理者排班。
這是既有班表當作範本，未新增獨立命名範本庫或自動排班演算法。

## 手機管理可行性

架構上適合擴充：Team 已有 canManage，API 已有管理命令與同團契 candidates，
RN 已有登入、版本／冪等基礎與選人 sheet。無需新角色或重寫後端。

推薦第一階段為負責人快速處理：補缺、改派、清空人選、處理求助；取消任務作次級確認操作。
入口放服事頁的管理，只對可管理團契顯示；維持首頁／服事／我的三個 tabs。
管理 route 用局部 state，保留現有會員流程。整月編排、批次發布待 Admin 完成後另設計。

可共用 OpenAPI、型別、命令、錯誤碼、後端權限及一致性規則；web DOM／React Aria 元件
不能直接放進 RN，手機沿用既有 RN／@expo/ui 與品牌風格。
Web 與 SecureStore 登入儲存層各自保留；native command 改用 canonical ServiceCommand 型別。

臨時管理是低至中等增量，主要工作是 native 互動、狀態隔離與真實 API 驗收；
手機整月管理則是另一段 UI／UX 工作，不把它當成增加幾個按鈕。
原計畫 App 不排班仍為當前實作範圍；日後批准手機管理時同步更新原始產品規格。

## 驗證與順序

1. Operations 草稿隔離、原子發布、migration、canonical contract。
2. shared client 產生型別、錯誤處理與發布方法；Gateway route tests。
3. Admin 權限入口、月份工作區、Drawer、檢查與發布完整流程。
4. 桌機／iPad／窄螢幕、鍵盤、深色與真實 API 本地驗收。
5. 手機管理在此設計基礎上另開隔離 worktree 實作（本輪僅評估）。

必要測試：草稿各讀写／通知旁路拒絕；越權／撤權與 receipt replay；混合有效與 stale 項目
全批回滾；發布對 edit/cancel/改期競態；同 key 結果一致且只發一次通知；舊 client 相容；
跨團契慢請求不覆蓋；權限查詢可重試；保存成功而 reload 失敗不重複寫入；月界／DST；
完整分頁與重疊提示；候選资格失效仍正確呈現原人選。

DB integration 只用新建 disposable DB，執行 race suite。Admin 執行 test:run、lint、build，
共用套件執行相關 build/lint/tests/contract checks，Gateway 執行路由與 runtime smoke。
PR／CI／merge／release／正式 migration／實機與推播驗收各自報告，不以設計審查代替。

## 本機驗證記錄與未完成界線

- Operations 完整 PostgreSQL Go race suite、migration／DSR／治理及 OpenAPI contract 通過。
- 已補 publish vs edit/cancel/publish 真實 DB 並發、同 key 並发建立、100/101 上限與草稿 push eligibility。
- Admin 完整測試 834 項通過（--maxWorkers=2）；lint、build 通過。預設併行執行曾有既有 App 測試逾時並影響下一例，降低 worker 後完整通過，未放寬 timeout。
- operations-client build/lint 與 16 tests 通過；Gateway Go tests 與三 host runtime smoke 通過。
- 瀏覽器預覽的文字／DOM載入已觀察，但 screenshot/CDP 互動未成功完成；
  後續 browser security 明確回報使用者拒絕 localhost:5215 存取，已停止所有頁面操作，未繞過。
  因此桌機／iPad／窄螢幕的實際視覺與鍵盤操作驗收仍未完成。
- 本機 preview 使用合成資料；不作真實登入、API部署或通知送達證據。
- 無 merge、release、正式 migration 或手機管理實作；原有 worktrees 均保留。

## 2026-10-08 production readiness follow-up

- Integrated the current main changes across all four feature worktrees; retain
  current Account navigation, recording/weekly features and unit access policies.
- Removed the obsolete global Account 1.0.32 preview override. Regenerated the
  Operations preview from the integrated canonical contract and current client.
- Regression reproduced: label-only save sent `update`, clearing unresolved help.
  Send existing `edit` for unchanged assignees; reassignment remains `update`.
- Regression reproduced: dismissing the editor or unloading lost typed changes.
  Reuse `useUnsavedChanges` for local dismissal, route/unload and scope changes.
- Browser authorization was renewed, but the tool still reports a saved permission
  denial for localhost:5215. Stopped browser actions; settings must be unblocked
  before visual/keyboard/responsive acceptance. No alternate browser bypass.
- Notification worker feature still exists only in the older service MVP branch
  (notification-api 639b3b2); no open notification PR was found. Review/integrate
  that dependency before enabling service push. Never claim delivery from outbox tests.
- Remaining gates: integrated full suites/CI, registry client release, browser
  acceptance, real authenticated API flow, reviewed deployment/config/migrations,
  and live smoke. No merge or release performed.

Fresh local verification: Admin 996 tests / 101 files, lint and production build;
Operations complete PostgreSQL race suite including migration/DSR; client 18 tests,
build and lint; Gateway Go suite all passed. Updated PR CI pending on new heads.


## 2026-10-08 ego-lite acceptance follow-up

- After the user explicitly requested continuing with ego-lite, local preview
  opened successfully in task space 160. Screenshots and pointer/keyboard actions
  worked. The earlier browser-blocked status above is historical.
- Corrected only the temporary preview CSS import order to match `src/main.tsx`;
  the initial unstyled controls were a fixture issue, not a production CSS defect.
- Visually inspected desktop (1470 px), tablet (820 px) and narrow (390 px)
  layouts, including dark publication dialog and editor drawer. No horizontal
  overflow observed at 390 or 820 px. These are browser viewport checks, not devices.
- Exercised edit, dirty-close confirmation, continue editing, save, publication
  review and confirmation, draft count refresh, empty template-target state,
  keyboard Tab in the drawer, Escape dismissal and focus return.
- Fixed the observed dark-mode native month-picker icon contrast using scoped
  `color-scheme: dark`; verified the computed style and resulting screenshot.
- Evidence: `/private/tmp/hhc-service-desktop.png`,
  `/private/tmp/hhc-service-mobile.png`,
  `/private/tmp/hhc-service-mobile-publish-dark.png`,
  `/private/tmp/hhc-service-drawer-dark.png`,
  `/private/tmp/hhc-service-dark-final.png`.
- This fixture renders the actual roster/shared components with a minimal header
  and synthetic data. Full authenticated Admin shell, real API and live push
  acceptance remain open. Successful template creation was not exercised here.
- Notification dependency is now integrated in draft notification-api PR #36,
  including durable outcome retry and default-off deployment configuration.
  Operations callback caller is aligned with `notification-worker`.
- Latest full Admin suite after current-main integration: 1019 tests / 102 files.
  Scoped CSS follow-up: lint and production build passed. No logic was changed.
- No merge, production release, feature-flag activation or live migration performed.
  Registry Operations client replacement remains a production release prerequisite.
