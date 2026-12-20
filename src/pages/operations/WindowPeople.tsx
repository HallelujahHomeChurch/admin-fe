import { Button, Field, PaginationBar } from '@hallelujahhomechurch/ui'
import { useEffect, useEffectEvent, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import { AdminSectionCard } from '../../components/patterns'
import { denied, label } from './window-names'
import type { MembershipDirectoryUser as User, MembershipDirectoryUserList } from '../../lib/api'

type Names = Record<string, string>
export function WindowPeople({ title, description, ids, names, change, revoke }: {
  revoke: () => void
  title: string; description: string; ids: string[]; names: Names
  change?: (ids: string[], user?: User) => void
}) {
  const { api } = useAuth()
  const [search, setSearch] = useState('')
  const [page, go] = useState(1)
  const [result, setResult] = useState<MembershipDirectoryUserList>()
  const [failed, fail] = useState(false)
  const onDenied = useEffectEvent(revoke)
  const term = search.trim()
  const editing = !!change
  useEffect(() => {
    if (!term || !editing) return
    const c = new AbortController()
    const timer = window.setTimeout(() => {
      api.listMembershipDirectoryUsers({ page, perPage: 10, search: term, signal: c.signal })
        .then(data => { if (!c.signal.aborted) setResult(data) })
        .catch(reason => {
          if (c.signal.aborted) return
          if (denied(reason)) onDenied()
          else fail(true)
        })
    }, 250)
    return () => { c.abort(); clearTimeout(timer) }
  }, [api, term, page, editing])
  function clear() { setResult(undefined); fail(false) }
  return <AdminSectionCard title={title + '（' + ids.length + '）'} description={description}>
    {ids.map(id => <div className="toolbar-actions" key={id}>
      <span>{names[id] ?? '無法辨識帳號，請移除後重新選擇。'}</span>
      {change && <Button variant="ghost" onPress={() => change(ids.filter(item => item !== id))}>移除</Button>}
    </div>)}
    {change && <>
      <Field label={'搜尋' + title} placeholder="輸入姓名或信箱，核對後再加入" value={search}
        onChange={value => { if (value.trim() !== term) { clear(); go(1) } setSearch(value) }} />
      {ids.length >= 100 && <p role="status">已達 100 人上限。</p>}
      {term && !result && !failed && <p role="status">搜尋中…</p>}
      {failed && <p role="alert">無法搜尋，請確認會員目錄權限後再試。</p>}
      {result?.total === 0 && <p role="status">找不到符合的帳號。</p>}
      {result?.users.map(user => <div className="toolbar-actions" key={user.id}>
        <span>{label(user)}</span>
        <Button isDisabled={ids.length >= 100 || ids.includes(user.id) || !user.email?.trim()} aria-label={'加入' + title + ' ' + user.email}
          onPress={() => { change([...ids, user.id], user); clear(); go(1); setSearch('') }}>
          {ids.includes(user.id) ? '已加入' : '加入'}
        </Button>
      </div>)}
      {result && result.total > 10 && <PaginationBar page={page} totalPages={Math.ceil(result.total / 10)}
        countLabel={result.total + ' 人'} labels={{ previous: '上一頁', next: '下一頁' }}
        onPageChange={value => { clear(); go(value) }} />}
    </>}
  </AdminSectionCard>
}
