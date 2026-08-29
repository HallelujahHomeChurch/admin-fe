import { useRef, type KeyboardEvent } from 'react'

type LocaleTab = { id: string; label: string }

function localeTabID(locale: string) { return `locale-tab-${locale}` }
function localePanelID(locale: string) { return `locale-panel-${locale}` }

export function LocaleTabs({ label, items, selectedKey, onSelectionChange }: {
  label: string
  items: readonly LocaleTab[]
  selectedKey: string
  onSelectionChange: (key: string) => void
}) {
  const tabs = useRef<Array<HTMLButtonElement | null>>([])
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowLeft' ? (index - 1 + items.length) % items.length
          : event.key === 'ArrowRight' ? (index + 1) % items.length
            : null
    if (next === null) return
    event.preventDefault()
    tabs.current[next]?.focus()
    onSelectionChange(items[next].id)
  }
  return <div aria-label={label} className="locale-tabs" role="tablist">
    {items.map((item, index) => <button
      aria-controls={localePanelID(item.id)}
      aria-selected={item.id === selectedKey}
      className="locale-tab"
      id={localeTabID(item.id)}
      key={item.id}
      ref={(node) => { tabs.current[index] = node }}
      role="tab"
      tabIndex={item.id === selectedKey ? 0 : -1}
      type="button"
      onClick={() => onSelectionChange(item.id)}
      onKeyDown={(event) => move(event, index)}
    >{item.label}</button>)}
  </div>
}
