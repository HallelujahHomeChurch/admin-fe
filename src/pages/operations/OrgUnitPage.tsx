import { Button, DataTableFrame, StatusBadge } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { ChurchUnit } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const copy = {
  'zh-Hant': { title: '組織單位', add: '新增組織單位', create: '建立組織單位', cancel: '取消', key: '識別碼', name: '名稱', kind: '類型', parent: '上層單位', none: '無', status: '狀態', organization: '教會', congregation: '會堂', family: '家族', small_group: '小家' },
  'zh-Hans': { title: '组织单位', add: '新增组织单位', create: '建立组织单位', cancel: '取消', key: '识别码', name: '名称', kind: '类型', parent: '上层单位', none: '无', status: '状态', organization: '教会', congregation: '会堂', family: '家族', small_group: '小家' },
  en: { title: 'Organization units', add: 'Add organization unit', create: 'Create organization unit', cancel: 'Cancel', key: 'Key', name: 'Name', kind: 'Kind', parent: 'Parent', none: 'None', status: 'Status', organization: 'Church', congregation: 'Congregation', family: 'Family', small_group: 'Small group' },
  ja: { title: '組織単位', add: '組織単位を追加', create: '組織単位を作成', cancel: 'キャンセル', key: 'キー', name: '名前', kind: '種類', parent: '上位単位', none: 'なし', status: '状態', organization: '教会', congregation: '会堂', family: '家族', small_group: '小グループ' },
  ko: { title: '조직 단위', add: '조직 단위 추가', create: '조직 단위 만들기', cancel: '취소', key: '키', name: '이름', kind: '종류', parent: '상위 단위', none: '없음', status: '상태', organization: '교회', congregation: '회중', family: '가족', small_group: '소그룹' },
} as const

export function OrgUnitPage() {
  const { operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState({ key: '', name: '', kind: 'family' as ChurchUnit['kind'], parentId: '' })
  const canManage = hasPermission(profile, 'memberships:manage')
  const load = useCallback(() => operationsApi.listChurchUnits({ includeArchived: true }).then(setUnits), [operationsApi])
  useEffect(() => { void load() }, [load])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!canManage || !draft.key.trim() || !draft.name.trim()) return
    await operationsApi.createChurchUnit({ key: draft.key.trim(), name: draft.name.trim(), kind: draft.kind, ...(draft.parentId ? { parentId: draft.parentId } : {}) }, crypto.randomUUID())
    setCreating(false); setDraft({ key: '', name: '', kind: 'family', parentId: '' }); await load()
  }

  const names = new Map(units.map((unit) => [unit.id, unit.name]))
  return <section className="page-stack cms-list-page"><div className="list-toolbar"><h1>{labels.title}</h1>{canManage ? <Button onPress={() => setCreating(true)}>{labels.add}</Button> : null}</div>
    {creating ? <form className="operations-form-grid" onSubmit={(event) => void submit(event)}><label>{labels.key}<input aria-label={labels.key} value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value })} /></label><label>{labels.name}<input aria-label={labels.name} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label><label>{labels.kind}<select aria-label={labels.kind} value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value as ChurchUnit['kind'] })}>{(['organization', 'congregation', 'family', 'small_group'] as const).map((kind) => <option key={kind} value={kind}>{labels[kind]}</option>)}</select></label><label>{labels.parent}<select aria-label={labels.parent} value={draft.parentId} onChange={(event) => setDraft({ ...draft, parentId: event.target.value })}><option value="">{labels.none}</option>{units.filter((unit) => unit.status === 'active').map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label><div><Button type="button" variant="secondary" onPress={() => setCreating(false)}>{labels.cancel}</Button> <Button type="submit">{labels.create}</Button></div></form> : null}
    <DataTableFrame><table className="data-table"><thead><tr><th>{labels.name}</th><th>{labels.kind}</th><th>{labels.parent}</th><th>{labels.status}</th></tr></thead><tbody>{units.map((unit) => <tr key={unit.id}><td><strong>{unit.name}</strong></td><td>{labels[unit.kind]}</td><td>{unit.parentId ? names.get(unit.parentId) ?? unit.parentId : labels.none}</td><td><StatusBadge tone={unit.status === 'active' ? 'success' : 'neutral'}>{unit.status}</StatusBadge></td></tr>)}</tbody></table></DataTableFrame>
  </section>
}
