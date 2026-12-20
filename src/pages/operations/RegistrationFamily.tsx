import { useStaffCopy } from '../../preferences/staff-copy'
import type { FamilyRequest, FamilyReviewInput } from '@hallelujahhomechurch/account-client'
import { Button, Input, Label, TextField } from '@hallelujahhomechurch/ui'
import { useLayoutEffect, useRef, useState } from 'react'
import { AdminEditorPageLayout, AdminSectionCard } from '../../components/patterns'
import type { AdminApi } from '../../lib/api'
import { registrationId } from './registration-receipts'

type Props = { client: AdminApi['family']; actor: string; back: () => void }
const kinds = { child: '子女', elder: '長輩', claim: '本人認領' }

export function RegistrationFamily({ client, actor, back }: Props) {
  const tr = useStaffCopy()

  const [rows, load] = useState<FamilyRequest[]>()
  const [item, select] = useState<FamilyRequest>()
  const [failed, fail] = useState(false)
  useLayoutEffect(() => {
    let active = true
    client.listFamilyRequests().then(({ items }) => {
      if (!active) return
      if (!Array.isArray(items) || items.some(row => row.state !== 'pending' ||
          !registrationId(row.requestId) || !row.applicantId || !Object.hasOwn(kinds, row.kind) ||
          (row.kind === 'claim' && !registrationId(row.subjectId)))) throw Error()
      load(items)
    }).catch(() => { if (active) fail(true) })
    return () => { active = false }
  }, [client])

  if (item) return <Review actor={actor} client={client} item={item} back={back} />
  return <AdminEditorPageLayout title={tr("家屬核實")} className="registration-roster"
    description={tr("這裡處理會員中心的申請，核准後不會自動報名。")}
    actions={<Button variant="ghost" onPress={back}>{tr("返回活動總覽")}</Button>}>
    {failed ? <p role="alert">{tr("無法取得申請，請返回後重新確認權限。")}</p>
      : !rows ? <p role="status">{tr("正在查詢申請…")}</p>
      : !rows.length ? <p>{tr("目前沒有待核實的申請。")}</p>
      : rows.map(row => <AdminSectionCard key={row.requestId} title={tr(kinds[row.kind])}>
        <p>{tr("申請編號 {0}", row.requestId)}</p>
        <p>{tr("申請人 {0}", row.applicantId)}</p>
        {row.applicantId === actor ? <p>{tr("請由其他同工核實自己的申請。")}</p>
          : <Button onPress={() => select(row)}>{tr("核實申請")}</Button>}
      </AdminSectionCard>)}
  </AdminEditorPageLayout>
}

function Review({ actor, client, item, back }: Props & { item: FamilyRequest }) {
  const tr = useStaffCopy()

  const [verified, verify] = useState(false)
  const [action, decide] = useState<FamilyReviewInput['action']>()
  const [state, setState] = useState<'edit' | 'saving' | 'done' | 'unknown'>('edit')
  const busy = useRef(false)
  const code = useRef<HTMLInputElement>(null)
  const claim = item.kind === 'claim'
  const blocked = claim && item.basicVersion !== undefined
  const approve = action === 'approve'
  const verb = approve ? '核准' : '駁回'

  async function submit() {
    if (busy.current || !action || !code.current || actor === item.applicantId ||
        (approve && (!verified || blocked))) return
    const mfaCode = code.current.value
    code.current.value = ''
    if (!/^\d{6}$/.test(mfaCode)) {
      code.current.focus()
      code.current.setCustomValidity('請輸入六位數字')
      code.current.reportValidity()
      return
    }
    busy.current = true
    setState('saving')
    try {
      const { requestId } = item
      const result = await client.reviewFamilyRequest(approve ? {
        action: 'approve', requestId, mfaCode, evidence: claim ? 'claimant_verified' : 'dependent_verified',
      } : { action: 'reject', requestId, mfaCode })
      if (result.requestId !== requestId || result.state !== (approve ? 'approved' : 'rejected') ||
          (approve && (!registrationId(result.subjectId) || (claim && result.subjectId !== item.subjectId)))) throw Error()
      setState('done')
    } catch { setState('unknown') }
  }

  return <AdminEditorPageLayout title={tr('{0}{1}',tr(kinds[item.kind]),tr('核實'))} className="registration-roster"
    actions={<Button variant="ghost" isDisabled={state === 'saving'} onPress={back}>{tr("返回活動總覽")}</Button>}>
    {state === 'done' ? <p role="status">{tr("已{0}申請。", tr(verb))}</p>
      : state === 'unknown' ? <p role="alert">{tr("無法確認審核結果，請返回後重新查詢申請，勿重複送出。")}</p>
      : state === 'saving' ? <p role="status">{tr("正在送出審核結果…")}</p>
      : <AdminSectionCard title={tr("人工核對")}>
        <p>{tr("申請編號 {0}", item.requestId)}</p>
        <p>{tr("申請人 {0}", item.applicantId)}</p>
        {claim && <p>{tr("家屬識別碼 {0}", item.subjectId)}</p>}
        {item.basicVersion && <p>{tr("家屬資料版本 {0}", item.basicVersion)}</p>}
        {item.targetVersion && <p>{tr("會員資料版本 {0}", item.targetVersion)}</p>}
        {blocked && <p role="alert">{tr("認領前需先核對既有資料。系統會保留原資料，暫時無法移交。")}</p>}
        {!action ? <>
          {!blocked && <label><input type="checkbox" checked={verified} onChange={e => verify(e.target.checked)} />
            {claim ? tr("已核對認領人會員身分與家屬本人一致，並確認資料版本") : tr("已核對申請人會員身分及家屬依附關係")}</label>}
          <div className="toolbar-actions">
            {!blocked && <Button isDisabled={!verified} onPress={() => decide('approve')}>{tr("核准")}</Button>}
            <Button variant="secondary" onPress={() => decide('reject')}>{tr("駁回")}</Button>
          </div>
        </> : <>
          <TextField onChange={() => code.current?.setCustomValidity('')}>
            <Label>{tr("六位數驗證碼")}</Label>
            <Input ref={code} type="password" autoComplete="one-time-code" inputMode="numeric" maxLength={6} />
          </TextField>
          <div className="toolbar-actions">
            <Button variant="secondary" onPress={() => decide(undefined)}>{tr("返回修改")}</Button>
            <Button onPress={submit}>{tr("確認{0}", tr(verb))}</Button>
          </div>
        </>}
      </AdminSectionCard>}
  </AdminEditorPageLayout>
}
