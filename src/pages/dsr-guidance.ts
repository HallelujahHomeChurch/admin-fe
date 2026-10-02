import type { DSRRequest, DSRChecklistItemInput } from '../lib/api'
import { tw2s } from '../lib/zh-hans'

const english = {
 datasetConfirmed: 'Confirmed', datasetPending: 'Not confirmed', readerCoverageRequired: 'Reader dataset coverage needs verification',
 datasets: { bulletin_watermark_receipt: 'PDF receipts', bulletin_watermark_investigation: 'Watermark investigations', online_reader_receipt: 'Reader receipts', online_reader_validation: 'Offline validations', bulletin_reader_highlight: 'Sentence highlights', bulletin_reader_note: 'Private notes', bulletin_reader_progress: 'Reading progress', bulletin_reader_migration_state: 'Revision migration and conflicts', bulletin_reader_processed_mutation: 'Processed offline operations' },
 followUpNext: 'Review the new handoff or applicant reply in the case history.',
 followUpFilter: 'New handoff or reply', acknowledgeFollowUp: 'Acknowledge handoff or reply', followUpHelp: 'Review the latest assignment or applicant reply in the case history, then acknowledge it. This only clears the follow-up reminder; it does not approve, finish, or notify anyone.',
 profileUnavailable: 'Current Account profile is unavailable. Your draft is preserved; load the latest available case before applying a change.',
 profileCorrected: 'Account name corrected', externalRegistered: 'External request registered', identityRecorded: 'External identity verification recorded', fulfilRecorded: 'Manual work and safe delivery recorded',
 fulfilTitle: 'Record manual fulfilment', fulfilConfirmTitle: 'Record completed manual work and delivery?', fulfilConfirm: 'Record completion', fulfilHelp: 'Record only fully checked scope and work already performed, with the exact public reply already safely delivered. This closes the case; it does not perform the action or send mail. Incomplete coverage stays open.', manualOutcome: 'Manual review result', externalScope: 'Checked external scope', actionProof: 'Action evidence reference', decisionProof: 'Decision or retention evidence reference', deliveredReply: 'Delivered public reply', deliveryProof: 'Safe delivery receipt reference', scopeAck: 'I fully checked the declared scope.', deliveryAck: 'I already completed safe delivery to the verified requester or authorized proxy.',
 verifyTitle: 'Record identity verification', verifyConfirmTitle: 'Record external identity verification?', verifyConfirm: 'Record verification', verifyHelp: 'Confirm that you manually checked the original identity, exact data subject and any proxy mandate. Save restricted references only. This does not bind an account, perform data actions or confirm delivery.', identityProof: 'Identity evidence reference', subjectProof: 'Data subject evidence reference', authorityProof: 'Proxy mandate evidence reference', authorityVerified: 'Proxy authority verified', cancel: 'Cancel',
 identityPending: 'Identity verification pending', authority: 'Proxy authority', authorityPending: 'Proxy authority verification pending', externalSource: 'Restricted source reference', externalContact: 'Contact and deliver replies manually through the restricted source reference. This case does not send automatic mail.', externalReview: 'Verify the original receipt, requester identity and proxy authority through the restricted source reference. Then complete the declared scope and safe manual delivery before recording fulfilment.',
 accountSource: 'View the exact account', replyDraft: 'Draft from saved review results', replyDraftHelp: 'Check and edit this summary. The saved public explanations are included by the server; private evidence is never copied. This does not perform or verify the requested action.', replyDraftHeading: 'Recorded review results:', replyContact: 'For clarification or follow-up, contact support@alive.org.tw.',
 reviewEvidenceRequired: 'Save complete evidence for every required check before recording success. Missing or unsupported checklists need maintainer support.',
 refusalPending: 'The public reason for this legacy refusal needs verification. Confirm the recorded decision and next steps through support@alive.org.tw; do not invent a historical reason.',
 refusalHelp: 'Explain the specific refusal reason and available next steps. Keep private evidence and third-party information out of this public reply; email only links to the recorded decision.',
 received: 'Received at', receiptPending: 'Receipt time needs verification', decision: 'Decision recorded at', decisionPending: 'Decision record needs verification', due: 'Decision deadline', duePending: 'Decision deadline needs verification', finished: 'Processing completed at', notificationSeparate: 'A recorded decision does not confirm notification delivery.',
 confirmedScope: 'Confirmed restriction purposes', legacyScope: 'Legacy restriction: scope was not confirmed. Ask the requester to confirm purposes before any action. Started steps require individual review; do not retry them or replace the plan automatically.',
 restrictionTargets: { subscriptions: 'Newsletter subscriptions only; Web Push remains active', membership: 'Revoke verified and unit membership, roles and responsibilities', personalized_bulletins: 'Stop personalized bulletin access', website_content: 'Manual website content review' },
 reloadDraft: 'Discard draft and load latest case',
 draftChanged: 'This case changed while you were editing. Your draft is preserved; reload and review the latest case before saving.',
 noAdditional: 'Checked; no additional records', additionalAdded: 'Additional data added',
 erasureSupport: 'The account is deactivated. Complete the manual review and contact support for missing information.',
 needInformation: 'Need information from requester', requestInformation: 'Request information',
 requester: 'Requester', unavailable: 'Account no longer available', next: 'Next step',
 manual: 'Complete the manual checks below.', information: 'Waiting for the requester to supply information.',
 failed: 'Resolve the failed step, then retry only that step.', review: 'Review the request and its scope before approving.',
 automatic: 'Automatic processing is running. No manual action is required yet.', closed: 'This request is closed. Review the recorded outcome and any exceptions.',
 description: 'Requested scope', current: 'Current value', requested: 'Requested correction', absent: 'Not provided',
 internal: 'Internal note (not shared with requester)', more: 'Information needed from requester', claim: 'Save notes and information request',
 scope: 'Records and scope checked', response: 'Result for requester', supplement: 'Supplementary data to include in export',
 choose: 'Choose a result', guide: 'What to check',
 export: 'Check records explicitly linked to this account, including website content and data not covered by automatic export. Remove third-party data, add missing data, and explain any retained or excluded records.',
 correction: 'Identify the exact record and requested correction. Apply it through the owning service before recording success. Ask for information if the request is unclear.',
 erasure: 'Approval deactivates the account and revokes sessions first. Check linked website records and retention exceptions, apply manual removal, then confirm this step before final account cleanup.',
 restriction: 'Apply the restriction to the relevant website uses and record necessary uses that remain. Do not interpret this as deletion.',
 attachments: 'Supplementary files', zip: 'Supplementary ZIP', uploadZip: 'Upload ZIP', uploadHelp: 'ZIP only, up to 10 MiB each and four files per case. Review the original files before approval; this page does not provide a file preview.',
 invalidZip: 'Choose a ZIP no larger than 10 MiB.', attachmentLimit: 'The four-file limit is reached. Discard an unused file before uploading another.',
 noAttachments: 'No supplementary files.', attachmentLoadFailed: 'Unable to load supplementary files.', attachmentFailed: 'Unable to update this attachment. Refresh the case and check its scan status.',
 approveAttachment: 'Approve for export', discardAttachment: 'Discard attachment', originalReviewed: 'I reviewed the original ZIP matching this checksum and excluded third-party information.',
 uploader: 'Uploaded by', reviewer: 'Reviewed by', checksum: 'SHA-256 checksum', expires: 'Expires', refreshAttachments: 'Refresh files',
 attachmentStatuses: { uploading: 'Upload in progress', uploaded: 'Awaiting review', approved: 'Approved for export', failed: 'Upload failed' },
 scanClean: 'Safety scan passed', scanPending: 'Safety scan pending', scanUnknown: 'Safety scan status unavailable', scanBlocked: 'Not cleared for export', attachmentExpired: 'This supplementary file has expired. Discard it and upload a replacement.',
 selectCase: 'Select case', batchAssign: 'Update selected assignments', assignmentFailed: 'Some assignments failed. Reload and reselect the cases before retrying.',
 assign: 'Assign or transfer to', updateAssignment: 'Update assignment', activeWork: 'Open cases', mine: 'My cases', search: 'Name, email or case reference', find: 'Search',
 notificationFilter: 'Notification follow-up', notificationFollowUp: 'Verify failed or unknown delivery and arrange follow-up; data processing need not be repeated.', resend: 'Resend notice', resendWarning: 'The previous delivery may still complete, so a duplicate email is possible. This only requeues the notice to the current account email; it does not repeat data processing or renew downloads.', resendBlocked: 'This confirmation is no longer valid. Close it and check the latest case before trying again.', manualContact: 'If this account no longer has a contact address, verify a safe support contact through the shared mailbox. Do not infer an address from a matching name.',
 workQueue: 'Work queue', allWork: 'All work', manualFilter: 'Manual review', informationFilter: 'Waiting for information',
 assignee: 'Assignee', unassigned: 'Unassigned', waiting: 'Waiting', identityChecked: 'Identity verified at',
 awaitConfirmation: 'Waiting for the requester to confirm account erasure.', coverageNeedsReview: 'Some coverage results need verification. Check the scope and evidence before treating this case as complete.', exceptions: 'Exclusions or retention exceptions are recorded. Review the checked scope and reply below.',
 diagnostics: 'Technical diagnostics', otherReason: 'Review the recorded response or diagnostics.', updated: 'Case updated',
 deliveryUnverified: 'Delivery status is unverified; no job receipt was recorded for this notice.', lastStatusCheck: 'Last status check attempt', statusCheckFailed: 'The latest status check failed or its observation window ended; the recorded status may be stale.',
 deliveryStates: { queued: 'Waiting for the delivery service to send.', sending: 'Delivery service is sending the message.', sent: 'Mail provider accepted the message; recipient receipt/read is not confirmed.', failed: 'Delivery failed. Follow up without rerunning data processing.', unknown: 'Delivery status is unknown. Follow up without assuming receipt.' },
 noPreviousNotifications: 'No previous notification rounds recorded.', previousNotifications: 'Previous notification rounds', replacedNotification: 'Replaced by a newer notification; this is the last recorded state.', roundUnverified: 'Round timing needs verification', loadMore: 'Load more', historyError: 'Unable to load notification history.',
 notifications: 'Applicant notifications', automaticRetry: 'Automatic retry', notificationExpired: 'Notification expired. Contact the maintainer to arrange follow-up.',
 notificationStates: { queued: 'Accepted by delivery service; delivery is not confirmed.', pending: 'Waiting to send', retrying: 'Delivery handoff failed; an automatic retry is scheduled.', expired: 'Expired', superseded: 'Replaced by a newer notification' },
 withdrawalFilter: 'Restriction withdrawal follow-up', withdrawalNext: 'Review the pending or failed restriction withdrawal; the original case remains completed.', withdrawalRequested: 'Restriction withdrawal queued',
 actions: { withdraw_restriction: 'Withdraw original restriction', export: 'Export records', correct: 'Correct records', erase: 'Erase records', restrict_processing: 'Restrict processing' },
 events: { 'notification_resent_received': 'Notification resent', 'notification_resent_information-required': 'Notification resent', 'notification_resent_action-required': 'Notification resent', 'notification_resent_completed': 'Notification resent', 'notification_resent_rejected': 'Notification resent', case_assigned: 'Assignment updated', review_reopened: 'Manual review reopened', received: 'Request received', 'information-required': 'Information requested', 'action-required': 'Follow-up required', case_reviewed: 'Case review updated', submitted: 'Request received', approved: 'Processing approved', rejected: 'Request declined', cancelled: 'Request cancelled', erasure_confirmed: 'Applicant confirmed erasure', execution_retried: 'Failed step retried', execution_resolved: 'Manual review recorded', completed: 'Request completed', action_required: 'Follow-up required', review_updated: 'Case review updated', information_requested: 'Information requested', information_supplied: 'Applicant supplied information', supplemented: 'Applicant supplied information', retry_limit_reached: 'Automatic retry limit reached', attachment_uploaded: 'Supplementary file uploaded', attachment_reviewed: 'Supplementary file review recorded' },
 reasons: { DSR_WITHDRAWAL_SUPERSEDED_BY_ERASURE: 'Unfinished withdrawal superseded by completed account erasure', DSR_RESTRICTION_STATE_CHANGED: 'Restriction evidence changed; preview again', DSR_RESTRICTION_WITHDRAWN: 'Original restriction withdrawn; no other tracked restriction remained at execution', DSR_OTHER_RESTRICTIONS_REMAIN: 'Original restriction withdrawn; other restrictions remain', DSR_SCOPE_CONFIRMATION_REQUIRED: 'Scope confirmation required before owner actions', DSR_WEBSITE_ERASURE_APPLIED: 'Website records removed', DSR_WEBSITE_RESTRICTION_APPLIED: 'Website processing restricted', DSR_WAITING_FOR_MANUAL_RESOLUTION: 'Waiting for manual review', DSR_WAITING_FOR_OWNERS: 'Waiting for other data checks', DSR_EXPORT_SCAN_PENDING: 'Waiting for export safety scan', DSR_EXPORT_SCAN_FAILED: 'Export safety scan failed', DSR_RETRY_LIMIT_REACHED: 'Automatic retry limit reached', DSR_ATTACHMENT_SCAN_REQUIRED: 'Supplementary files need a safety scan', DSR_ATTACHMENT_REVIEW_REQUIRED: 'Supplementary files need reviewer approval' },
 owners: { account: 'Account', engagement: 'Subscriptions', notification: 'Message delivery', operations: 'Membership and organizations', asset: 'Files', website_watermark: 'Personalized bulletins', website_manual: 'Manual website review' },
}
const traditional = {
 datasetConfirmed: '已確認', datasetPending: '尚未確認', readerCoverageRequired: '週報閱讀器資料涵蓋範圍尚待核對',
 datasets: { bulletin_watermark_receipt: 'PDF 領取紀錄', bulletin_watermark_investigation: '浮水印調查', online_reader_receipt: '線上閱讀領取紀錄', online_reader_validation: '離線授權驗證', bulletin_reader_highlight: '句子標註', bulletin_reader_note: '私人筆記', bulletin_reader_progress: '閱讀進度', bulletin_reader_migration_state: '版本移轉與衝突', bulletin_reader_processed_mutation: '已處理離線操作' },
 followUpNext: '有新交接或補件回覆，請查看案件紀錄。',
 followUpFilter: '新交接或補件回覆', acknowledgeFollowUp: '確認已查看交接或回覆', followUpHelp: '請查看案件紀錄中的最新交接或申請人回覆，再確認已查看。這只清除待跟進提示，不會核准、結案或發送通知。',
 profileUnavailable: '目前無法取得帳號資料。草稿已保留，請先重新讀取可用的最新案件再套用變更。',
 profileCorrected: '已更正帳號姓名', externalRegistered: '已登錄外部申請', identityRecorded: '已記錄外部身分驗證', fulfilRecorded: '已記錄人工處理與安全交付',
 fulfilTitle: '記錄人工履行', fulfilConfirmTitle: '記錄已完成的人工處理及交付？', fulfilConfirm: '記錄完成', fulfilHelp: '只記錄已完整查核的範圍、實際完成的動作，以及已安全交付的確切公開回覆。此操作會結案，不會執行動作或寄信；涵蓋不完整時請保持待處理。', manualOutcome: '人工查核結果', externalScope: '已查核的外部申請範圍', actionProof: '實際動作證據參照', decisionProof: '決定或保留理由證據參照', deliveredReply: '已交付的公開回覆', deliveryProof: '安全交付收據參照', scopeAck: '我已完整查核所聲明的範圍。', deliveryAck: '我已完成向經驗證的本人或授權代理人安全交付。',
 verifyTitle: '記錄身分驗證', verifyConfirmTitle: '記錄外部申請的身分驗證？', verifyConfirm: '確認記錄', verifyHelp: '確認已人工核對原始身分、確切資料當事人及必要的代理授權。只儲存受限證據參照；不會綁定帳號、執行資料動作或確認交付。', identityProof: '身分證據參照', subjectProof: '資料當事人證據參照', authorityProof: '代理授權證據參照', authorityVerified: '代理授權已確認', cancel: '取消',
 identityPending: '身分驗證待完成', authority: '代理授權', authorityPending: '代理授權待確認', externalSource: '受限的原始收件參照', externalContact: '請透過受限的原始收件參照人工聯絡及交付回覆；此案件不會自動寄信。', externalReview: '透過受限的原始收件參照核對實際收件、本人身分及代理授權，再完成聲明範圍的處理與安全人工交付，最後記錄履行結果。',
 accountSource: '檢視此帳號', replyDraft: '從已儲存查核建立草稿', replyDraftHelp: '請核對並修改摘要。伺服器會加入已儲存的公開說明，不會複製內部證據；建立草稿不會執行或驗證申請的動作。', replyDraftHeading: '已記錄的查核結果：', replyContact: '若需釐清或後續協助，請聯絡 support@alive.org.tw。',
 reviewEvidenceRequired: '必查項目須先儲存完整證據才能記錄成功。清單缺少或尚未支援時，請聯絡維護者確認。',
 refusalPending: '這筆舊申請的公開拒絕理由尚待核對。請透過 support@alive.org.tw 確認決定與下一步，不得補造歷史理由。',
 refusalHelp: '說明具體拒絕理由與可採取的下一步。公開回覆不得包含私有證據或第三人資訊；郵件只提供查看決定的連結。',
 received: '實際收件時間', receiptPending: '收件時間待核對', decision: '准駁紀錄時間', decisionPending: '准駁紀錄待核對', due: '准駁期限', duePending: '准駁期限待核對', finished: '執行完成時間', notificationSeparate: '准駁紀錄不代表通知已送達，請另核對通知狀態。',
 confirmedScope: '已確認的限制用途', legacyScope: '舊限制案件尚未確認範圍。先請本人確認用途；已開始的步驟須逐案核對，不可自動重試或改寫原計劃。',
 restrictionTargets: { subscriptions: '只停止電子報訂閱，Web Push 保持啟用', membership: '撤銷認證會員、單位成員身分、角色及職責', personalized_bulletins: '停止個人化週報存取', website_content: '人工查核指定的網站內容' },
 reloadDraft: '捨棄草稿並載入最新案件',
 draftChanged: '編輯期間案件已更新，草稿已保留；請重新載入並核對最新案件後再儲存。',
 noAdditional: '已查核，無額外資料', additionalAdded: '已補充資料',
 erasureSupport: '帳號已停用。請完成人工查核；如缺少資訊，請透過支援管道聯繫。',
 needInformation: '需要申請人補充資訊', requestInformation: '要求補充資訊',
 requester: '申請人', unavailable: '帳號已不存在或無法取得', next: '下一步',
 manual: '請完成下方人工查核。', information: '等待申請人補充資料。',
 failed: '請先排除失敗原因，再重試該步驟。', review: '確認申請內容與範圍後，再核准開始處理。',
 automatic: '系統正在處理，目前不需人工操作。', closed: '案件已結束，請查看處理結果與保留例外。',
 description: '申請範圍', current: '目前資料', requested: '希望更正為', absent: '未提供',
 internal: '內部備註（不向申請人公開）', more: '需要申請人補充的資訊', claim: '儲存備註與補件要求',
 scope: '已查核的紀錄與範圍', response: '提供給申請人的處理結果', supplement: '加入匯出包的補充資料',
 choose: '請選擇結果', guide: '查核說明',
 export: '查核明確綁定此帳號的紀錄，包括網站內容與自動匯出未涵蓋資料。排除第三人資料，補上缺漏，並說明保留或排除項目。',
 correction: '確認確切紀錄及更正內容，先透過資料所屬功能實際更正，再記錄成功。內容不明確時先要求補件。',
 erasure: '核准後會先停用帳號並撤銷登入工作階段。請查核關聯網站紀錄與保留例外，完成必要的人工刪除後確認此步驟，系統才會進行最終帳號清理。',
 restriction: '實際停止相關網站用途並記錄仍需保留的必要用途；限制處理不等於刪除。',
 attachments: '補充檔案', zip: '補充 ZIP 檔案', uploadZip: '上傳 ZIP', uploadHelp: '限 ZIP，每份最多 10 MiB，每案最多四份。核准前須查核原始檔案；此頁不提供檔案預覽。',
 invalidZip: '請選擇不超過 10 MiB 的 ZIP 檔案。', attachmentLimit: '已達四份檔案上限，請先移除不需要的檔案。',
 noAttachments: '尚無補充檔案。', attachmentLoadFailed: '無法載入補充檔案。', attachmentFailed: '無法更新此檔案，請重新整理案件並確認掃描狀態。',
 approveAttachment: '核准加入匯出', discardAttachment: '移除補充檔案', originalReviewed: '我已查核與此校驗碼一致的原始 ZIP，並排除第三人資訊。',
 uploader: '上傳者', reviewer: '審核者', checksum: 'SHA-256 校驗碼', expires: '到期時間', refreshAttachments: '重新整理檔案',
 attachmentStatuses: { uploading: '上傳中', uploaded: '等待人工審核', approved: '已核准加入匯出', failed: '上傳失敗' },
 scanClean: '已通過安全掃描', scanPending: '等待安全掃描', scanUnknown: '無法確認安全掃描狀態', scanBlocked: '尚未通過匯出安全檢查', attachmentExpired: '此補充檔案已到期，請移除後重新上傳。',
 selectCase: '選取案件', batchAssign: '更新所選案件的承辦人', assignmentFailed: '部分指派失敗，請重新載入並選取案件後再試。',
 assign: '指派或移交給', updateAssignment: '更新承辦人', activeWork: '未結案件', mine: '我承辦的案件', search: '姓名、電子郵件或案件編號', find: '搜尋',
 notificationFilter: '通知待跟進', notificationFollowUp: '請核對失敗或未知的投遞並安排後續通知，不需重跑資料處理。', resend: '重送通知', resendWarning: '前一輪仍可能完成投遞，因此可能收到重複郵件。此操作只將通知重新排程至目前帳號的電子郵件，不重跑資料處理，也不延長下載期限。', resendBlocked: '此確認已失效，請關閉並核對最新案件後再操作。', manualContact: '若此帳號已無聯絡地址，請透過共用信箱核對安全的支援聯絡管道，不可從同名資料推測收件人。',
 workQueue: '待辦篩選', allWork: '全部待辦', manualFilter: '待人工查核', informationFilter: '待申請人補件',
 assignee: '承辦人', unassigned: '尚未指派', waiting: '已等待', identityChecked: '身分確認時間',
 awaitConfirmation: '等待申請人確認帳戶刪除。', coverageNeedsReview: '部分涵蓋結果尚待核對，請確認範圍與證據，不要將它視為完整查核。', exceptions: '本案記錄了排除或保留例外，請核對下方查核範圍與處理說明。',
 diagnostics: '技術診斷', otherReason: '請查看處理說明或技術診斷。', updated: '案件已更新',
 deliveryUnverified: '投遞狀態尚未核對；這筆通知沒有已記錄的通知作業參照。', lastStatusCheck: '最後狀態查詢嘗試', statusCheckFailed: '最近一次狀態查詢失敗或查詢時間已結束，已記錄的狀態可能過時。',
 deliveryStates: { queued: '等待投遞服務發送。', sending: '投遞服務正在發送。', sent: '郵件服務已接受郵件，尚不代表收件人收到或已讀。', failed: '投遞失敗，請安排後續通知，不需重新執行資料處理。', unknown: '投遞狀態未知，請安排後續核對，不可假設已收到。' },
 noPreviousNotifications: '尚無先前各輪通知紀錄。', previousNotifications: '先前各輪通知', replacedNotification: '已由新通知取代；此處保留最後記錄的狀態。', roundUnverified: '此輪時間待核對', loadMore: '載入更多', historyError: '無法載入通知歷史。',
 notifications: '申請人通知', automaticRetry: '自動重試時間', notificationExpired: '通知已到期，請聯絡維護者安排後續通知。',
 notificationStates: { queued: '投遞服務已受理，尚未確認送達。', pending: '等待發送', retrying: '交付投遞服務失敗，已排程自動重試。', expired: '已到期', superseded: '已由較新的通知取代' },
 withdrawalFilter: '限制解除待跟進', withdrawalNext: '查看待處理或失敗的解除操作；原限制案件仍保持已完成。', withdrawalRequested: '已排入限制解除',
 actions: { withdraw_restriction: '撤回原申請的限制', export: '匯出資料', correct: '更正資料', erase: '刪除資料', restrict_processing: '限制資料處理' },
 events: { 'notification_resent_received': '已重送通知', 'notification_resent_information-required': '已重送通知', 'notification_resent_action-required': '已重送通知', 'notification_resent_completed': '已重送通知', 'notification_resent_rejected': '已重送通知', case_assigned: '已更新承辦人', review_reopened: '重新開啟人工查核', received: '已收到申請', 'information-required': '已要求補件', 'action-required': '需要後續處理', case_reviewed: '已更新案件查核', submitted: '已收到申請', approved: '已核准開始處理', rejected: '申請未獲接受', cancelled: '申請已取消', erasure_confirmed: '申請人已確認刪除', execution_retried: '已重試失敗步驟', execution_resolved: '已記錄人工查核結果', completed: '案件處理完成', action_required: '需要後續處理', review_updated: '已更新案件查核', information_requested: '已要求補件', information_supplied: '申請人已補充資料', supplemented: '申請人已補充資料', retry_limit_reached: '自動重試已達上限', attachment_uploaded: '已上傳補充檔案', attachment_reviewed: '已記錄補充檔案審核' },
 reasons: { DSR_WITHDRAWAL_SUPERSEDED_BY_ERASURE: '未完成的解除已由帳號刪除取代，不再重試', DSR_RESTRICTION_STATE_CHANGED: '限制狀態已變，請重新預覽', DSR_RESTRICTION_WITHDRAWN: '已撤回原限制；執行當時無其他已確認的限制', DSR_OTHER_RESTRICTIONS_REMAIN: '已撤回原限制，仍有其他限制', DSR_SCOPE_CONFIRMATION_REQUIRED: '需確認範圍，尚未呼叫資料 owner', DSR_WEBSITE_ERASURE_APPLIED: '已刪除適用的網站資料', DSR_WEBSITE_RESTRICTION_APPLIED: '已限制適用的網站資料處理', DSR_WAITING_FOR_MANUAL_RESOLUTION: '等待人工查核', DSR_WAITING_FOR_OWNERS: '等待其他資料查核', DSR_EXPORT_SCAN_PENDING: '等待匯出檔案安全掃描', DSR_EXPORT_SCAN_FAILED: '匯出檔案未通過安全掃描', DSR_RETRY_LIMIT_REACHED: '自動重試已達上限', DSR_ATTACHMENT_SCAN_REQUIRED: '補充檔案需通過安全掃描', DSR_ATTACHMENT_REVIEW_REQUIRED: '補充檔案需完成審核' },
 owners: { account: '帳號資料', engagement: '訂閱', notification: '訊息投遞', operations: '會員與組織', asset: '檔案', website_watermark: '個人化週報', website_manual: '網站人工查核' },
}
const simplified = JSON.parse(tw2s(JSON.stringify(traditional))) as typeof traditional
export const dsrText = (locale: string) => locale === 'en' ? english : locale === 'zh-Hans' ? simplified : traditional

export function hasDSRExceptions(request: DSRRequest) {
 // Legacy contracts have no typed coverage; recognize only existing owner reasons.
 return ['retained', 'out_of_scope'].includes(request.external_intake?.fulfilment?.outcome ?? '') || request.executions?.some(execution => ['retained', 'out_of_scope'].includes(execution.result_summary.review_outcome ?? '') || execution.result_summary.reason_codes?.some(isExceptionReason)) === true
}

const exceptionReasons = new Set([
 'DSR_REQUEST_OUT_OF_SCOPE', 'DSR_REVIEW_RECORDS_RETAINED', 'ordinary_receipt_retention', 'audit_retained',
 'central_audit_outbox_retained', 'shared_operations_retained', 'relationship_attribution_retained',
 'reservation_history_retained', 'reservation_attribution_retained', 'processing_restriction_retained',
 'dsr_action_result_retained',
])
function isExceptionReason(code: string) {
 return exceptionReasons.has(code)
}

export function hasUnverifiedDSRCoverage(request: DSRRequest) {
 if (request.external_intake && request.status === 'completed') {
  const proof = request.external_intake.fulfilment
  if (!proof || proof.coverage_state !== 'complete' || !['no_records', 'fulfilled', 'retained', 'out_of_scope'].includes(proof.outcome) || proof.safe_delivery_confirmed !== true) return true
 }
 return request.executions?.some(execution => {
  const summary = execution.result_summary
  const codes = summary.reason_codes ?? []
  if (execution.action === 'withdraw_restriction' && execution.status === 'not_applicable' && codes.length === 1 && codes[0] === 'DSR_WITHDRAWAL_SUPERSEDED_BY_ERASURE') return false
  const hasTypedCoverage = summary.coverage_state !== undefined || summary.review_outcome !== undefined
  const verifiedCoverage = summary.coverage_state === 'complete' && summary.review_scope?.trim()
   && ['no_records', 'fulfilled', 'retained', 'out_of_scope'].includes(summary.review_outcome ?? '')
   && (summary.review_outcome !== 'no_records' || !summary.record_count)
  return (hasTypedCoverage && !verifiedCoverage) || codes.some(code => !isExceptionReason(code) && /RETAIN|RETENTION|PARTIAL|EXCEPTION|OUT_OF_SCOPE|MANUAL_REVIEW|UNAVAILABLE|UNRESOLVED/i.test(code))
   || (execution.status === 'not_applicable' && !verifiedCoverage && (codes.length === 0 || codes.some(code => !isExceptionReason(code))))
 }) === true
}

export function dsrEventLabel(locale: string, event: string) {
 const t = dsrText(locale)
 const deadlineEvents:Record<string,string>={deadline_confirmed:locale==='en'?'Receipt and deadline confirmed':locale==='zh-Hans'?'已核对收件与期限':'已核對收件與期限',deadline_extended:locale==='en'?'Decision deadline extended':locale==='zh-Hans'?'已展延准驳期限':'已展延准駁期限'}
 if(event==='extended')return deadlineEvents.deadline_extended
 if(deadlineEvents[event])return deadlineEvents[event]
 const recorded = { restriction_withdrawal_requested: t.withdrawalRequested, follow_up_acknowledged: t.acknowledgeFollowUp, account_profile_corrected: t.profileCorrected, external_intake_registered: t.externalRegistered, external_identity_verified: t.identityRecorded, external_fulfilment_recorded: t.fulfilRecorded }
 if (Object.hasOwn(recorded, event)) return recorded[event as keyof typeof recorded]
 return t.events[event as keyof typeof t.events] ?? t.updated
}

export function nextDSRAction(request: DSRRequest, locale: string) {
 const t = dsrText(locale)
 if (request.executions?.some(e=>e.action==='withdraw_restriction'&&['pending','running','failed'].includes(e.status))) return t.withdrawalNext
 if (['completed','rejected','cancelled'].includes(request.status)) return t.closed
 if (request.follow_up_required) return t.followUpNext
 if (request.external_intake) return request.information_requested ? t.information : request.external_intake.identity_state === 'verified' ? t.fulfilHelp : t.externalReview
 if (request.request_type === 'erasure' && request.status === 'submitted') return t.awaitConfirmation
 if (request.request_type==='restrict_processing' && request.plan_version!==1) return t.legacyScope
 if (request.information_requested) return t.information
 if (request.status === 'action_required') return t.failed
 if (['submitted','in_review'].includes(request.status)) return t.review
 if (request.executions?.some(e => e.status === 'manual')) return t.manual
 return t.automatic
}

export const dsrReviewCoverage = ['complete', 'partial', 'unavailable'] as const
export const dsrReviewOutcomes = ['no_records', 'fulfilled', 'retained', 'out_of_scope', 'unresolved'] as const
const reviewEnglish = {
 sourceHelp: 'This reads Account-owned profile payload counts only. External providers and identity audits are excluded; additional payloads still need safe manual review. Adopting a reference does not complete the check.', sourceProfiles: 'Account identity records', sourcePayloads: 'Payloads needing manual review', adoptSource: 'Use source observation', sourceUnavailable: 'The source is unavailable, changed or unsupported. Do not record this as no records.',
 title: 'Manual review evidence', coverage: 'Coverage', outcome: 'Review result', evidence: 'Private evidence reference', reason: 'Private reason or decision reference', response: 'Explanation for the requester', save: 'Save review draft', choose: 'Choose a result',
 help: 'Record the exact checked source and evidence. Saving a draft does not finish the case. Only fully checked requirements can be completed.', unsupported: 'This review scope needs maintainer support. Refresh the case before completing it.',
 coverageLabels: ['Fully checked scope', 'Only partly checked', 'Unable to check'], outcomeLabels: ['No records found', 'Requested action fulfilled', 'Records retained', 'Outside the agreed scope', 'Still unresolved'],
 scopes: {
  'account-correction': ['Account correction', 'Verify the exact fields and apply the correction through the function that owns the data before recording success. The account link is read-only; keep unsupported changes unresolved and contact the maintainer.'],
  'website-content': ['Website content', 'Check the exact content locations supplied by the requester, including originals, revisions and published content. Do not infer identity from a matching name.'],
  'provider-profile': ['Additional provider profile', 'Check provider profile fields not included in the automatic export. Exclude credentials and third-party information.'],
  'session-history': ['Additional session history', 'Check historical session metadata not covered by the export. An unavailable source is unresolved, not no records.'],
  'case-audit-history': ['Case and audit history', 'Check subject-bound case and audit records. Explain any retained records and exclude other people’s identities.'],
  'avatar-bytes': ['Original avatar files', 'Verify the referenced original files are supplied through approved supplementary files. For Fulfilled, set the evidence reference to supplements/<attachment UUID>.zip for the approved ZIP containing the original image. Metadata alone does not deliver the image.'],
 },
}
const reviewTraditional: typeof reviewEnglish = {
 sourceHelp: '此查詢只統計 Account 內的 profile payload，不含外部供應商或身分稽核紀錄。額外 payload 仍須安全的人工查核；採用參照不會完成查核。', sourceProfiles: 'Account 登入身分紀錄', sourcePayloads: '需人工查核的 payload', adoptSource: '採用查詢紀錄', sourceUnavailable: '資料源無法查詢、已變更或不支援，不能記為無資料。',
 title: '人工查核證據', coverage: '涵蓋範圍', outcome: '查核結果', evidence: '私有證據參照', reason: '內部理由或決定參照', response: '提供給申請人的說明', save: '儲存查核草稿', choose: '請選擇結果',
 help: '記錄實際查核的資料位置與證據。儲存草稿不會結案；必查範圍完整確認後才能完成。', unsupported: '此查核範圍需要維護者協助，請重新載入案件後再確認完成。',
 coverageLabels: ['已完整確認此範圍', '僅確認部分範圍', '無法查核'], outcomeLabels: ['確認無資料', '已完成要求的動作', '保留資料', '不在約定範圍內', '仍待處理'],
 scopes: {
  'account-correction': ['帳號資料更正', '核對要求更正的確切欄位，先透過資料所屬功能實際更正，再記錄成功。帳號入口僅供檢視；沒有可用更正功能時保持待處理並聯絡維護者。'],
  'website-content': ['網站內容', '依申請人提供的確切位置查核原始內容、修訂與發布結果，不以同名推測是同一人。'],
  'provider-profile': ['第三方登入的補充個人資料', '查核自動匯出未涵蓋的 provider profile 欄位，排除憑證與第三人資料。'],
  'session-history': ['補充登入歷史', '查核自動匯出未涵蓋的歷史工作階段資料；資料源無法查詢時應保持待處理，不能填無資料。'],
  'case-audit-history': ['案件與稽核歷史', '查核明確綁定本人的案件與稽核紀錄，說明保留項目並排除其他人的身分資料。'],
  'avatar-bytes': ['原始頭像檔案', '確認已透過核准的補充檔案提供所參照的原始檔；選已履行時，證據參照填包含原始圖片的核准 ZIP 路徑 supplements/<附件 UUID>.zip。只有 metadata 不代表已交付圖片。'],
 },
}
const reviewSimplified = JSON.parse(tw2s(JSON.stringify(reviewTraditional))) as typeof reviewEnglish
export const dsrChecklistText = (locale: string) => locale === 'en' ? reviewEnglish : locale === 'zh-Hans' ? reviewSimplified : reviewTraditional

export type DSRReviewDraft = { key: string } & Partial<Omit<DSRChecklistItemInput, 'key'>>

export function validDSRReviewDraft(item: DSRReviewDraft): item is DSRChecklistItemInput {
 return Boolean(item.coverage_state && dsrReviewCoverage.includes(item.coverage_state) && item.outcome && dsrReviewOutcomes.includes(item.outcome) && item.evidence_ref?.trim()
  && (!['no_records', 'fulfilled'].includes(item.outcome) || item.coverage_state === 'complete')
  && (!['retained', 'out_of_scope'].includes(item.outcome) || (item.reason?.trim() && item.public_response?.trim())))
}

export function hasCompleteDSRChecklist(request: DSRRequest, owner: string) {
 const required = request.review_requirements?.filter(r => r.execution_owner === owner) ?? []
 const items = request.review_items?.filter(i => i.execution_owner === owner) ?? []
 if (!required.length || items.length !== required.length || required.some(r => !Object.hasOwn(reviewEnglish.scopes, r.key))) return false
 return required.every(requirement => {
  const matches = items.filter(i => i.key === requirement.key)
  if (matches.length !== 1) return false
  const item = matches[0]
  const observed = Date.parse(item.observed_at ?? ''), recorded = Date.parse(item.recorded_at)
  return Number.isFinite(observed) && Number.isFinite(recorded) && observed <= recorded && recorded <= Date.now() && validDSRReviewDraft(item) && item.coverage_state === 'complete' && item.outcome !== 'unresolved'
   && Boolean(item.reviewed_by && item.recorded_at && item.observed_at && item.recorded_version > 0 && item.recorded_version <= request.version)
   && (item.dataset_keys ?? []).join('\u0000') === (requirement.dataset_keys ?? []).join('\u0000')
 })
}

// Use recorded outcomes only; the server composes saved public explanations once.
export function dsrReplyDraft(request: DSRRequest, owner: string, locale: string): string | undefined {
 if (!hasCompleteDSRChecklist(request, owner)) return undefined
 const text = dsrText(locale), checklist = dsrChecklistText(locale)
 const lines = request.review_requirements!.filter(r => r.execution_owner === owner).map(requirement => {
  const item = request.review_items!.find(i => i.execution_owner === owner && i.key === requirement.key)!
  return `${checklist.scopes[requirement.key as keyof typeof checklist.scopes][0]}: ${checklist.outcomeLabels[dsrReviewOutcomes.indexOf(item.outcome)]}`
 })
 const draft = [text.replyDraftHeading, ...lines, text.replyContact].join('\n')
 let combined = draft
 for (const item of request.review_items!.filter(i => i.execution_owner === owner)) {
  if (item.public_response) combined = `${combined}\n${item.key}: ${item.public_response}`.trim()
 }
 return draft.length <= 4000 && Array.from(combined).length <= 4000 ? draft : undefined
}

const queueEn={inactive:'Automatic deadlines are off. Cases needing review are excluded from due counts.',title:'Deadline reminders · all cases',due:'Due within 3 days',tomorrow:'within 1 day',overdue:'Overdue',review:'Receipt / policy review',unavailable:'Deadline summary is unavailable; no zero-count assumption was made.',sort:'Decision deadline'}
const queueZh={inactive:'新期限自動計算尚未啟用；待核對案件不納入到期數。',title:'期限提醒・全部案件',due:'三日內到期',tomorrow:'其中一日內',overdue:'已逾期',review:'收件／政策待核對',unavailable:'期限摘要目前無法取得，不能視為沒有待辦。',sort:'准駁期限'}
export function deadlineQueueText(locale:string){return locale==='en'?queueEn:locale==='zh-Hans'?Object.fromEntries(Object.entries(queueZh).map(([k,v])=>[k,tw2s(v)])) as typeof queueZh:queueZh}
