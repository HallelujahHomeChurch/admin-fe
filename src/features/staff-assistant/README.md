# 同工助理與報名 v1 接線

全後台入口與功能盤點請見 [共用助理](console/README.md)。下列為尚未掛載的報名專用契約。A 負責原生報名頁、API、業務權限與快照，B 負責助理入口與接線。報名服務就緒後才接入。

## 報名模組介面

從此目錄的 index.ts 匯入 StaffAssistant、StaffAssistantProps、AssistantContext、Intent、Answer。整合時沿用既有的頁首助理，不增加第二個入口。UI 1.1.61、Operations client 1.1.63、Web client 1.1.60，沒有新增相依。

- context 只傳 module（registration）、page、allowedKeys、hasFilter、dirty、contextVersion。頁碼支援 dash、people、pay、review、assign、scan、notify、tickets、absent、templates。活動名稱未列入 v1，留在原頁。不要傳搜尋字、明細、網址或表單。頁面、活動、資料、身分、角色、篩選、收件快照、開關世代改變時更換不透明版本。原頁保存所有編輯狀態。
- allowedKeys 只供選單顯示。方向選項由 shuttle_out、shuttle_back 決定。audience 與 outstanding 同時存在才會在有篩選時顯示單人提醒。not_registered 同時用於統計和邀請，v1 無法分開標示兩種權利。試辦只對能做兩者的角色傳此 key，或先協議獨立的動作開關。伺服器逐次依動作、用途、範圍重驗權限。
- 選用的 onSuggest(codes, signal) 由 B 以既有同源 CMS client 實作。限已授權 cms:staff-assistant:use 且功能啟用時提供。POST /api/admin/staff-assistant/registration/suggest，application/json，例如 `["back","shuttle","count"]`。只傳 1–16 個核准代碼，不傳問題、身分、業務資料及頁面狀態。回傳解封後的 data，例如 `{"v":1,"action":"summary","key":"shuttle_back","scope":"event"}`。伺服器限時 6 秒，前端 8 秒，切換頁面或撤權須卸載或換版本並傳遞中止訊號。400、401、403、429、503、超時、非預期欄位或不符方向皆回本機選單。模型無權執行查詢，必須由同工再選一次。已知題目優先走本機。
- onRequest(intent, contextVersion) 回 Promise<Answer>。僅傳四欄，組合見 registration/intents.ts 和測試 cases.json。T7、T11、T12 本機處理。未辨識句子若無法完整轉為單一類別的核准詞彙，只列已允許的選項。其餘工作由宿主確認權限及版本，統計由原服務產生，絕不把助理解析結果當作授權。
- 成功回傳例如 `{"status":"ok","contextVersion":"v1","count":2,"balance":6000,"currency":"TWD","asOf":"2026-12-17T08:00:00Z"}`。單一報名費使用台幣整元餘額，排除取消與待審，部分收款仍計入未繳清。不同費目與幣別不得合併。接駁按方向取得意願。資料過細可能識別個人時回 forbidden。查無資料用 empty，錯誤只回 status、contextVersion，例如 `{"status":"stale","contextVersion":"v1"}`。不接收網址、名冊、自由文案。
- T9 先以原服務驗證篩選結果恰為一人，非一人時回 stale 或 empty。currentCount 表示目前名單與未繳清條件的交集，eventCount 表示全活動未繳清人數。0 人停止。T10 僅可接在活著的 T9 後，重驗同一收件快照與版本，回 count 1。即使人數相同，換人仍回 stale。T8 僅限未篩選的邀請。全活動催繳、篩選後邀請及補件通知均未列入 v1 的 15 組，維持原生流程。
- 點選下一步才呼叫 onOpen(intent, contextVersion)。宿主保留未存保護並重驗，過期或撤權可拒絕 Promise（stale 或 forbidden）。成功才切頁，onClose() 僅清理助理。返回名冊、接駁方向、待審與報到功能由原頁管理焦點。P3 依用途帶入核准範本，逐項核對收件快照、管道、時間及冪等鍵。P7 選來源後再建立，不沿用舊網址、日期與個資。助理不執行上述操作。
- 前端請求上限 8 秒，宿主負責取消網路工作。提案最多 120 秒，T10 不延長 T9。缺少版本、支援頁面或可用工作時不顯示入口。

## C0 結論及待接工作

CMS 的工作建議透過官方 Go SDK 連線，設定見 internal/airesponses/README.md。獨立使用助理憑證、模型、限額，未設定則停用。測試只使用替身。資料處理區域、零留存與訓練排除、稽核保存期、獨立身分、金鑰、費率、每日與每月費用上限皆待核准。預算按每人次數、啟用人數、日數、實測輸入輸出量與單價估算。保留原 27–45 人日估計，另估共用 Drawer 改版與消費端驗證 1–2 人日，未含供應商審核、獨立環境與採購。

建議 B 後續才註冊同源 POST /api/admin/staff-assistant/proposals，OpenAPI 路徑 /admin/staff-assistant/proposals。Gateway 僅開放同工後台，核對可信呼叫端、登入、原生角色和活動。限制意圖 JSON 512 bytes，拒絕多餘欄位，不得由瀏覽器指定權限與人數。版本與活動由宿主透過原生授權上下文對應，未完成對應前不能開路由。回應 private、no-store。unsupported 對應 400，forbidden 403，stale 409，empty 200，unavailable 429 或 503，前端一律保留手動操作。

- Decode 驗證 v1。Service.Prepare(ctx, access, raw, prior) 以伺服器最新 Access 驗證，Binding 包含 Actor、Module、Event、Version、Generation。Allows 依用途判斷，Selected、Eligible 分別由原生篩選和受眾條件取得。Proposal.Review(access) 重驗成功才回 Intent。Proposal 為程序內物件，不可序列化當成客戶端票券。跨請求及跨副本須由 A 先設計安全的短效關聯，B 不持有名冊或另建快照。
- 建議配置名稱為 STAFF_ASSISTANT_ENABLED、STAFF_ASSISTANT_REGISTRATION_ENABLED、STAFF_ASSISTANT_NOTICE_ENABLED、STAFF_ASSISTANT_COPY_ENABLED、STAFF_ASSISTANT_GENERATION、STAFF_ASSISTANT_PER_MINUTE、STAFF_ASSISTANT_PER_DAY、STAFF_ASSISTANT_MONTHLY_LIMIT。每次停用與重啟都輪替 Generation。Reserve 使用 2 秒 context，報名助理提案仍需由 B 接共同限額，工作建議本身已在 CMS 實作限額，依同工每分鐘、每日及全站每月原子扣額。拒絕、失效或額滿均不得重用先前提案。Audit 僅傳動作、結果與耗時，由宿主補必要追蹤碼及用量。禁止保留原文、名冊或證件。
- 先驗 P2–P5 的原生查詢與角色，再分別驗 P3 通知、P7 複製。後續按 API、Gateway、已發布 client、掛載、開關順序整合。A 處理報名原生路由與 client。B 處理助理路由與掛載。正式配置另行審查。

## 重現

在 admin-fe 執行 `corepack pnpm test:run src/features/staff-assistant`。執行 `corepack pnpm exec vite --host 127.0.0.1 --port 5198 --strictPort` 後開啟 [合成宿主](http://127.0.0.1:5198/src/features/staff-assistant/test/host.html)。宿主不在正式入口匯入。輸入「可以幫我查回程接駁有多少人嗎？」確認建議後才查詢，切到 unavailable 模式重試會回選單。選 one 測單人、paid 測無交集、changed 測預覽過期，另有 empty、forbidden、unavailable。先填原頁欄位再開啟助理，按 Esc 檢查內容及焦點。後端執行 `go test -race -cover ./internal/staffassistant`。

圖庫對應 aiStart、aiCash、aiDraft、aiCopy、aiPrivacy、aiDown、scope、returnBus、invite、settledGuard、assistDark。使用 Drawer、Button、Field、StatusBadge、EmptyState。aiList、aiReview、unsaved、notice、stale 需待 A 的原生頁面就緒後由 B 驗收。

Chrome 模擬 320／375／412／1360px × 淺深色 × 根文字 100%／200%。將視窗高度縮至 360px，用 Tab、Enter 查未繳、Esc 返回。實測抽屜寬 282／330／360／360px，入口與內文操作至少 44px，Drawer 原生關閉鍵 36px。請 A 評估共用套件增加可選手機滿版與 44px 關閉鍵，保留預設版回歸。不用全域樣式覆寫。實體手機鍵盤、安全區、讀屏播報、併發異動、正式登入與五位新同工交錯試辦尚待驗收。
