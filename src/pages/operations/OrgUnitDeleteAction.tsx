import { Button, Dialog } from '@hallelujahhomechurch/ui'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'

import { useAuth } from '../../auth/auth-context'
import type { ChurchUnit, OrgUnitDependencies } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const copy = {
  'zh-Hant': { delete: '刪除', title: '刪除單位', confirm: '確定刪除', cancel: '取消', blocked: '此單位仍有資料，無法刪除。', error: '無法檢查或刪除單位。' },
  'zh-Hans': { delete: '删除', title: '删除单位', confirm: '确定删除', cancel: '取消', blocked: '此单位仍有资料，无法删除。', error: '无法检查或删除单位。' },
  en: { delete: 'Delete', title: 'Delete unit', confirm: 'Delete unit', cancel: 'Cancel', blocked: 'This unit still has related data and cannot be deleted.', error: 'Unable to check or delete this unit.' },
  ja: { delete: '削除', title: '組織を削除', confirm: '削除する', cancel: '取消', blocked: '関連データがあるため削除できません。', error: '組織を確認または削除できません。' },
  ko: { delete: '삭제', title: '조직 삭제', confirm: '조직 삭제', cancel: '취소', blocked: '관련 데이터가 있어 삭제할 수 없습니다.', error: '조직을 확인하거나 삭제할 수 없습니다.' },
} as const

const dependencyLabels = {
  'zh-Hant': { children: '下層單位', memberships: '會員資格', affiliations: '單位歸屬', responsibilities: '負責人', scopedGrants: '範圍權限', meetings: '聚會', resources: '場地與車輛', transfers: '轉移申請' },
  'zh-Hans': { children: '下层单位', memberships: '会员资格', affiliations: '单位归属', responsibilities: '负责人', scopedGrants: '范围权限', meetings: '聚会', resources: '场地与车辆', transfers: '转移申请' },
  en: { children: 'Children', memberships: 'Memberships', affiliations: 'Affiliations', responsibilities: 'Responsibilities', scopedGrants: 'Scoped grants', meetings: 'Meetings', resources: 'Venues and vehicles', transfers: 'Transfers' },
  ja: { children: '下位組織', memberships: '会員資格', affiliations: '所属', responsibilities: '担当者', scopedGrants: '範囲権限', meetings: '集会', resources: '会場・車両', transfers: '移籍申請' },
  ko: { children: '하위 조직', memberships: '회원 자격', affiliations: '소속', responsibilities: '담당자', scopedGrants: '범위 권한', meetings: '모임', resources: '장소 및 차량', transfers: '이동 요청' },
} as const

export function OrgUnitDeleteAction({ unit, allowed, onDeleted }: { unit: ChurchUnit; allowed: boolean; onDeleted: () => void | Promise<void> }) {
  const { operationsApi } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const [open, setOpen] = useState(false)
  const [dependencies, setDependencies] = useState<OrgUnitDependencies | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)
  if (!allowed) return null

  async function inspect() {
    setOpen(true); setLoading(true); setError(false); setDependencies(null)
    try { setDependencies(await operationsApi.getChurchUnitDependencies(unit.id)) }
    catch { setError(true) } finally { setLoading(false) }
  }
  async function remove() {
    setLoading(true); setError(false)
    try { await operationsApi.deleteChurchUnit(unit.id, unit.version); setOpen(false); await onDeleted() }
    catch { setError(true) } finally { setLoading(false) }
  }

  const blockers = dependencies ? Object.entries(dependencies).filter(([key, value]) => key !== 'canArchive' && key !== 'canDelete' && typeof value === 'object' && value !== null && 'total' in value && Number((value as { total: number }).total) > 0) : []
  return <>
    <Button aria-label={`${labels.delete} ${unit.name}`} className="table-icon-action table-icon-action--danger" size="sm" variant="ghost" onPress={() => void inspect()}><Trash2 size={16} aria-hidden="true" /></Button>
    <Dialog isOpen={open} onOpenChange={setOpen} title={labels.title} closeLabel={labels.cancel}><div className="organization-delete-dialog">
      <p><strong>{unit.name}</strong></p>
      {loading && !dependencies ? <p>…</p> : null}
      {error ? <p className="error-notice" role="alert">{labels.error}</p> : null}
      {dependencies && !dependencies.canDelete ? <><p>{labels.blocked}</p><ul>{blockers.map(([key, value]) => <li key={key}>{dependencyLabels[locale][key as keyof typeof dependencyLabels.en] ?? key}: {(value as { total: number }).total}</li>)}</ul></> : null}
      <div className="modal-actions"><Button variant="outline" onPress={() => setOpen(false)}>{labels.cancel}</Button>{dependencies?.canDelete ? <Button isDisabled={loading} variant="danger" onPress={() => void remove()}>{labels.confirm}</Button> : null}</div>
    </div></Dialog>
  </>
}
