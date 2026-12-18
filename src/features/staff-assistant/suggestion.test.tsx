import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { StaffAssistant, type StaffAssistantProps } from '.'
import { tasks } from './registration/intents'
import { terms } from './registration/terms'

const question = '可以幫我查回程接駁有多少人嗎？'
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

function submit(
  input: string,
  onSuggest?: StaffAssistantProps['onSuggest'],
  allowedKeys = ['shuttle_back', 'shuttle_out', 'outstanding'],
) {
  const props: StaffAssistantProps = {
    context: {
      module: 'registration',
      page: 'dash',
      contextVersion: 'a',
      allowedKeys,
      dirty: false,
      hasFilter: false,
    },
    onSuggest,
    onClose: vi.fn(),
    onOpen: vi.fn(),
    onRequest: vi.fn(async () => ({ contextVersion: 'a', status: 'ok' as const, count: 4 })),
  }
  const view = render(<StaffAssistant {...props} />)
  click('助理')
  fireEvent.change(screen.getByRole('textbox'), { target: { value: input } })
  click('詢問')
  return { props, view }
}

it('sends only approved codes and waits for manual confirmation', async () => {
  const suggest = vi.fn(async () => tasks.inbound.intent)
  const { props } = submit(question, suggest)
  await screen.findByText('想查的是這一項嗎？')
  expect(suggest).toHaveBeenCalledWith(['back', 'shuttle', 'count'], expect.any(AbortSignal))
  expect(props.onRequest).not.toHaveBeenCalled()
  click(tasks.inbound.label)
  await screen.findByText('回程接駁 4 人')
  expect(props.onRequest).toHaveBeenCalledWith(tasks.inbound.intent, 'a')
  expect(props.onOpen).not.toHaveBeenCalled()
})

it('prefers an exact local task without inference', async () => {
  const suggest = vi.fn()
  submit('回程接駁', suggest)
  await screen.findByText('回程接駁 4 人')
  expect(suggest).not.toHaveBeenCalled()
})

it('keeps unknown, mixed, sensitive or excessive input local', () => {
  expect(terms('請問目前有多少人只繳了一部分？')).toEqual(['count', 'partial'])
  for (const input of [
    '回程接駁☎',
    '甲同工繳費',
    '繳費 0123',
    '護照號碼',
    '報到並發送',
    '回程接駁與繳費',
    '接駁、繳費',
    '繳費'.repeat(17),
  ]) {
    expect(terms(input)).toBeUndefined()
  }
  const suggest = vi.fn()
  submit('護照待補件：測試代號', suggest)
  expect(suggest).not.toHaveBeenCalled()
  expect(screen.getByText('請選擇要做的工作')).toBeVisible()
})

it.each([
  tasks.outbound.intent,
  tasks.current.intent,
  tasks.annual.intent,
  { ...tasks.inbound.intent, note: 'untrusted' },
  null,
])('drops untrusted suggestions %o', async (value) => {
  const { props } = submit(question, async () => value)
  await screen.findByText('請選擇要做的工作')
  expect(props.onRequest).not.toHaveBeenCalled()
  expect(screen.queryByText('untrusted')).toBeNull()
})

it('checks permissions again on a valid answer', async () => {
  submit(question, async () => tasks.inbound.intent, ['outstanding'])
  await screen.findByText('請選擇要做的工作')
  expect(screen.queryByText(tasks.inbound.label)).toBeNull()
})

it('leaves manual choices usable on failure', async () => {
  submit(question, async () => {
    throw new Error('untrusted')
  })
  await screen.findByText('請選擇要做的工作')
  click(tasks.direction.label)
  click(tasks.inbound.label)
  await screen.findByText('回程接駁 4 人')
})

it('aborts pending work on a context switch', () => {
  const suggest = vi.fn((_codes: readonly string[], _signal: AbortSignal) => new Promise<never>(() => {}))
  const { props, view } = submit(question, suggest)
  const signal = suggest.mock.calls[0][1]
  view.rerender(<StaffAssistant {...props} context={{ ...props.context, contextVersion: 'b' }} />)
  expect(signal.aborted).toBe(true)
  expect(screen.getByText('今天想做什麼？')).toBeVisible()
})
