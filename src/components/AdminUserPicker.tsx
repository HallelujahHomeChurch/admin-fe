import { useLocale } from '../preferences/locale-context'
import { displayAccountName } from '../lib/account-display'
import { SearchableSelect, type SearchableSelectItem } from '@hallelujahhomechurch/ui'
import { useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-context'

export function AdminUserPicker({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (id: string) => void }) {
  const { api } = useAuth()
  const { messages } = useLocale()
  const [query, setQuery] = useState('')
  const [selectedLabel, setSelectedLabel] = useState('')
  const [items, setItems] = useState<SearchableSelectItem[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!value) setSelectedLabel('')
  }, [value])

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setLoading(true)
      void api.listMembershipDirectoryUsers({ page: 1, perPage: 20, search: query.trim(), signal: controller.signal })
        .then(({ users }) => setItems(users.map((user) => ({ id: user.id, label: user.email, description: displayAccountName(user, messages.memberFallback), section: 'user' }))))
        .catch(() => { if (!controller.signal.aborted) setItems([]) })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 200)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [api, query, messages.memberFallback])

  return <SearchableSelect emptyText="—" inputValue={query} isLoading={loading} items={items} label={label} loadingText="…" placeholder={selectedLabel || placeholder} sectionLabels={{ user: label }} onInputChange={setQuery} onSelectionChange={(id) => { setSelectedLabel(items.find((item) => item.id === id)?.label ?? ''); onChange(id) }} />
}
