import { WorkspaceReturn } from './NotFoundPage'
import {Button, DataTableFrame, FileUploadField, Modal, PaginationBar, SearchableSelect, SortableColumnHeader, StatusBadge, type FileUploadItem} from '@hallelujahhomechurch/ui'
import {ArrowLeft, Upload, UserRound} from 'lucide-react'
import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {Link, useNavigate, useSearchParams} from 'react-router-dom'

import {useAuth} from '../auth/auth-context'
import {hasPermission} from '../lib/access-control'
import {displayAccountName} from '../lib/account-display'
import {startBoundedPolling} from '../lib/bounded-polling'
import type {BulletinIssue, BulletinWatermarkInvestigationPage, BulletinWatermarkInvestigationRow} from '../lib/cms-api'
import {useLocale} from '../preferences/locale-context'

const MAX_FILES = 5
const MAX_BYTES = 10 * 1024 * 1024
const MAX_IMAGE_PIXELS = 20_000_000

const labels = {
  'zh-Hant': {
    title: '週報查核', issuesError: '無法讀取週報期數。', back: '返回', upload: '上傳', dialogTitle: '上傳查核檔案', issue: '週報期數', chooseIssue: '搜尋期數、日期或標題', loadingIssues: '讀取週報…', noIssues: '找不到週報', files: '查核檔案', fileHint: 'PNG、JPEG 或 PDF，最多 5 個檔案，合計不超過 10 MiB。', addFiles: '選擇檔案', dropFiles: '或拖放到這裡', selectedFiles: '已選檔案', tooManyFiles: '最多只能選擇 5 個檔案', totalSizeExceeded: '檔案合計不可超過 10 MiB', filesAdded: (count: number) => `已加入 ${count} 個檔案`, fileRemoved: (name: string) => `已移除 ${name}`, removeFile: (name: string) => `移除 ${name}`, invalidType: '只接受 PNG、JPEG 或 PDF', invalidImage: '圖片必須有效且不可超過 2,000 萬像素', cancel: '取消', confirm: '確定', loading: '讀取查核紀錄…', loadError: '無法讀取查核紀錄。', submitError: '無法建立查核，請重試。', timeout: '自動更新已停止，請重新整理。', retry: '重試', empty: '尚無查核紀錄', count: (count: number) => `${count} 筆查核`, previous: '上一頁', next: '下一頁', submitted: '送查時間', requested: '送查週報', actual: '辨識週報', statusLabel: '狀態與結果', operator: '送查人員', account: '對應帳號', issued: '核發時間', accountDetails: '帳號詳情', unavailable: '帳號資訊已無法提供', differentIssue: '辨識結果與送查期數不同', status: {queued: '等待查核', running: '查核中', completed: '查核完成', failed: '查核失敗', expired: '已到期'}, result: {matched: '已對應', inconclusive: '無法辨識', conflict: '結果衝突'}, unknownReason: '未提供原因',
    reasons: {permission_unavailable: '權限確認失敗', candidate_set_unavailable: '沒有可用的核發資料', source_unavailable: '週報來源暫時無法讀取', processing_failed: '檔案無法完成辨識', retry_exhausted: '重試次數已用完', job_timeout: '查核逾時', candidate_limit: '可比對資料超過限制', candidate_set_changed: '查核期間核發資料已變更', candidate_result_mismatch: '查核結果無法驗證', processing_restricted: '此帳號目前限制處理', watermark_inconclusive: '浮水印資料不足，無法精確辨識', source_scope_ambiguous: '檔案來源對應到多份週報', evidence_conflict: '不同檔案指向不同核發紀錄'},
  },
  'zh-Hans': {
    title: '周报查核', issuesError: '无法读取周报期数。', back: '返回', upload: '上传', dialogTitle: '上传查核文件', issue: '周报期数', chooseIssue: '搜索期数、日期或标题', loadingIssues: '读取周报…', noIssues: '找不到周报', files: '查核文件', fileHint: 'PNG、JPEG 或 PDF，最多 5 个文件，合计不超过 10 MiB。', addFiles: '选择文件', dropFiles: '或拖放到这里', selectedFiles: '已选文件', tooManyFiles: '最多只能选择 5 个文件', totalSizeExceeded: '文件合计不可超过 10 MiB', filesAdded: (count: number) => `已加入 ${count} 个文件`, fileRemoved: (name: string) => `已移除 ${name}`, removeFile: (name: string) => `移除 ${name}`, invalidType: '只接受 PNG、JPEG 或 PDF', invalidImage: '图片必须有效且不可超过 2,000 万像素', cancel: '取消', confirm: '确定', loading: '读取查核记录…', loadError: '无法读取查核记录。', submitError: '无法建立查核，请重试。', timeout: '自动更新已停止，请重新整理。', retry: '重试', empty: '暂无查核记录', count: (count: number) => `${count} 笔查核`, previous: '上一页', next: '下一页', submitted: '送查时间', requested: '送查周报', actual: '辨识周报', statusLabel: '状态与结果', operator: '送查人员', account: '对应账号', issued: '核发时间', accountDetails: '账号详情', unavailable: '账号信息已无法提供', differentIssue: '辨识结果与送查期数不同', status: {queued: '等待查核', running: '查核中', completed: '查核完成', failed: '查核失败', expired: '已到期'}, result: {matched: '已对应', inconclusive: '无法辨识', conflict: '结果冲突'}, unknownReason: '未提供原因',
    reasons: {permission_unavailable: '权限确认失败', candidate_set_unavailable: '没有可用的核发资料', source_unavailable: '周报来源暂时无法读取', processing_failed: '文件无法完成辨识', retry_exhausted: '重试次数已用完', job_timeout: '查核超时', candidate_limit: '可比对资料超过限制', candidate_set_changed: '查核期间核发资料已变更', candidate_result_mismatch: '查核结果无法验证', processing_restricted: '此账号目前限制处理', watermark_inconclusive: '浮水印资料不足，无法精确辨识', source_scope_ambiguous: '文件来源对应到多份周报', evidence_conflict: '不同文件指向不同核发记录'},
  },
  en: {
    title: 'Bulletin investigations', issuesError: 'Unable to load bulletin issues.', back: 'Back', upload: 'Upload', dialogTitle: 'Upload investigation files', issue: 'Bulletin issue', chooseIssue: 'Search number, date, or title', loadingIssues: 'Loading bulletins…', noIssues: 'No bulletins found', files: 'Investigation files', fileHint: 'PNG, JPEG, or PDF. Up to 5 files totaling no more than 10 MiB.', addFiles: 'Choose files', dropFiles: 'or drop them here', selectedFiles: 'Selected files', tooManyFiles: 'Choose no more than 5 files', totalSizeExceeded: 'Files must total no more than 10 MiB', filesAdded: (count: number) => `Added ${count} files`, fileRemoved: (name: string) => `Removed ${name}`, removeFile: (name: string) => `Remove ${name}`, invalidType: 'Only PNG, JPEG, or PDF files are accepted', invalidImage: 'Images must be valid and no larger than 20 million pixels', cancel: 'Cancel', confirm: 'Confirm', loading: 'Loading investigations…', loadError: 'Unable to load investigations.', submitError: 'Unable to create the investigation. Retry.', timeout: 'Automatic updates stopped. Refresh to continue.', retry: 'Retry', empty: 'No investigations yet', count: (count: number) => `${count} investigations`, previous: 'Previous', next: 'Next', submitted: 'Submitted', requested: 'Requested bulletin', actual: 'Identified bulletin', statusLabel: 'Status and result', operator: 'Submitted by', account: 'Matched account', issued: 'Issued', accountDetails: 'Account details', unavailable: 'Account information is unavailable', differentIssue: 'Identified issue differs from the requested issue', status: {queued: 'Queued', running: 'Investigating', completed: 'Completed', failed: 'Failed', expired: 'Expired'}, result: {matched: 'Matched', inconclusive: 'Inconclusive', conflict: 'Conflicting matches'}, unknownReason: 'No reason provided',
    reasons: {permission_unavailable: 'Permission verification failed', candidate_set_unavailable: 'No matching issuance records are available.', source_unavailable: 'The bulletin source is temporarily unavailable', processing_failed: 'The files could not be analyzed', retry_exhausted: 'The retry limit was reached', job_timeout: 'The investigation timed out', candidate_limit: 'There are too many issuance candidates', candidate_set_changed: 'Issuance data changed during the investigation', candidate_result_mismatch: 'The result could not be verified', processing_restricted: 'Processing is restricted for this account', watermark_inconclusive: 'The watermark did not contain enough reliable data', source_scope_ambiguous: 'The files map to multiple bulletin sources', evidence_conflict: 'Different files identify different issuance records'},
  },
} as const

type UploadEntry = FileUploadItem & {file: File}

export function BulletinWatermarkLookup() {
  const {cmsApi, profile} = useAuth()
  const {locale} = useLocale()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const copy = labels[locale]
  const sortKey = (['submitted', 'requested', 'actual', 'status', 'operator', 'account', 'issued'] as const).find((key) => key === searchParams.get('sort')) ?? 'submitted'
  const sortDirection = searchParams.get('direction') === 'asc' ? 'asc' : 'desc'
  const [pages, setPages] = useState<BulletinWatermarkInvestigationPage[]>([])
  const [pageIndex, setPageIndex] = useState(0)
  const [isLoading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [isOpen, setOpen] = useState(false)
  const [issueQuery, setIssueQuery] = useState('')
  const [issues, setIssues] = useState<BulletinIssue[]>([])
  const [issuesFailed, setIssuesFailed] = useState(false)
  const [issueAttempt, setIssueAttempt] = useState(0)
  const [isLoadingIssues, setLoadingIssues] = useState(false)
  const [selectedIssue, setSelectedIssue] = useState<BulletinIssue>()
  const [files, setFiles] = useState<UploadEntry[]>([])
  const [isSubmitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const retryKey = useRef<string | null>(null)
  const stopPolling = useRef<(() => void) | null>(null)
  const createController = useRef<AbortController | null>(null)
  const mounted = useRef(true)
  const fileGeneration = useRef(0)
  const fileSequence = useRef(0)
  const pendingFiles = useRef<UploadEntry[]>([])
  const currentPage = pages[pageIndex] ?? {items: []}
  const canSubmit = Boolean(selectedIssue && files.length && files.length <= MAX_FILES && files.reduce((total, item) => total + item.size, 0) <= MAX_BYTES && files.every((item) => !item.error) && !isSubmitting)
  const issueItems = useMemo(() => issues.map((issue) => ({id: issue.id, label: issueLabel(issue), description: preferredInvestigationEdition(issue)?.title})), [issues])

  const loadFirstPage = useCallback(async (signal?: AbortSignal) => {
    const page = await cmsApi.listBulletinWatermarkInvestigations({limit: 50, sort: sortKey, direction: sortDirection, signal})
    setPages([page])
    setPageIndex(0)
    return page
  }, [cmsApi, sortDirection, sortKey])

  useEffect(() => {
    if (!hasPermission(profile, 'cms:bulletins:investigate')) return
    const controller = new AbortController()
    setLoading(true)
    setLoadError('')
    void loadFirstPage(controller.signal).catch((error: unknown) => {
      if (!isAbortError(error)) setLoadError(copy.loadError)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [copy.loadError, loadFirstPage, profile])

  useEffect(() => {
    if (!isOpen) return
    setIssuesFailed(false)
    setLoadingIssues(true)
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void cmsApi.listBulletins({pageSize: 20, query: issueQuery.trim() || undefined, signal: controller.signal}).then((response) => {
        if (!controller.signal.aborted) setIssues(response.data)
      }).catch((error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) { setIssues([]); setIssuesFailed(true) }
      }).finally(() => {
        if (!controller.signal.aborted) setLoadingIssues(false)
      })
    }, 250)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [cmsApi, isOpen, issueQuery, issueAttempt])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      createController.current?.abort()
      stopPolling.current?.()
    }
  }, [])

  if (!hasPermission(profile, 'cms:bulletins:investigate')) return null

  function resetDialog() {
    fileGeneration.current += 1
    pendingFiles.current = []
    setIssueQuery('')
    setIssues([])
    setSelectedIssue(undefined)
    setFiles([])
    setSubmitError('')
    retryKey.current = null
  }

  function changeOpen(open: boolean) {
    setOpen(open)
    if (!open && !isSubmitting) resetDialog()
  }

  async function addFiles(added: File[]) {
    const generation = fileGeneration.current
    let totalBytes = pendingFiles.current.reduce((total, item) => total + item.size, 0)
    const accepted = added.slice(0, MAX_FILES - pendingFiles.current.length).filter((file) => {
      if (totalBytes + file.size > MAX_BYTES) return false
      totalBytes += file.size
      return true
    }).map((file): UploadEntry => ({id: `${crypto.randomUUID()}:${fileSequence.current++}`, name: file.name, size: file.size, type: file.type, file}))
    if (!accepted.length) return
    pendingFiles.current = [...pendingFiles.current, ...accepted]
    const checked = await Promise.all(accepted.map(async (item): Promise<UploadEntry> => {
      const {file} = item
      if (!['image/png', 'image/jpeg', 'application/pdf'].includes(file.type) || file.size < 1) return {...item, error: copy.invalidType}
      if (file.type === 'application/pdf') return item
      try {
        const bitmap = await createImageBitmap(file)
        const valid = bitmap.width > 0 && bitmap.height > 0 && bitmap.width * bitmap.height <= MAX_IMAGE_PIXELS
        bitmap.close()
        return valid ? item : {...item, error: copy.invalidImage}
      } catch {
        return {...item, error: copy.invalidImage}
      }
    }))
    if (!mounted.current || generation !== fileGeneration.current) return
    setFiles((current) => [...current, ...checked])
    setSubmitError('')
    retryKey.current = null
  }

  async function submit() {
    if (!canSubmit || !selectedIssue || createController.current) return
    setSubmitting(true)
    setSubmitError('')
    retryKey.current ??= crypto.randomUUID()
    const controller = new AbortController()
    createController.current = controller
    try {
      const created = await cmsApi.createBulletinWatermarkInvestigation({issueId: selectedIssue.id, series: preferredInvestigationEdition(selectedIssue)?.series ?? 'general'}, files.map((item) => item.file), retryKey.current, controller.signal)
      if (!mounted.current || controller.signal.aborted) return
      const optimistic: BulletinWatermarkInvestigationRow = {id: created.id, requestedIssue: {issueId: selectedIssue.id, issueNumber: selectedIssue.issueNumber, issueDate: selectedIssue.issueDate}, resolvedLocale: '—', resolvedRevision: 1, status: 'queued', createdAt: new Date().toISOString(), submittedBy: {id: profile!.id, available: true, displayName: displayAccountName(profile, copy.unavailable)}}
      setPages((current) => [{items: [optimistic, ...(current[0]?.items ?? []).filter((row) => row.id !== created.id)], nextCursor: current[0]?.nextCursor}, ...current.slice(1)])
      setPageIndex(0)
      setOpen(false)
      resetDialog()
      stopPolling.current?.()
      const stop = startBoundedPolling({
        poll: async (signal) => {
          const job = await cmsApi.getBulletinWatermarkInvestigation(created.id, signal)
          if (job.status === 'queued' || job.status === 'running') {
            if (mounted.current) setPages((current) => current.map((page) => ({...page, items: page.items.map((row) => row.id === created.id ? {...row, status: job.status} : row)})))
            return true
          }
          if (mounted.current) await loadFirstPage(signal)
          return false
        },
        onError: () => {
          if (mounted.current) setLoadError(copy.loadError)
          stopPolling.current?.()
        },
        onTimeout: () => { if (mounted.current) setLoadError(copy.timeout) },
      })
      stopPolling.current = stop
    } catch (error) {
      if (mounted.current && !isAbortError(error)) setSubmitError(copy.submitError)
    } finally {
      if (createController.current === controller) createController.current = null
      if (mounted.current) setSubmitting(false)
    }
  }

  async function changePage(nextPage: number) {
    if (nextPage <= pages.length) {
      setPageIndex(nextPage - 1)
      return
    }
    const cursor = currentPage.nextCursor
    if (!cursor) return
    setLoading(true)
    try {
      const next = await cmsApi.listBulletinWatermarkInvestigations({cursor, limit: 50, sort: sortKey, direction: sortDirection})
      setPages((current) => [...current, next])
      setPageIndex(nextPage - 1)
    } catch {
      setLoadError(copy.loadError)
    } finally {
      setLoading(false)
    }
  }

  function changeSort(key: typeof sortKey) {
    const direction = sortKey === key ? (sortDirection === 'asc' ? 'desc' : 'asc') : key === 'submitted' || key === 'issued' ? 'desc' : 'asc'
    const next = new URLSearchParams(searchParams)
    next.set('sort', key); next.set('direction', direction)
    setPages([]); setPageIndex(0); setSearchParams(next, {replace: true})
  }

  return <section className="page-stack cms-list-page bulletin-investigation-page">
    <header className="editor-page-header">
      {hasPermission(profile, 'cms:bulletins:read') ? <Button aria-label={copy.back} className="mobile-icon-action" variant="ghost" onPress={() => navigate('/content/bulletins')}><ArrowLeft size={17} aria-hidden="true"/><span className="mobile-action-label">{copy.back}</span></Button> : <WorkspaceReturn exclude="/content/bulletins/investigations" />}
      <div className="editor-title-group"><h1>{copy.title}</h1></div>
      <div className="editor-header-actions"><Button aria-label={copy.upload} className="mobile-icon-action" onPress={() => setOpen(true)}><Upload size={17} aria-hidden="true"/><span className="mobile-action-label">{copy.upload}</span></Button></div>
    </header>
    {loadError ? <div className="error-notice" role="alert"><span>{loadError}</span><Button size="sm" variant="outline" onPress={() => {setLoading(true); setLoadError(''); void loadFirstPage().catch(() => setLoadError(copy.loadError)).finally(() => setLoading(false))}}>{copy.retry}</Button></div> : null}
    {isLoading && pages.length === 0 ? <p role="status">{copy.loading}</p> : null}
    <DataTableFrame className="cms-list-frame" footer={<PaginationBar countLabel={copy.count(currentPage.items.length)} page={pageIndex + 1} totalPages={Math.max(1, pages.length + (currentPage.nextCursor ? 1 : 0))} onPageChange={(page) => void changePage(page)} labels={{previous: copy.previous, next: copy.next}}/>}>
      <table className="data-table" aria-busy={isLoading}><thead><tr>{(['submitted', 'requested', 'actual', 'status', 'operator', 'account', 'issued'] as const).map((key) => <SortableColumnHeader key={key} direction={sortKey === key ? sortDirection : undefined} onSort={() => changeSort(key)}>{key === 'status' ? copy.statusLabel : copy[key]}</SortableColumnHeader>)}<th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{copy.accountDetails}</span></th></tr></thead>
        <tbody>{currentPage.items.map((row) => <InvestigationRow key={row.id} row={row} copy={copy} locale={locale} canNavigate={hasPermission(profile, 'users:read')}/>)}{!isLoading && !loadError && currentPage.items.length === 0 ? <tr><td className="empty-table-cell" colSpan={8}>{copy.empty}</td></tr> : null}</tbody>
      </table>
    </DataTableFrame>
    <Modal isOpen={isOpen} onOpenChange={changeOpen}><Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog"><Modal.Header><Modal.Heading>{copy.dialogTitle}</Modal.Heading></Modal.Header><Modal.Body className="investigation-dialog-grid">
      {issuesFailed ? <div role="alert" className="error-notice">{copy.issuesError}
        <Button size="sm" variant="outline" onPress={() => setIssueAttempt(value => value + 1)}>{copy.retry}</Button>
      </div> : null}
      <SearchableSelect label={copy.issue} placeholder={copy.chooseIssue} selectedKey={selectedIssue?.id} selectedLabel={selectedIssue ? issueLabel(selectedIssue) : undefined} inputValue={issueQuery} items={issueItems} isLoading={isLoadingIssues} emptyText={issuesFailed ? copy.issuesError : copy.noIssues} loadingText={copy.loadingIssues} onInputChange={setIssueQuery} onSelectionChange={(id) => {setSelectedIssue(issues.find((issue) => issue.id === id)); retryKey.current = null}}/>
      <FileUploadField label={copy.files} description={copy.fileHint} accept="image/png,image/jpeg,application/pdf" items={files} maxFiles={MAX_FILES} maxTotalBytes={MAX_BYTES} isDisabled={isSubmitting} labels={{add: copy.addFiles, drop: copy.dropFiles, selectedFiles: copy.selectedFiles, tooManyFiles: copy.tooManyFiles, totalSizeExceeded: copy.totalSizeExceeded, filesAdded: copy.filesAdded, fileRemoved: copy.fileRemoved}} removeLabel={(item) => copy.removeFile(item.name)} onFilesAdded={(added) => void addFiles(added)} onRemove={(id) => {pendingFiles.current = pendingFiles.current.filter((item) => item.id !== id); setFiles((current) => current.filter((item) => item.id !== id)); retryKey.current = null}}/>
      {submitError ? <p role="alert">{submitError}</p> : null}
    </Modal.Body><Modal.Footer className="modal-actions"><Button slot="close" variant="tertiary" isDisabled={isSubmitting}>{copy.cancel}</Button><Button isPending={isSubmitting} isDisabled={!canSubmit} onPress={() => void submit()}>{copy.confirm}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>
  </section>
}

function InvestigationRow({row, copy, locale, canNavigate}: {row: BulletinWatermarkInvestigationRow; copy: (typeof labels)[keyof typeof labels]; locale: keyof typeof labels; canNavigate: boolean}) {
  const account = row.matchedAccount
  const different = row.actualIssue && row.actualIssue.issueId !== row.requestedIssue.issueId
  const tone = row.status === 'failed' ? 'danger' : row.status === 'queued' || row.status === 'running' || row.result === 'conflict' ? 'warning' : row.result === 'matched' ? 'success' : 'neutral'
  const reason = row.reasonCode ? copy.reasons[row.reasonCode as keyof typeof copy.reasons] ?? copy.unknownReason : ''
  return <tr>
    <td>{new Date(row.createdAt).toLocaleString(locale)}</td>
    <td>{issueReference(row.requestedIssue)}</td>
    <td>{row.actualIssue ? <span className="bulletin-issue-cell"><span>{issueReference(row.actualIssue)}</span>{different ? <small>{copy.differentIssue}</small> : null}</span> : '—'}</td>
    <td><span className="investigation-status"><StatusBadge tone={tone}>{copy.status[row.status]}{row.result ? ` · ${copy.result[row.result]}` : ''}</StatusBadge>{reason ? <small>{reason}</small> : null}</span></td>
    <td data-column-kind="primary"><Identity identity={row.submittedBy} unavailable={copy.unavailable}/></td>
    <td data-column-kind="primary">{account ? <Identity identity={account} unavailable={copy.unavailable} showEmail/> : '—'}</td>
    <td>{row.issuedAt ? new Date(row.issuedAt).toLocaleString(locale) : '—'}</td>
    <td className="data-table-actions">{canNavigate && account?.canNavigate ? <Link className="table-icon-action" to={`/users/${encodeURIComponent(account.id)}`} aria-label={copy.accountDetails}><UserRound size={16} aria-hidden="true"/></Link> : null}</td>
  </tr>
}

function Identity({identity, unavailable, showEmail = false}: {identity: BulletinWatermarkInvestigationRow['submittedBy']; unavailable: string; showEmail?: boolean}) {
  if (!identity.available) return <span className="bulletin-trace-identity"><span>{unavailable}</span></span>
  return <span className="bulletin-trace-identity"><strong>{identity.displayName || (showEmail ? identity.email : '') || unavailable}</strong>{showEmail && identity.email && identity.displayName ? <span>{identity.email}</span> : null}</span>
}

function issueLabel(issue: BulletinIssue) {
  const title = preferredInvestigationEdition(issue)?.title
  return [`#${issue.issueNumber ?? '—'}`, issue.issueDate, title].filter(Boolean).join(' · ')
}

function preferredInvestigationEdition(issue: BulletinIssue) {
  return issue.versions.find((version) => version.series === 'general' && version.locale === 'zh-Hant')
    ?? issue.versions.find((version) => version.series === 'children' && version.locale === 'zh-Hant')
    ?? issue.versions.find((version) => version.series === 'general')
    ?? issue.versions.find((version) => version.series === 'children')
}

function issueReference(issue: BulletinWatermarkInvestigationRow['requestedIssue']) {
  return [`#${issue.issueNumber ?? '—'}`, issue.issueDate].join(' · ')
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}
