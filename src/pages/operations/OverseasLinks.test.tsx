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
  fireEvent.click(screen.getByText('海外連結'))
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
it('prefills Taipei cutoff and warns when organizer access expires earlier', async () => {
  const overseas = vi.fn().mockResolvedValue([])
  render(<OverseasLinks api={{overseas}} event={id} version={id} deadline="2027-03-31T16:00:00Z" />)
  fireEvent.click(screen.getByText('海外連結'))
  fireEvent.click(await screen.findByText('建立連結'))
  const expiry = screen.getByLabelText(/有效至/) as HTMLInputElement
  expect(expiry.value).toMatch(/^2027-04-01T00:00/)
  fireEvent.change(expiry, {target: {value: '2027-02-01T00:00'}})
  expect(screen.getByText(/負責人須提早/)).toBeTruthy()
})

it('uses the same passport statuses in the overseas group summary and does not infer missing from an error',async()=>{
  const overseas=vi.fn().mockResolvedValueOnce([{ID:id,Generation:crypto.randomUUID(),Label:'Demo',Pending:false,Expires:'2090-01-01T00:00:00Z'}])
    .mockResolvedValueOnce(['provided','overdue','missing','unverified'].map((Status,i)=>({
      Name:'Demo'+i,Code:'CODE'+i,Room:'00000000-0000-0000-0000-000000000000',Status,Provided:i===0
    })))
  render(<OverseasLinks api={{overseas}} event={id} version={id}/>)
  fireEvent.click(screen.getByText('海外連結'))
  fireEvent.click(await screen.findByText('查看團員'))
  for(const [i,label] of ['已提供','已逾期','待補件','無法核對'].entries()){
    expect(await screen.findByText(new RegExp('Demo'+i+' · '+label))).toBeVisible()
  }
})

it('filters and clears groups without making another request', async () => {
  const overseas = vi.fn().mockResolvedValue(['North','South'].map(Label => ({
    ID: crypto.randomUUID(), Generation: crypto.randomUUID(), Label, Pending: true, Expires: '2030-01-01T00:00:00Z',
  })))
  render(<OverseasLinks api={{overseas}} event={id} version={id} assignment={id} />)
  fireEvent.click(screen.getByText('海外連結'))
  const filter = await screen.findByRole('searchbox', {name:'搜尋團體'})
  fireEvent.change(filter, {target:{value:'north'}})
  expect(screen.queryByText('South')).toBeNull()
  fireEvent.click(screen.getByRole('button', {name:'清除搜尋'}))
  expect(filter).toHaveFocus()
  expect(screen.getByText('South')).toBeVisible()
  expect(overseas).toHaveBeenCalledOnce()
})
