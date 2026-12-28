import { createElement } from 'react'
import { AssistantDrawer } from './StaffAssistant'
import type { AssistantProps } from './contract'
import { registration } from './registration/module'
import type { Intent } from './registration/intents'

export type { Answer, AssistantContext } from './contract'
export type { Intent } from './registration/intents'
export type StaffAssistantProps = AssistantProps<Intent>

const modules = { registration }

export function StaffAssistant(props: StaffAssistantProps) {
  const { context } = props
  if (!context.contextVersion || !Object.hasOwn(modules, context.module)) return null
  const feature = modules[context.module as keyof typeof modules](context)
  return feature ? createElement(AssistantDrawer<Intent>, { ...props, feature }) : null
}
