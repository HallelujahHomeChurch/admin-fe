import { Search } from 'lucide-react'
import './resource-workspace-nav.css'

export function OperationsSearch({ label, placeholder, value, onChange, disabled }: {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  return <div className="resource-directory-search">
    <Search size={16} aria-hidden="true" />
    <input disabled={disabled} type="search" aria-label={label} placeholder={placeholder} value={value}
      autoComplete="off" onChange={event => onChange(event.target.value)} />
  </div>
}
