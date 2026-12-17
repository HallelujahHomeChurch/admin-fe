import {
  canReviewEmailCorrection,
  hasCapability,
  hasPermission,
  routeCapabilities as grants,
} from '../../../lib/access-control'
import type { useAuth } from '../../../auth/auth-context'
import { recordingTraceEnabled } from '../../../auth/runtime-config'
import { reservationListPath } from '../../../pages/operations/resource-routes'

type Access = Pick<ReturnType<typeof useAuth>, 'profile' | 'operationsAccess'>
type Gate = keyof typeof grants | '*' | 'operations:resources:write'

function area(
  label: string,
  path: string,
  gate: Gate,
  aliases: string[],
  steps: string[],
  matches: string[] = [],
) {
  return { label, path, gate, aliases: [label, ...aliases], steps, matches: [path.split('?')[0], ...matches] }
}

export const areas = {
  overview: area(
    '後台總覽',
    '/',
    '*',
    ['首頁總覽', '帳號選單', '切換語言', '登出'],
    ['從總覽選擇工作，側欄可以切換功能與語言。', '點右上角帳號可以回官網、開啟個人資料或登出。'],
  ),
  pages: area(
    '網站設定',
    '/content/pages',
    '/content/pages',
    ['首頁', '網站', '沿革', '網頁', '輪播', '橫幅', '頁面', '官網影片'],
    [
      '選擇要修改的頁面，再進入對應的區塊或歷史條目。',
      '先存草稿，核對圖片、連結和各語言版本，再由有權限的同工發布。',
    ],
  ),
  legal: area(
    '條款與隱私權',
    '/content/pages',
    '/content/pages',
    ['隱私', '條款', '政策'],
    ['從網站設定選擇適用對象，分清一般使用者與認證會員。', '核對各語言內文、生效範圍及版本，再依發布流程確認。'],
    ['/content/legal'],
  ),
  news: area(
    '最新消息',
    '/content/news',
    '/content/news',
    ['消息', '新聞', '公告', '聲明', '摘要', 'news'],
    [
      '選新增或開啟草稿，先確認一般消息或聲明，再填標題、日期與內文。',
      '需要翻譯或摘要時，先儲存來源版本，再預覽、校對並套用。發布前核對語言及封面。',
    ],
  ),
  bulletins: area(
    '每週週報',
    '/content/bulletins',
    '/content/bulletins',
    ['週報', '周報', 'pdf', '簡體版', '校對', 'bulletin'],
    [
      '先開啟該期，核對期號、日期與 PDF 的上傳及處理狀態。',
      '到線上版確認辨識結果、排版與待校對項目。若來源已換版，請重新核對後再發布。',
    ],
  ),
  paper_trace: area(
    '週報浮水印調查',
    '/content/bulletins/investigations',
    '/content/bulletins/investigations',
    ['週報浮水印', '週報調查'],
    ['僅在有調查授權時使用原頁。', '按原頁要求填寫調查資料，請勿把追蹤碼或證據貼進助理。'],
  ),
  recordings: area(
    '會員影音',
    '/content/recordings',
    '/content/recordings',
    ['影音', '影片', '錄影', '封面', '回放', '錄影檔'],
    [
      '在影音清單選擇上傳或直播來源。開啟影片核對處理進度與封面。',
      '確認觀看資格、保留設定與發布狀態。需要處理留言時請進入該影片。',
    ],
  ),
  analytics: area(
    '影音分析',
    '/content/recordings/analytics',
    '/content/recordings/analytics',
    ['觀看數', '觀看次數', '觀看分析', '影片分析'],
    ['設定統計期間，檢查影片來源與統計口徑。', '播放次數和不重複觀看人數應分開核對。'],
  ),
  video_trace: area(
    '影音浮水印調查',
    '/content/recordings/investigations',
    '/content/recordings/investigations',
    ['影音浮水印', '影片浮水印', '影片調查'],
    ['在原頁核對調查授權及證據來源。', '調查僅在原功能辦理，請勿在助理輸入識別碼。'],
  ),
  live: area(
    '直播管理',
    '/content/broadcasts',
    '/content/recordings',
    ['直播', '推流', 'obs', '聊天室', '開播'],
    [
      '選擇直播並進入控制室，核對訊號來源、預覽與聊天室設定。',
      '確認觀眾權限與時間後再操作開播。串流金鑰只在原頁管理。',
    ],
    ['/content/studio'],
  ),
  notifications: area(
    '通知中心',
    '/campaigns',
    '/campaigns',
    ['通知', '電子報', '投遞', '送達', '寄送', '推播'],
    [
      '開啟通知，核對管道、收件條件、語言與內容預覽。',
      '送出後從投遞明細確認失敗原因，重送前先檢查是否已有成功紀錄。',
    ],
  ),
  schedules: area(
    '通知排程',
    '/campaign-schedules',
    '/campaign-schedules',
    ['排程', '定時寄送', '定期通知'],
    ['先建立排程草稿，選擇管道與收件條件。', '核對觸發時間、內容及啟用狀態，避免與其他通知重複。'],
  ),
  users: area(
    '使用者帳號',
    '/users',
    '/users',
    ['使用者', '帳號', '帳戶', '用戶'],
    ['在使用者清單搜尋並核對帳號，再開啟詳情。', '確認啟用狀態、所屬角色與實際權限。個人資料只在原頁查看。'],
  ),
  correction: area(
    '信箱更正',
    '/data-requests',
    '/data-requests',
    ['更正信箱', '更改信箱', '資料更正', '信箱更正'],
    ['開啟待處理的申請，按原頁要求重新驗證。', '核對資料與申請依據，再於原頁決定如何處理。'],
  ),
  roles: area(
    '角色與權限',
    '/access',
    '/access',
    ['權限', '角色', '授權', 'rbac'],
    ['先核對角色涵蓋的功能及層級，再確認受影響的帳號。', '只授予工作需要的權限。助理權限不包含名單或發布權限。'],
  ),
  principals: area(
    '服務帳號',
    '/service-principals',
    '/service-principals',
    ['服務身分', '服務身份', '服務憑證'],
    ['確認服務用途及最小權限，從詳情查看憑證狀態。', '建立或輪替憑證時在原頁處理，不要把金鑰貼入助理。'],
  ),
  audit: area(
    '稽核紀錄',
    '/audit',
    '/audit',
    ['稽核', '操作紀錄', '操作記錄', '審計'],
    ['指定時間和操作條件以縮小範圍。', '開啟紀錄核對執行結果及時間，敏感明細請留在原頁。'],
  ),
  members: area(
    '會籍管理',
    '/memberships',
    '/memberships',
    ['會員', '會籍', '入會', '名冊', '家園', '會友', '批次授予'],
    [
      '先在有權限的範圍搜尋會員，核對目前的會籍與所屬單位。',
      '入會審核只顯示部分姓名與會員編號末碼。轉會與資格異動請回原頁核對。',
    ],
  ),
  units: area(
    '組織單位',
    '/memberships/organization-units',
    '/memberships',
    ['組織', '單位', '小組', '部門', '職責'],
    ['先在組織清單確認上層單位，再進入要管理的單位。', '核對成員與負責職務，新增或異動前先確認所屬範圍。'],
  ),
  meetings: area(
    '聚會管理',
    '/operations/meetings',
    '/operations/meetings',
    ['聚會', '例會', '聚集'],
    ['選擇聚會或新增，填寫所屬單位、場地與時間。', '週期性聚會要核對下一次日期及例外場次，再儲存。'],
  ),
  resources: area(
    '場地與車輛',
    '/operations/resources',
    '/operations/resources',
    ['教室', '場地', '車輛', '資源', '維護', '車況'],
    [
      '選場地或車輛，進入資源詳情查看行程與停用時段。',
      '依實際日期核對借用條件、管理員與衝突。清單總數不代表可借數。',
    ],
  ),
  bookings: area(
    '預約管理',
    reservationListPath,
    reservationListPath,
    ['預約', '借車', '借用', '借場地', '交車', '還車', '歸還', '交接', '待辦'],
    [
      '在待辦選擇場地或車輛，檢查申請、改期及車況異常。',
      '開啟詳情核對時段與衝突。交還車時核對照片和車況，再由負責同工確認。',
    ],
  ),
  rosters: area(
    '預約值班表',
    '/operations/resources/rosters',
    'operations:resources:write',
    ['值班', '輪值', '排班'],
    ['選擇值班表並核對服務範圍和人員。', '確認班次與負責時段，再於原頁儲存。'],
  ),
  files: area(
    'LINE 檔案',
    '/line-harness',
    '/line-harness',
    ['檔案', '資料夾', '投影片', '簡報', '收件匣', 'line', '媒體同步'],
    ['選擇資料夾或收件匣，用群組及檔名縮小範圍。', '核對來源與讀取權限後再整理或下載。助理不讀取檔案內容。'],
  ),
  groups: area(
    'LINE 群組',
    '/line-harness?view=groups',
    '/line-harness',
    ['群組', '綁定', 'line設定', '搜尋設定'],
    ['在群組頁檢查綁定狀態，需要時從待處理清單開始設定。', '確認群組、目的資料夾和可讀對象，再預覽變更。'],
    ['/line-harness/setup'],
  ),
  donations: area(
    '奉獻沙盒',
    '/donations/sandbox',
    '/donations/sandbox',
    ['奉獻', '沙盒', '捐款'],
    ['這裡僅供授權的測試流程使用。', '核對測試環境與結果頁，助理不會建立訂單或付款。'],
  ),
}

export type Topic = keyof typeof areas
export const topics = Object.keys(areas) as Topic[]

export function available({ profile, operationsAccess }: Access, correction: boolean, sandbox: boolean) {
  return topics.filter((topic) => {
    if (!profile || profile.is_active === false) return false
    if (topic === 'correction') return correction && canReviewEmailCorrection(profile)
    if ((topic === 'video_trace' && !recordingTraceEnabled) || (topic === 'donations' && !sandbox)) return false
    const gate = areas[topic].gate
    return gate === '*' || gate === 'operations:resources:write'
      ? hasPermission(profile, gate)
      : hasCapability(profile, grants[gate], operationsAccess)
  })
}

export function currentTopic(path: string, search: string): Topic | undefined {
  if (path === '/line-harness' && ['groups', 'pending'].includes(new URLSearchParams(search).get('view') ?? ''))
    return 'groups'
  return topics
    .flatMap((topic) => areas[topic].matches.map((prefix) => ({ topic, prefix })))
    .filter(({ prefix }) => path === prefix || path.startsWith(prefix + '/'))
    .sort((a, b) => b.prefix.length - a.prefix.length)[0]?.topic
}
