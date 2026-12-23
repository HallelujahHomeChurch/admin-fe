import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import '../../../styles/admin-tokens.css'
import '../../../index.css'
import '../../../styles/admin-patterns.css'
import '@hallelujahhomechurch/ui/styles.css'
import { StaffAssistant, type Answer, type Intent } from '..'
import { cases } from '../registration/cases.json'

export function Host() {
  const [mode, setMode] = useState('ok')
  const [opened, setOpened] = useState('')
  const filtered = ['one', 'paid', 'changed'].includes(mode)
  const context = {
    module: 'registration',
    page: 'people',
    contextVersion: mode,
    hasFilter: filtered,
    dirty: true,
    allowedKeys: cases.map((row) => row.expect.key),
  }
  async function query(intent: Intent): Promise<Answer> {
    const base = { contextVersion: mode, status: 'ok' as const, asOf: new Date().toISOString() }
    if (mode === 'changed' && intent.scope === 'current') return { ...base, status: 'stale' }
    if (mode === 'unavailable' || mode === 'forbidden' || mode === 'empty') return { ...base, status: mode }
    if (intent.key === 'audience') return { ...base, currentCount: mode === 'paid' ? 0 : 1, eventCount: 2 }
    const sample = cases.find((row) => row.expect.action === intent.action && row.expect.key === intent.key)
    return { ...base, ...sample?.native }
  }
  return (
    <main>
      <h1>合成案例</h1>
      <select aria-label="案例" value={mode} onChange={(e) => setMode(e.target.value)}>
        {['ok', 'one', 'paid', 'changed', 'empty', 'forbidden', 'unavailable'].map((value) => (
          <option key={value}>{value}</option>
        ))}
      </select>
      <input aria-label="原頁未存欄位" />
      <StaffAssistant
        context={context}
        onSuggest={async (codes) => {
          if (mode === 'unavailable') throw new Error('simulated')
          if (codes.join('/') === 'back/shuttle/count') return cases[5].expect
          if (codes.join('/') === 'count/partial') return cases[0].expect
        }}
        onRequest={query}
        onOpen={(intent) => setOpened(intent.key + '/' + intent.scope)}
        onClose={() => {}}
      />
      <p>{opened}</p>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Host />)
