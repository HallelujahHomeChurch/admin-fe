import { Button, Input, Label, TextField } from '@hallelujahhomechurch/ui'
import { Plus, Mail, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import { AdminSectionCard } from '../../components/patterns/AdminSectionCard'
import type { ResourceManager } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { mediaCopy } from './resource-media-copy'
import { useResourceSection } from './useResourceSection'

export type SectionProps = {resourceId: string; onState: (state: {dirty: boolean; busy: boolean}) => void}
export function ResourceManagers({resourceId, onState}: SectionProps) {
  const {operationsApi} = useAuth()
  const {locale, messages} = useLocale()
  const t = mediaCopy[locale]
  const read = useCallback((signal: AbortSignal) => operationsApi.getResourceManagers(resourceId,signal), [operationsApi, resourceId])
  const section = useResourceSection(read, onState)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<ResourceManager[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const term = query.trim()
  useEffect(() => {
    setMatches(null); setFailed(false)
    if (!open || term.length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void operationsApi.findResourceManagers(resourceId,term,controller.signal).then(result => {
        if (!controller.signal.aborted) setMatches(result.items)
      }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    }, 250)
    return () => {clearTimeout(timer); controller.abort()}
  }, [resourceId, operationsApi, open, term, attempt])
  const data = section.value
  const available = matches?.filter(row => !data?.items.some(item => item.accountId === row.accountId))
  function row(manager: ResourceManager, action: 'add'|'remove') {
    const label = action === 'add' ? t.add : t.remove
    return <li key={manager.accountId}>
      <span><strong>{manager.displayName || manager.email}</strong>{manager.displayName && <small>{manager.email}</small>}</span>
      <Button size="sm" variant="ghost" aria-label={label + ' ' + manager.email} isDisabled={section.blocked || (action === 'add' && (data?.items.length ?? 0) >= 50)} onPress={() => {
        if (data) section.edit({...data, items: action === 'add' ? [...data.items,manager] : data.items.filter(item => item.accountId !== manager.accountId)})
      }}>{action === 'add' ? <Plus size={18}/> : <X size={18}/>}</Button>
    </li>
  }
  return <AdminSectionCard title={t.managers} actions={<Button size="sm" variant="secondary" isDisabled={!data || section.blocked} onPress={() => {setOpen(!open); setQuery('')}}><Plus size={16}/>{open ? messages.cancel : t.add}</Button>}>
    <strong>{t.recipients}</strong>
    {open && <div className="resource-manager-search">
      <TextField autoFocus value={query} onChange={setQuery}><Label>{t.search}</Label><Input maxLength={100}/></TextField>
      {term.length >= 2 && (failed ? <Button variant="secondary" onPress={() => setAttempt(n => n + 1)}>{messages.retry}</Button> : !available ? <p role="status">{messages.loading}</p> : !available.length ? <p role="status">{t.none}</p> : <ul>{available.map(m => row(m,'add'))}</ul>)}
    </div>}
    {data && (data.items.length ? <ul className="resource-manager-list">{data.items.map(m => row(m,'remove'))}</ul> : <p role="alert">{t.warning}</p>)}
    <p className="resource-manager-note"><Mail size={16} aria-hidden="true"/>{t.notify}</p>
    <strong>{t.reviewers}</strong>
    <p>{t.authorization}</p>
    {section.state === 'loading' && <p role="status">{messages.loading}</p>}
    {section.state === 'saved' && <p role="status">{t.saved}</p>}
    {(section.state === 'error' || section.state === 'stale') && <p role="alert">{section.state === 'stale' ? t.stale : t.failed} <Button variant="secondary" size="sm" onPress={section.reload}>{messages.retry}</Button></p>}
    {data && section.dirty && <div className="toolbar-actions"><Button isDisabled={section.blocked || data.items.length === 0} onPress={async () => {
        if (await section.save(() => operationsApi.setResourceManagers(resourceId,data.version,data.items.map(m => m.accountId)))) {setOpen(false); setQuery('')}
      }}>{messages.save}</Button>
      <Button variant="ghost" isDisabled={section.state === 'saving'} onPress={section.reset}>{messages.cancel}</Button></div>}
  </AdminSectionCard>
}
