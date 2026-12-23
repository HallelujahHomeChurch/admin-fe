import { Search, X } from 'lucide-react'
import { useRef } from 'react'
import './resource-workspace-nav.css'

export function OperationsSearch({ label, placeholder, value, onChange, clearLabel, disabled }: {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  clearLabel?: string
  disabled?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  return <div className="resource-directory-search">
    <Search size={16} aria-hidden="true" />
    <input ref={input} disabled={disabled} type="search" aria-label={label} placeholder={placeholder} value={value}
      autoComplete="off" onChange={event => onChange(event.target.value)} />
    {clearLabel && value && <button type="button" disabled={disabled} aria-label={clearLabel} onClick={() => {
      onChange('')
      input.current?.focus()
    }}><X size={16} aria-hidden /></button>}
  </div>
}
