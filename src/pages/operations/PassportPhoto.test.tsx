import {act, fireEvent, render, screen, within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {expect, it, vi} from 'vitest'
import {Sheet} from './AnnualGrid'
import {PassportDetail} from './PassportDetail'
import type {Person} from './usePassports'

const event = crypto.randomUUID(), version = crypto.randomUUID(), assignment = crypto.randomUUID()
const photo = {present: true, version: crypto.randomUUID()}
const image = {version: photo.version, imageBase64: '_9j_2Q'}
const person: Person = {
  Entry: crypto.randomUUID(), Subject: crypto.randomUUID(), Revision: crypto.randomUUID(),
  Group: crypto.randomUUID(), GroupLabel: 'Sample group', Code: 'TEST', Name: 'Sample', Status: 'provided', PassportMode: 'booking',
  PassportUntil: '2099-03-01T00:00:00Z', Extended: false, CanRead: false, CanExtend: false, CanReadPhoto: true,
}
const preview = () => screen.findByRole('button', {name: /預覽.*照片/})
function setup(overseas = vi.fn().mockResolvedValueOnce(photo), p = person, endsAt = '2099-04-01T00:00:00Z') {
  const props = {api:{overseas}, event, version, assignment, endsAt, busy:vi.fn(), fail:vi.fn(), reload:vi.fn()}
  const close = vi.fn()
  const panel = (row: Person) => <Sheet title="Sample" close={close}><PassportDetail {...props} p={row} /></Sheet>
  const view = render(panel(p))
  return {overseas, close, update: (next: Person) => view.rerender(panel(next))}
}

it('keeps photo permission independent of text access and reads only the reviewed version', async () => {
  const {overseas, close} = setup()
  const button = await preview()
  const scope = {Event:event, Version:version, Assignment:assignment, Entry:person.Entry, Subject:person.Subject, Expected:person.Revision}
  expect(overseas).toHaveBeenCalledTimes(1)
  expect(overseas.mock.calls[0][0]).toEqual({...scope, Action:'passportPhotoStatus'})
  expect(screen.queryByText('查看護照')).toBeNull()
  overseas.mockResolvedValueOnce(image)
  await userEvent.click(button)
  expect(overseas.mock.calls[1][0]).toEqual({...scope, Action:'passportPhotoRead', AttachmentVersion:photo.version})
  const dialog = within(await screen.findByRole('dialog', {name:'護照照片'}))
  const img = dialog.getByRole('img')
  expect(img).toHaveAttribute('src', 'data:image/jpeg;base64,/9j/2Q')
  expect(img.closest('[data-sentry-block]')).not.toBeNull()
  expect(dialog.queryByText('使用這張')).toBeNull()
  await userEvent.click(dialog.getByRole('button', {name:'放大'}))
  await userEvent.click(dialog.getByRole('button', {name:'向右旋轉'}))
  expect(dialog.getByText('150% · 90°')).toBeVisible()
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('img')).toBeNull()
  expect(close).not.toHaveBeenCalled()
  expect(screen.getByRole('dialog', {name:'Sample'})).toBeVisible()
})

it('does not query photos with only text permission', () => {
  const {overseas} = setup(vi.fn(), {...person, CanRead:true, CanReadPhoto:false})
  expect(screen.getByText('查看護照')).toBeVisible()
  expect(screen.queryByText('預覽照片')).toBeNull()
  expect(overseas).not.toHaveBeenCalled()
})

it.each(['hide','cancel','revision','permission'])('discards a delayed read on %s', async reason => {
  let finish!: (data:unknown)=>void
  const {overseas, update} = setup()
  overseas.mockImplementationOnce(() => new Promise(resolve => { finish=resolve })).mockResolvedValue({present:false})
  fireEvent.click(await preview())
  const signal = overseas.mock.calls[1][1] as AbortSignal
  if (reason === 'hide') {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    try {fireEvent(document,new Event('visibilitychange'))} finally {hidden.mockRestore()}
  } else if (reason === 'cancel') fireEvent.click(screen.getByRole('button', {name:'關閉'}))
  else update(reason==='revision' ? {...person, Revision:crypto.randomUUID()} : {...person, CanReadPhoto:false})
  expect(signal.aborted).toBe(true)
  await act(async () => finish(image))
  expect(document.querySelector('img')).toBeNull()
  expect(screen.queryByRole('dialog',{name:'護照照片'})).toBeNull()
})

it.each([1000,60000])('removes a displayed image at the earlier of event end and one minute (%i)', async limit => {
  const now = Date.now()
  setup(vi.fn().mockResolvedValueOnce(photo).mockResolvedValueOnce(image), person, new Date(now+limit*2-1000).toISOString())
  const button = await preview()
  vi.useFakeTimers()
  try {
    vi.setSystemTime(now)
    await act(async () => fireEvent.click(button))
    act(()=>vi.advanceTimersByTime(limit-1))
    expect(document.querySelector('img')).not.toBeNull()
    act(()=>vi.advanceTimersByTime(1))
    expect(document.querySelector('img')).toBeNull()
  } finally {vi.useRealTimers()}
})

it('rejects a different attachment revision and never renders the response', async () => {
  setup(vi.fn().mockResolvedValueOnce(photo).mockResolvedValueOnce({...image,version:crypto.randomUUID()}))
  fireEvent.click(await preview())
  expect(await screen.findByRole('alert')).toHaveTextContent('無法讀取護照照片')
  expect(document.querySelector('img')).toBeNull()
})

it('does not fetch expired photos or leave their loading status visible', () => {
  const {overseas} = setup(vi.fn(),person,'2000-01-01T00:00:00Z')
  expect(overseas).not.toHaveBeenCalled()
  expect(screen.queryByText('讀取中…')).toBeNull()
  expect(screen.queryByRole('button', {name:'預覽照片'})).toBeNull()
})

it('rechecks availability on a manual retry without opening a missing photo', async () => {
  const {overseas} = setup(vi.fn().mockRejectedValueOnce(Error()).mockResolvedValueOnce({present:false}))
  await userEvent.click(await screen.findByRole('button', {name:'重新載入'}))
  expect(await screen.findByText('未附照片')).toBeVisible()
  expect(overseas.mock.calls.map(([request]) => request.Action)).toEqual(['passportPhotoStatus','passportPhotoStatus'])
})

it('clears failed decodes and allows an explicit status refresh before another read', async () => {
  const {overseas} = setup(vi.fn().mockResolvedValueOnce(photo).mockResolvedValueOnce(image).mockResolvedValueOnce({present:false}))
  await userEvent.click(await preview())
  fireEvent.error(await screen.findByRole('img'))
  expect(screen.queryByRole('img')).toBeNull()
  expect(screen.getByRole('alert')).toHaveTextContent('無法讀取護照照片')
  await userEvent.keyboard('{Escape}')
  expect(overseas).toHaveBeenCalledTimes(2)
  await userEvent.click(screen.getByRole('button', {name:'重新載入'}))
  expect(await screen.findByText('未附照片')).toBeVisible()
})
