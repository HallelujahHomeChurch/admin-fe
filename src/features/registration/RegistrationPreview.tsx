import './registration.css'
import {
  Button,
  DataTableFrame,
  Input,
  Label,
  PaginationBar,
  TextField,
} from '@hallelujahhomechurch/ui'
import { Users } from 'lucide-react'
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  AdminListPageLayout,
  AdminStatLinkCard,
  AdminPageHeader,
  AdminSectionCard,
} from '../../components/patterns'
import { matches, type Row } from './native'

// Isolated P0 usability probe. Not registered with AppLayout or the router.
// Only accepts a complete synthetic cohort. No send, export or write methods.
type Props = { allowed: boolean; version: string; rows: Row[] }
export function RegistrationPreview(props: Props) {
  const { pathname } = useLocation()
  if (!props.allowed) return <p role="alert">沒有查看報名名冊的權限。</p>
  if (pathname === '/people') return <Roster {...props} />
  return (
    <section className="page-stack">
      <AdminPageHeader
        title="活動總覽"
        description="先處理待辦，再查看完整名冊。"
      />
      <AdminSectionCard title="待辦">
        <AdminStatLinkCard
          icon={<Users />}
          to="/people"
          label="未繳清"
          count={
            props.rows.filter((row) => matches(row, 'outstanding')).length +
            ' 人'
          }
          description="查看餘額並核對提醒對象"
        />
      </AdminSectionCard>
    </section>
  )
}

function Roster({ rows, version }: Props) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('outstanding')
  const [page, setPage] = useState(1)
  const [preview, setPreview] = useState<string | null>(null)
  function reset() {
    setPreview(null)
    setPage(1)
  }
  const filtered = rows.filter(
    (row) =>
      row.confirmed &&
      row.label.includes(query.trim()) &&
      (status === 'all' || matches(row, status)),
  )
  const total = filtered.length
  const pages = Math.max(1, Math.ceil(total / 10))
  const current = Math.min(pages, page)
  const visible = filtered.slice((current - 1) * 10, current * 10)
  return (
    <AdminListPageLayout
      className="registration-roster"
      title="報名名冊"
      countLabel={total + ' 人'}
      toolbarLeft={
        <>
          <TextField
            value={query}
            onChange={(value) => {
              setQuery(value)
              reset()
            }}
          >
            <Label>搜尋姓名</Label>
            <Input />
          </TextField>
          <label>
            繳費狀態
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value)
                reset()
              }}
            >
              <option value="all">全部</option>
              <option value="outstanding">未繳清</option>
              <option value="settled">已繳清</option>
            </select>
          </label>
        </>
      }
      toolbarActions={
        <Button
          isDisabled={!total || !version}
          onPress={() => setPreview(version)}
        >
          預覽通知 {total} 人
        </Button>
      }
      notices={
        preview !== null ? (
          preview === version && total > 0 ? (
            <AdminSectionCard title="核對收件範圍">
              <p role="status">目前名單共 {total} 人。這是預覽，尚未發送。</p>
              <ul>
                {filtered.map((row) => (
                  <li key={row.id}>{row.label}</li>
                ))}
              </ul>
              <Button variant="secondary" onPress={() => setPreview(null)}>
                返回名冊
              </Button>
            </AdminSectionCard>
          ) : (
            <p role="alert">名冊已變更，請重新預覽。</p>
          )
        ) : null
      }
    >
      <DataTableFrame
        className="cms-list-frame"
        footer={
          <PaginationBar
            page={current}
            totalPages={pages}
            countLabel={total + ' 人'}
            labels={{ previous: '上一頁', next: '下一頁' }}
            onPageChange={setPage}
          />
        }
      >
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">姓名</th>
              <th scope="col">未收餘額</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id}>
                <td>{row.label}</td>
                <td>
                  {row.balance === null
                    ? '待核費'
                    : row.balance === 0
                      ? '已繳清'
                      : 'NT$ ' + row.balance.toLocaleString('zh-TW')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!total && (
          <p role="status">沒有符合條件的報名者，請調整搜尋或繳費狀態。</p>
        )}
      </DataTableFrame>
    </AdminListPageLayout>
  )
}
