import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../../App'

afterEach(() => {
  vi.unstubAllGlobals()
  window.history.replaceState({}, '', '/')
})

const row = { id:'request-1', memberId:'member-51', churchOrgUnitId:'unit', version:1, allowedActions:['approve'], displayName:'Alex', churchName:'West' }
const member = { id:row.memberId, accountUserId:'account', version:1, createdAt:'2026-01-01T00:00:00Z', updatedAt:'2026-01-01T00:00:00Z',
  account:{accountUserId:'account',displayName:'Member 51',email:'member@example.test'} }

function deferred<T>() {
  let resolve!: (value:T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

function setup() {
  const calls: URL[] = []
  const state = {
    id:'reviewer',
    failProfile:false,
    switchOnRead:false,
    wait:Promise.resolve(),
    send:async () => Response.json({...row,version:2,status:'active'}),
  }
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.origin)
    const path = url.pathname
    calls.push(url)
    const user = {id:state.id, email:'qa@example.test', display_name:'Reviewer', avatar_url:null}
    const permissions = ['memberships:read','memberships:manage','operations:registrations:manage']
    if (path.endsWith('/session')) {
      await state.wait
      return Response.json({ authenticated:true,user,permissions,permission_availability:{status:'available'} })
    }
    if (path.endsWith('/csrf-token')) return Response.json({csrf_token:'synthetic'})
    if (path.endsWith('/session/access-token') || path.endsWith('/refresh')) return Response.json({access_token:'synthetic-'+state.id,expires_in:900})
    if (path.endsWith('/me') && state.failProfile) return Response.json({}, {status:503})
    if (path.endsWith('/me')) return Response.json({...user,permissions,is_active:true,is_email_verified:true})
    if (path.endsWith('/access')) return Response.json({memberships:[],orgRoles:[],responsibilities:[],entitlements:[],version:'one'})
    if (path.endsWith('/options')) return Response.json({global:false,entitlementCodes:[],audienceKinds:[],units:[]})
    if (path.endsWith('/member-directory') && state.switchOnRead) {
      state.switchOnRead = false
      state.id = 'replacement'
      return Response.json({code:'unauthorized'},{status:401})
    }
    if (path.endsWith('/member-directory')) return Response.json({page:Number(url.searchParams.get('page')),items:[member]})
    if (path.endsWith('/membership-request-queue')) return Response.json({page:1,items:[row]})
    if (path.endsWith('/members/member-51')) return Response.json(member)
    if (path.endsWith('/approve')) return state.send()
    return Response.json([])
  })
  window.history.replaceState({}, '', '/memberships?q=member&page=2')
  render(<App config={{mockApi:false}} navigateExternal={vi.fn()} />)
  return {state,calls}
}

it('restores the original filtered page, collapsed queue and focus without putting the search in the detail URL', async () => {
  setup()
  const edit = await screen.findByRole('link',{name:/member@example.test/},{timeout:6000})
  const summary = document.querySelector('details.operations-editor-card summary')!
  fireEvent.click(summary)
  expect(summary.closest('details')).not.toHaveAttribute('open')
  fireEvent.click(edit)
  const back = await screen.findByRole('link',{name:'Back'},{timeout:6000})
  expect(location.search).toBe('')
  expect(back).toHaveAttribute('href','/memberships?q=member&page=2')
  fireEvent.click(back)
  const returned = await screen.findByRole('link',{name:/member@example.test/},{timeout:6000})
  await waitFor(() => expect(returned).toHaveFocus())
  expect(document.querySelector('details.operations-editor-card')).not.toHaveAttribute('open')
})

it('hides the directory during session checks and clears a previous reviewer’s query before reading again', async () => {
  const {state,calls} = setup()
  await screen.findByText('Member 51', {}, {timeout:6000})
  const gate = deferred<void>()
  state.wait = gate.promise
  state.id = 'replacement'
  fireEvent(window,new Event('focus'))
  expect(screen.queryByText('Member 51')).toBeNull()
  await act(async () => gate.resolve())
  await waitFor(() => expect(location.search).toBe(''), {timeout:4000})
  await screen.findByText('Member 51')
  const urls = calls.filter(url => url.pathname.endsWith('/member-directory'))
  expect(urls.map(url => url.searchParams.get('q'))).toEqual(['member',null])
})

it('keeps the write lock on focus and never replays a membership decision on recovered 401', async () => {
  const {state,calls} = setup()
  const write = deferred<Response>()
  state.send = () => write.promise
  fireEvent.click(await screen.findByRole('button',{name:'Approve'},{timeout:6000}))
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Approve'}))
  await waitFor(() => expect(calls.some(url=>url.pathname.endsWith('/approve'))).toBe(true))
  fireEvent(window,new Event('focus'))
  expect(await screen.findByRole('button',{name:'Approve'})).toBeDisabled()
  await act(async () => write.resolve(Response.json({code:'unauthorized'},{status:401})))
  await screen.findByText(/permissions changed/)
  expect(calls.filter(url=>url.pathname.endsWith('/approve'))).toHaveLength(1)
  expect(calls.filter(url=>url.pathname.endsWith('/session')).length).toBeGreaterThanOrEqual(3)
})

it('does not replay a filtered directory request under a different reviewer on a 401 refresh', async () => {
  const {state,calls} = setup()
  state.switchOnRead = true
  await screen.findByText('Member 51', {}, {timeout:6000})
  expect(location.search).toBe('')
  const urls = calls.filter(url => url.pathname.endsWith('/member-directory'))
  expect(urls.map(url => url.searchParams.get('q'))).toEqual(['member',null])
})

it('allows session retry when the current profile is unavailable during revalidation', async () => {
  const {state} = setup()
  await screen.findByText('Member 51', {}, {timeout:6000})
  state.failProfile = true
  fireEvent(window,new Event('focus'))
  const retry = await screen.findByRole('button',{name:/try again/i},{timeout:4000})
  expect(screen.queryByText('Member 51')).toBeNull()
  state.failProfile = false
  fireEvent.click(retry)
  await screen.findByText('Member 51', {}, {timeout:6000})
})
