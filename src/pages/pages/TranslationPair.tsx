import type { ReactNode } from 'react'

export function TranslationPair({ sourceLabel, targetLabel, source, target }: {
  sourceLabel: string
  targetLabel: string
  source: ReactNode
  target: ReactNode
}) {
  return <div className="translation-field-pair">
    <div aria-label={sourceLabel} data-locale-label={sourceLabel} role="group">{source}</div>
    <div aria-label={targetLabel} data-locale-label={targetLabel} role="group">{target}</div>
  </div>
}
