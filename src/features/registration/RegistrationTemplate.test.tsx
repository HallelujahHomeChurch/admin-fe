import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import {
  RegistrationTemplate,
  type CreateDraft,
  type DraftRequest,
  type DraftResult,
} from './RegistrationTemplate'
function fixture() {
  const copy = {
    id: 'event',
    version: 'r1',
    kind: 'copy' as const,
    title: '合成年會',
  }
  const template = {
    id: 'base',
    version: 'r2',
    kind: 'template' as const,
    title: '講座',
  }
  const success = (r: DraftRequest): DraftResult => ({
    ...r,
    status: 'created',
    id: 'draft',
    version: 'new',
    published: false,
    url: null,
    schedule: null,
  })
  const create = vi.fn<CreateDraft>(async (r) => success(r))
  const props = {
    allowed: true,
    contextVersion: 'c1',
    sources: [copy, template],
    create,
  }
  return { props, success, create, user: userEvent.setup() }
}
const press = () => screen.getByRole('button', { name: '建立草稿' })
it('retains the reviewed eight settings and starts unpublished', async () => {
  const { props, user, create } = fixture()
  render(<RegistrationTemplate {...props} />)
  await user.click(screen.getByText(/進階設定/))
  await user.click(screen.getByLabelText('統計儀表板'))
  await user.click(press())
  expect(await screen.findByText('草稿已建立，尚未發布')).toHaveFocus()
  const request = create.mock.calls[0][0]
  expect(request.source).toEqual({ kind: 'copy', id: 'event', version: 'r1' })
  expect(request.modules).toEqual([
    'page',
    'form',
    'rules',
    'fees',
    'rooms',
    'groups',
    'notices',
    'exports',
  ])
  expect(screen.getByText(/網址與發布時間尚未設定/)).toBeVisible()
  expect(screen.queryByText('統計儀表板')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '發布' })).not.toBeInTheDocument()
})
it('pins the operation after a lost result and never silently changes source', async () => {
  const { props, user, create } = fixture()
  create.mockRejectedValueOnce(new Error('transport'))
  render(<RegistrationTemplate {...props} />)
  await user.click(press())
  await user.click(await screen.findByRole('button', { name: '重查原操作' }))
  expect(create).toHaveBeenCalledTimes(2)
  expect(create.mock.calls[0][0]).toEqual(create.mock.calls[1][0])
  await screen.findByText('草稿已建立，尚未發布')
})
it('rejects the original event, stale and published responses', async () => {
  const { props, user, create, success } = fixture()
  create.mockImplementation(async (r) => ({ ...success(r), id: 'event' }))
  render(<RegistrationTemplate {...props} />)
  await user.click(press())
  expect(await screen.findByRole('alert')).toHaveTextContent('無法核對')
})
it('discards a late reply on permission loss', async () => {
  const { props, user, create, success } = fixture()
  let finish!: () => void
  create.mockImplementation(
    (r) =>
      new Promise((resolve) => {
        finish = () => resolve(success(r))
      }),
  )
  const view = render(<RegistrationTemplate {...props} />)
  await user.click(press())
  view.rerender(<RegistrationTemplate {...props} allowed={false} />)
  await act(async () => finish())
  expect(create.mock.calls[0][1].aborted).toBe(true)
  expect(screen.queryByText('合成年會')).not.toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('權限')
})

it('rechecks omitted settings with a new operation', async () => {
  const { props, create, user } = fixture()
  create.mockResolvedValueOnce({ status: 'missing', required: ['form'] })
  render(<RegistrationTemplate {...props} />)
  await user.click(screen.getByText('進階設定'))
  await user.click(screen.getByLabelText('表單及條件邏輯'))
  await user.click(press())
  expect(await screen.findByRole('alert')).toHaveTextContent('表單及條件邏輯')
  await user.click(screen.getByLabelText('表單及條件邏輯'))
  await user.click(press())
  await screen.findByText('草稿已建立，尚未發布')
  expect(create.mock.calls[0][0].operation).not.toBe(
    create.mock.calls[1][0].operation,
  )
})
it('starts with no modules or reference for a blank event', async () => {
  const { props, create, user } = fixture()
  render(<RegistrationTemplate {...props} />)
  await user.click(screen.getByLabelText('從空白開始'))
  await user.click(press())
  await screen.findByText('草稿已建立，尚未發布')
  expect(create.mock.calls[0][0]).toMatchObject({ source: null, modules: [] })
})
it('never accepts stale versions, changed selections, old URLs or a publication', async () => {
  for (const bad of [
    { version: 'r1' },
    { contextVersion: 'c2' },
    { modules: [] },
    { published: true },
    { url: '/prior' },
    { schedule: '2030-01-01' },
  ]) {
    const { props, create, user, success } = fixture()
    create.mockImplementation(
      async (r) => ({ ...success(r), ...bad }) as DraftResult,
    )
    const view = render(<RegistrationTemplate {...props} />)
    await user.click(press())
    expect(await screen.findByRole('alert')).toHaveTextContent('無法核對')
    view.unmount()
  }
})
it('keeps the exact selection and unknown operation across a reorder', async () => {
  const { props, user, create } = fixture()
  create.mockRejectedValueOnce(new Error())
  const view = render(<RegistrationTemplate {...props} />)
  await user.click(screen.getByText('進階設定'))
  await user.click(screen.getByLabelText('統計儀表板'))
  view.rerender(
    <RegistrationTemplate {...props} sources={[...props.sources].reverse()} />,
  )
  expect(screen.getByLabelText(/合成年會/)).toBeChecked()
  await user.click(press())
  await screen.findByRole('alert')
  view.rerender(<RegistrationTemplate {...props} />)
  await user.click(screen.getByRole('button', { name: '重查原操作' }))
  expect(create.mock.calls[0][0].modules).toHaveLength(8)
  expect(create.mock.calls[0][0]).toEqual(create.mock.calls[1][0])
})
it('blocks a changed source until fresh review', () => {
  const { props } = fixture()
  const view = render(<RegistrationTemplate {...props} />)
  view.rerender(
    <RegistrationTemplate
      {...props}
      sources={[{ ...props.sources[0], version: 'new' }]}
    />,
  )
  expect(screen.getByRole('alert')).toHaveTextContent('來源')
  expect(
    screen.queryByRole('button', { name: '建立草稿' }),
  ).not.toBeInTheDocument()
})
it('never replaces an operation after a malformed missing reply', async () => {
  const { props, user, create } = fixture()
  create.mockResolvedValueOnce({ status: 'missing' } as DraftResult)
  render(<RegistrationTemplate {...props} />)
  await user.click(press())
  await user.click(await screen.findByRole('button', { name: '重查原操作' }))
  expect(create.mock.calls[1][0]).toEqual(create.mock.calls[0][0])
})
it('ignores a timed-out success and resolves the original operation', async () => {
  const { props, user, create, success } = fixture()
  let finish!: () => void
  create.mockImplementationOnce(
    (r) =>
      new Promise((resolve) => {
        finish = () => resolve(success(r))
      }),
  )
  render(<RegistrationTemplate {...props} />)
  const timer = vi.spyOn(window, 'setTimeout')
  try {
    await user.click(press())
    const fire = timer.mock.calls.find(([, ms]) => ms === 15000)?.[0]
    if (typeof fire !== 'function') throw new Error('no deadline')
    act(() => {
      fire()
    })
    await act(async () => finish())
    expect(create.mock.calls[0][1].aborted).toBe(true)
    await user.click(screen.getByRole('button', { name: '重查原操作' }))
    expect(create.mock.calls[1][0]).toEqual(create.mock.calls[0][0])
    expect(await screen.findByRole('status')).toHaveFocus()
  } finally {
    timer.mockRestore()
  }
})
