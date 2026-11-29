import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {beforeEach, expect, it, vi} from 'vitest'
import {useAuth} from '../../auth/auth-context'
import {LocaleProvider} from '../../preferences/locale-context'
import {getAdminLocaleCookie} from '../../preferences/preferences'
import {StudioChat} from './StudioChat'
import {initializeMockChat, mockBroadcastChat} from '../../lib/mock-broadcast-chat'

vi.mock('../../auth/auth-context', () => ({useAuth: vi.fn()}))
const api = {
  broadcastChatSetting: vi.fn(mockBroadcastChat.broadcastChatSetting),
  broadcastChatEvents: vi.fn(mockBroadcastChat.broadcastChatEvents),
  postBroadcastChat: vi.fn(mockBroadcastChat.postBroadcastChat),
}
let room = ''
beforeEach(() => {
  room = crypto.randomUUID()
  initializeMockChat(room)
  document.cookie = getAdminLocaleCookie('en')
  vi.clearAllMocks()
  vi.mocked(useAuth).mockReturnValue({cmsApi: api} as unknown as ReturnType<typeof useAuth>)
})
function show(editable = true, live = true) {
  return render(<LocaleProvider><StudioChat room={room} editable={editable} live={live} ended={false}/></LocaleProvider>)
}
it('preserves IME composition and multiline input, retries the same channel message once', async () => {
  show()
  const input = await screen.findByRole('textbox')
  await screen.findByText('No messages yet')
  fireEvent.change(input, {target: {value:'週日平安'}})
  for (const key of [{isComposing:true}, {keyCode:229}, {shiftKey:true}]) fireEvent.keyDown(input, {key:'Enter', ...key})
  expect(api.postBroadcastChat).not.toHaveBeenCalled()
  api.postBroadcastChat.mockRejectedValueOnce(new Error('Lost response'))
  fireEvent.keyDown(input, {key:'Enter'})
  await screen.findByText('Message was not sent. Try again.')
  expect(input).toHaveValue('週日平安')
  fireEvent.click(screen.getByRole('button',{name:'Send message'}))
  const log = screen.getByRole('log')
  await within(log).findByText('週日平安')
  expect(within(log).getByText('哈利路亞家教會')).toBeInTheDocument()
  expect(log.querySelector('img')).toHaveAttribute('src','/assets/brand/logo.png')
  expect(api.postBroadcastChat.mock.calls[0][2]).toBe(api.postBroadcastChat.mock.calls[1][2])
  expect(input).toHaveValue('')
  expect(input).toHaveFocus()
})
it('freezes visible history while reading and returns focus to the latest messages', async () => {
  show(false)
  const log = await screen.findByRole('log')
  await screen.findByText('No messages yet')
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(screen.getByRole('switch')).toBeDisabled()
  const post = (text: string) => act(() => mockBroadcastChat.postBroadcastChat(room, text, crypto.randomUUID(), new AbortController().signal))
  await post('First')
  await screen.findByText('First')
  Object.defineProperties(log,{scrollHeight:{value:600},clientHeight:{value:200}})
  fireEvent.scroll(log,{target:{scrollTop:50}})
  await post('Next')
  expect(screen.queryByText('Next')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Jump to latest'}))
  await screen.findByText('Next')
  expect(log).toHaveFocus()
  expect(log.scrollTop).toBe(600)
})
it('saves room policy before going live and does not subscribe to a closed room', async () => {
  show(true,false)
  const toggle = await screen.findByRole('switch')
  expect(toggle).toBeChecked()
  expect(screen.getByText('Messaging opens when the broadcast goes live.')).toBeInTheDocument()
  fireEvent.click(toggle)
  await waitFor(() => expect(toggle).not.toBeChecked())
  expect(screen.getByText('Chat is off for this broadcast')).toBeInTheDocument()
  expect(api.broadcastChatEvents).not.toHaveBeenCalled()
})
it('snapshots defaults when creating a room without changing earlier choices', async () => {
  const signal = new AbortController().signal
  await mockBroadcastChat.broadcastChatSetting(null,signal,false)
  try {
    const next = crypto.randomUUID()
    initializeMockChat(next)
    expect(await mockBroadcastChat.broadcastChatSetting(next,signal)).toBe(false)
    expect(await mockBroadcastChat.broadcastChatSetting(room,signal)).toBe(true)
  } finally {
    await mockBroadcastChat.broadcastChatSetting(null,signal,true)
  }
})
