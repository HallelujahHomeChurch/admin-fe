import userEvent from '@testing-library/user-event'

// Workflow tests enter ordinary copy in one real paste; keyboard-specific tests
// keep typing so date segments, live searches and editing keys stay covered.
export async function pasteText(element: HTMLElement, text: string) {
  await userEvent.click(element)
  await userEvent.paste(text)
}
