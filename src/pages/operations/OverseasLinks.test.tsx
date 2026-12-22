import {fireEvent, render, screen} from '@testing-library/react'
import {it, vi, expect} from 'vitest'
import {overseasUrl} from './overseas-url'
import {OverseasLinks} from './OverseasLinks'
const id = crypto.randomUUID()
it('keeps the link id out of the request path and rejects malformed links', () => {
  const url = new URL(overseasUrl(id, 'admin.alive.org.tw'))
  expect(url.origin).toBe('https://www.alive.org.tw')
  expect(url.hash).toBe('#' + id)
  expect(url.search).toBe('')
  expect(url.pathname).toBe('/zh-Hant/registrations/overseas')
  expect(() => overseasUrl('bad', 'admin.alive.org.tw')).toThrow()
})
it('resumes a pending generation without replaying the password', async () => {
  const Generation = crypto.randomUUID()
  const overseas = vi
    .fn()
    .mockResolvedValueOnce([
      {ID: id, Generation, Label: 'Demo', Pending: true, Expires: '2030-01-01T00:00:00Z'},
    ])
    .mockResolvedValueOnce({})
    .mockRejectedValueOnce(Error())
  render(<OverseasLinks api={{overseas}} event={id} version={id} assignment={id} />)
  fireEvent.click(screen.getByText('海外團體連結'))
  fireEvent.click(await screen.findByText('繼續同步'))
  expect(await screen.findByText('已儲存，請重新載入清單。')).toBeTruthy()
  expect(overseas.mock.calls[1][0]).toEqual({
    Action: 'resume',
    Group: id,
    Expected: Generation,
    Event: id,
    Version: id,
    Assignment: id,
  })
})
