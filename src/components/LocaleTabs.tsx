import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

type LocaleTab = { id: string; label: string }

function localeTabID(locale: string) { return `locale-tab-${locale}` }
function localePanelID(locale: string) { return `locale-panel-${locale}` }

export function LocaleTabs({ label, items, selectedKey, onSelectionChange }: {
  label: string
  items: readonly LocaleTab[]
  selectedKey: string
  onSelectionChange: (key: string) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const tabs = useRef<Array<HTMLButtonElement | null>>([])
  const [indicator, setIndicator] = useState({ left: 0, width: 0 })
  const selectedIndex = items.findIndex((item) => item.id === selectedKey)
  const measure = useCallback(() => {
    const tab = tabs.current[selectedIndex]
    if (tab) setIndicator({ left: tab.offsetLeft, width: tab.offsetWidth })
  }, [selectedIndex])
  useLayoutEffect(measure, [measure])
  useEffect(() => {
    const root = container.current
    if (!root || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    return () => observer.disconnect()
  }, [measure])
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
  return <div aria-label={label} className="locale-tabs" ref={container} role="tablist">
    <span aria-hidden="true" className="locale-tabs-indicator" data-locale-indicator style={{ transform: `translate3d(${indicator.left}px, 0, 0)`, width: `${indicator.width}px` }} />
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
