/* oxlint-disable react/only-export-components -- This dev-only entry mounts the fixture controls. */
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { useState } from 'react'
import { Button, Select } from '@hallelujahhomechurch/ui'
import { AppLayout } from '../../src/components/AppLayout'
import { LocaleProvider, useLocale } from '../../src/preferences/locale-context'
import { DataRequestsPage, type AdminCorrectionAction, type AdminCorrectionView } from '../../src/pages/DataRequestsPage'
import '../../src/index.css'
import '@hallelujahhomechurch/ui/styles.css'
import './preview.css'
import { initializePreviewLocale } from './locale'

if (!import.meta.env.DEV) throw new Error('Development fixtures only')
window.fetch = async () => { throw new Error('Network disabled in email correction fixture preview') }
const params = new URLSearchParams(location.search)
initializePreviewLocale(location.search)
document.documentElement.dataset.theme = params.get('theme') === 'dark' ? 'dark' : 'light'
document.documentElement.style.colorScheme = document.documentElement.dataset.theme
const states = ['list', 'empty', 'error', 'loading', 'detail', 'self', 'completed', 'cancelled', 'expired', 'superseded', 'invalidated', 'forbidden', 'not_found', 'checking', 'conflict', 'unavailable']
function Preview() {
  const { locale, setLocale } = useLocale()
  const [state, setState] = useState(params.get('state') ?? 'list')
  const [long, setLong] = useState(params.get('long') === '1')
  const [enabled, setEnabled] = useState(params.get('disabled') !== '1')
  const [busy, setBusy] = useState(false)
  const request = { id: 'fixture-request', applicantName: long ? '陳恩典 Grace Alexandra Elizabeth Chen Grace Alexandra Elizabeth Chen' : '陳恩典 Grace Chen', applicantId: 'fixture-person', currentEmail: long ? 'grace.very-long.current-account-address+church-office@example-with-a-very-long-subdomain.example.test' : 'grace.current@example.test', newEmail: long ? 'grace.very-long.corrected-account-address+church-office@example-with-a-very-long-subdomain.example.test' : 'grace.new@example.test', verifiedAt: '2026-10-16T09:30:00Z', expiresAt: '2026-10-23T08:30:00Z', approvedBy: '林平安 Peace Lin', completedAt: '2026-10-16T10:00:00Z' }
  function action(action: AdminCorrectionAction) {
    if (action === 'approve') setState('completed')
    else if (action === 'view') setState('detail')
    else if (action === 'back' || action === 'home') setState('list')
    else if (action === 'refresh') setState(['conflict', 'unavailable'].includes(state) ? 'detail' : 'list')
  }
  return <><aside className="fixture-controls" aria-label="Fixture preview controls"><strong>Local fixtures · Admin</strong>
    <Select label="State" selectedKey={state} items={states.map(id => ({ id, label: id }))} onSelectionChange={setState} />
    <Select label="Locale" selectedKey={locale} items={['zh-Hant', 'zh-Hans', 'en'].map(id => ({ id, label: id }))} onSelectionChange={value => setLocale(value as typeof locale)} />
    <Select label="Theme" defaultSelectedKey={params.get('theme') ?? 'light'} items={['light', 'dark'].map(id => ({ id, label: id }))} onSelectionChange={theme => { document.documentElement.dataset.theme = theme; document.documentElement.style.colorScheme = theme }} />
    <Button variant="secondary" onPress={() => setLong(!long)}>Long content: {long ? 'on' : 'off'}</Button><Button variant="secondary" onPress={() => setEnabled(!enabled)}>Enabled: {enabled ? 'on' : 'off'}</Button><Button variant="secondary" onPress={() => setBusy(!busy)}>Busy: {busy ? 'on' : 'off'}</Button>
    </aside><AppLayout donationSandboxEnabled={false}><DataRequestsPage locale={locale} view={['self', 'conflict', 'unavailable'].includes(state) ? 'detail' : state as AdminCorrectionView} request={state === 'completed' ? { ...request, currentEmail: '', newEmail: '' } : request} requests={[request, { ...request, id: 'fixture-request-2', applicantName: '王喜樂 Joy Wang', applicantId: 'fixture-person-2' }]} self={state === 'self'} enabled={enabled} busy={busy} hasMore={false} error={state === 'conflict' ? 'conflict' : state === 'unavailable' ? 'unavailable' : undefined} onAction={action} /></AppLayout></>
}
const router = createMemoryRouter([{ path: '*', element: <LocaleProvider><Preview /></LocaleProvider> }], { initialEntries: ['/data-requests'] })
createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />)
