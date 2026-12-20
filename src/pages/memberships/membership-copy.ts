export const copy = {
  'zh-Hant': { previous: '上一頁', next: '下一頁', title: '會員管理', create: '建立', member: '會員', church: '教會', status: '狀態', latestUpdate: '最近更新', active: '正式會員', pending: '待確認', ended: '已結束', rejected: '已拒絕', noChurch: '尚未有教會歸屬', unknownMember: '會員資料無法顯示', unknownChurch: '教會資料無法顯示', empty: '目前沒有符合條件的會員。', pendingTitle: '待確認會員', approve: '核准', reject: '拒絕', cancel: '取消申請', actions: '操作', edit: '編輯', loadError: '無法載入會員資料。', retry: '重試', count: '位會員' },
  'zh-Hans': { previous: '上一页', next: '下一页', title: '会员管理', create: '建立', member: '会员', church: '教会', status: '状态', latestUpdate: '最近更新', active: '正式会员', pending: '待确认', ended: '已结束', rejected: '已拒绝', noChurch: '尚无教会归属', unknownMember: '会员资料无法显示', unknownChurch: '教会资料无法显示', empty: '目前没有符合条件的会员。', pendingTitle: '待确认会员', approve: '核准', reject: '拒绝', cancel: '取消申请', actions: '操作', edit: '编辑', loadError: '无法加载会员资料。', retry: '重试', count: '位会员' },
  en: { previous: 'Previous', next: 'Next', title: 'Memberships', create: 'Create', member: 'Member', church: 'Church', status: 'Status', latestUpdate: 'Latest update', active: 'Member', pending: 'Pending', ended: 'Ended', rejected: 'Rejected', noChurch: 'No church affiliation', unknownMember: 'Member unavailable', unknownChurch: 'Church unavailable', empty: 'No members match this view.', pendingTitle: 'Pending members', approve: 'Approve', reject: 'Reject', cancel: 'Cancel request', actions: 'Actions', edit: 'Edit', loadError: 'Unable to load members.', retry: 'Retry', count: 'members' },
  ja: { previous: '前へ', next: '次へ', title: '会員管理', create: '作成', member: '会員', church: '教会', status: '状態', latestUpdate: '最終更新', active: '正式会員', pending: '確認待ち', ended: '終了', rejected: '却下', noChurch: '教会に未所属', unknownMember: '会員情報を表示できません', unknownChurch: '教会情報を表示できません', empty: '該当する会員はいません。', pendingTitle: '確認待ち会員', approve: '承認', reject: '却下', cancel: '申請を取消', actions: '操作', edit: '編集', loadError: '会員情報を読み込めません。', retry: '再試行', count: '名' },
  ko: { previous: '이전', next: '다음', title: '회원 관리', create: '만들기', member: '회원', church: '교회', status: '상태', latestUpdate: '최근 업데이트', active: '정회원', pending: '확인 대기', ended: '종료', rejected: '거절', noChurch: '소속 교회 없음', unknownMember: '회원 정보를 표시할 수 없음', unknownChurch: '교회 정보를 표시할 수 없음', empty: '조건에 맞는 회원이 없습니다.', pendingTitle: '확인 대기 회원', approve: '승인', reject: '거절', cancel: '신청 취소', actions: '작업', edit: '편집', loadError: '회원 정보를 불러올 수 없습니다.', retry: '다시 시도', count: '명' },
} as const

export const reviewLabels = {
  'zh-Hant': { saved: '已處理。', denied: '申請或權限已變更，請重新核對。', queueError: '無法載入待確認申請。' },
  'zh-Hans': { saved: '已处理。', denied: '申请或权限已变更，请重新核对。', queueError: '无法加载待确认申请。' },
  en: { saved: 'Request processed.', denied: 'The request or permissions changed. Check again.', queueError: 'Unable to load pending requests.' },
  ja: { saved: '処理しました。', denied: '申請または権限が変更されました。再確認してください。', queueError: '申請の読み込みに失敗しました。' },
  ko: { saved: '처리되었습니다.', denied: '신청 또는 권한이 변경되었습니다. 다시 확인하세요.', queueError: '대기 중인 신청을 불러오지 못했습니다.' },
}
