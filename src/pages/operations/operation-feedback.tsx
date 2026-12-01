import { Button } from '@hallelujahhomechurch/ui'

import { useLocale } from '../../preferences/locale-context'

const copy = {
  'zh-Hant': { invalidWeeklyRange: '每週時段的結束時間須晚於開始時間，且每次須少於 24 小時。', reviewContact: '請申請人先到教會帳號驗證 Email，再處理這筆申請。', pending: '送出中…', saved: '已儲存變更。', failed: '無法完成操作，請再試一次。', conflict: '這項變更與既有資料或時段衝突。', stale: '此項目已更新，請重新載入後再試。', reloadFailed: '無法載入最新資料，請再試一次。', loading: '載入中…', reload: '重新載入', invalidRange: '結束時間須晚於開始時間，且時段不得超過 366 天。' },
  'zh-Hans': { invalidWeeklyRange: '每周时段的结束时间须晚于开始时间，且每次须少于 24 小时。', reviewContact: '请申请人先到教会账号验证 Email，再处理这笔申请。', pending: '提交中…', saved: '已保存更改。', failed: '无法完成操作，请重试。', conflict: '此更改与现有数据或时段冲突。', stale: '此项目已更新，请重新加载后重试。', reloadFailed: '无法加载最新数据，请重试。', loading: '加载中…', reload: '重新加载', invalidRange: '结束时间须晚于开始时间，且时段不得超过 366 天。' },
  en: { invalidWeeklyRange: 'Each weekly occurrence must end after it starts and last less than 24 hours.', reviewContact: 'Ask the requester to verify their email in their church account, then retry this decision.', pending: 'Submitting…', saved: 'Changes saved.', failed: 'Unable to complete this action. Try again.', conflict: 'This change conflicts with existing information or a time slot.', stale: 'This item changed. Reload it before trying again.', reloadFailed: 'Unable to load the latest information. Try again.', loading: 'Loading…', reload: 'Reload', invalidRange: 'The end must be after the start, and the time slot must be no longer than 366 days.' },
  ja: { invalidWeeklyRange: '毎週の終了日時は開始より後にし、各回を24時間未満にしてください。', reviewContact: '申請者に教会アカウントでメールアドレスを確認してもらい、再度審査してください。', pending: '送信中…', saved: '変更を保存しました。', failed: '操作を完了できませんでした。もう一度お試しください。', conflict: 'この変更は既存のデータや時間帯と重複しています。', stale: 'この項目は更新されました。再読み込みしてからお試しください。', reloadFailed: '最新情報を読み込めませんでした。もう一度お試しください。', loading: '読み込み中…', reload: '再読み込み', invalidRange: '終了は開始より後、期間は366日以内にしてください。' },
  ko: { invalidWeeklyRange: '매주 종료 시각은 시작 이후여야 하고, 각 일정은 24시간 미만이어야 합니다.', reviewContact: '신청자가 교회 계정에서 이메일을 인증한 후 다시 처리해 주세요.', pending: '제출 중…', saved: '변경 사항을 저장했습니다.', failed: '작업을 완료할 수 없습니다. 다시 시도하세요.', conflict: '변경 사항이 기존 정보 또는 시간과 충돌합니다.', stale: '항목이 변경되었습니다. 다시 불러온 후 시도하세요.', reloadFailed: '최신 정보를 불러오지 못했습니다. 다시 시도하세요.', loading: '불러오는 중…', reload: '다시 불러오기', invalidRange: '종료 시각은 시작 시각 이후여야 하며 기간은 366일을 넘을 수 없습니다.' },
}

export type OperationFeedback = Exclude<keyof typeof copy.en, 'reload'>

export function OperationNotice({ id, state, onReload, reloadConflict }: { reloadConflict?: boolean; id?: string; state: OperationFeedback | null | undefined; onReload?: () => void }) {
  const { locale } = useLocale()
  if (!state) return null
  const labels = copy[locale]
  const status = state === 'pending' || state === 'saved' || state === 'loading'
  return <div className={status ? 'operations-action-feedback' : 'operations-action-feedback error-notice'}>
    <span id={id} role={status ? 'status' : 'alert'}>{labels[state]}</span>
    {onReload && (state === 'stale' || state === 'reloadFailed' || (reloadConflict && state === 'conflict')) ? <Button size="sm" variant="secondary" onPress={onReload}>{labels.reload}</Button> : null}
  </div>
}
