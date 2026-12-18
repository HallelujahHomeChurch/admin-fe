import { createOperationsClient } from '@hallelujahhomechurch/operations-client'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { RegistrationRoster } from '../../features/registration/RegistrationRoster'
import { createRegistrationRosterSource } from './registration-roster-source'

it('uses only the SDK and submits the verified selection after a separate human action', async () => {
  const user = userEvent.setup()
  const scope = { event: crypto.randomUUID(), version: crypto.randomUUID() }
  const template = { id: crypto.randomUUID(), message: '合成提醒', channel: 'inbox' as const, scheduledAt: Date.now() + 3600000 }
  const grant = { sessionVersion: crypto.randomUUID(), read: true, finance: true, notify: true, template }
  const selectionVersion = crypto.randomUUID()
  const previewId = crypto.randomUUID()
  const expiresAt = new Date(Date.now() + 120000).toISOString()
  const receipt = { previewId, expiresAt, count: 1, queued: false }
  const calls: Request[] = []
  const replies = [
    { selectionVersion, asOf: new Date().toISOString(), total: 2, rows: [
      { id: crypto.randomUUID(), label: '申請甲', balance: 1000 },
      { id: crypto.randomUUID(), label: '申請乙', balance: 2000 },
    ] },
    receipt,
    { previewId, expiresAt, labels: ['收件甲'] },
    { ...receipt, queued: true },
  ]
  const client = createOperationsClient({
    baseUrl: location.origin,
    getAccessToken: async () => null,
    refreshAfterUnauthorized: async () => null,
    fetcher: async input => {
      calls.push(new Request(input))
      return Response.json(replies.shift())
    },
  })
  const source = createRegistrationRosterSource(client, scope, () => grant)
  render(<RegistrationRoster {...scope} {...grant} source={source} title="合成活動" />)
  await user.click(await screen.findByRole('button', { name: '核對通知對象（2 人）' }))
  expect(await screen.findByText('收件甲')).toBeVisible()
  expect(calls).toHaveLength(3)
  await user.click(screen.getByRole('button', { name: '確認排程（1 人）' }))
  await screen.findByText(/已建立排程/)
  const path = location.origin + '/api/admin/operations/registrations/events/' + scope.event
  expect(calls.map(c => [c.method, c.url])).toEqual([
    ['POST', path + '/roster'],
    ['POST', path + '/notice-previews'],
    ['POST', path + '/notice-previews/' + previewId + '/recipients'],
    ['POST', path + '/notice-previews/' + previewId + '/confirm'],
  ])
  const [query, preview, review, confirm] = await Promise.all(calls.map(c => c.json()))
  expect(preview).toEqual({ contextVersion: query.contextVersion, eventVersion: scope.version, selectionVersion,
    purpose: 'outstanding', channel: 'inbox', operationId: expect.any(String), contentVersion: template.id,
    scheduledAt: new Date(template.scheduledAt).toISOString() })
  expect(review).toEqual(preview)
  expect(confirm).toEqual({ ...preview, operationId: expect.any(String) })
  expect(confirm.operationId).not.toBe(preview.operationId)
})
