import { useStaffCopy } from '../../preferences/staff-copy'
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
  const tr = useStaffCopy()

  const { pathname } = useLocation()
  if (!props.allowed) return <p role="alert">{tr("沒有查看報名名冊的權限。")}</p>
  if (pathname === '/people') return <Roster {...props} />
  return (
    <section className="page-stack">
      <AdminPageHeader
        title={tr("活動總覽")}
        description={tr("先處理待辦，再查看完整名冊。")}
      />
      <AdminSectionCard title={tr("待辦")}>
        <AdminStatLinkCard
          icon={<Users />}
          to="/people"
          label={tr("未繳清")}
          count={
            tr('{0} 人', props.rows.filter((row) => matches(row, 'outstanding')).length)
          }
          description={tr("查看餘額並核對提醒對象")}
        />
      </AdminSectionCard>
    </section>
  )
}

function Roster({ rows, version }: Props) {
  const tr = useStaffCopy()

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
      title={tr("報名名冊")}
      countLabel={tr('{0} 人', total)}
      toolbarLeft={
        <>
          <TextField
            value={query}
            onChange={(value) => {
              setQuery(value)
              reset()
            }}
          >
            <Label>{tr("搜尋姓名")}</Label>
            <Input />
          </TextField>
          <label>
            {tr("繳費狀態")}
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value)
                reset()
              }}
            >
              <option value="all">{tr("全部")}</option>
              <option value="outstanding">{tr("未繳清")}</option>
              <option value="settled">{tr("已繳清")}</option>
            </select>
          </label>
        </>
      }
      toolbarActions={
        <Button
          isDisabled={!total || !version}
          onPress={() => setPreview(version)}
        >{tr("預覽通知 {0} 人", total)}</Button>
      }
      notices={
        preview !== null ? (
          preview === version && total > 0 ? (
            <AdminSectionCard title={tr("核對收件範圍")}>
              <p role="status">{tr("目前名單共 {0} 人。這是預覽，尚未發送。", total)}</p>
              <ul>
                {filtered.map((row) => (
                  <li key={row.id}>{row.label}</li>
                ))}
              </ul>
              <Button variant="secondary" onPress={() => setPreview(null)}>
                {tr("返回名冊")}
              </Button>
            </AdminSectionCard>
          ) : (
            <p role="alert">{tr("名冊已變更，請重新預覽。")}</p>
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
            countLabel={tr('{0} 人', total)}
            labels={{ previous: tr("上一頁"), next: tr("下一頁") }}
            onPageChange={setPage}
          />
        }
      >
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">{tr("姓名")}</th>
              <th scope="col">{tr("未收餘額")}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id}>
                <td>{row.label}</td>
                <td>
                  {row.balance === null
                    ? tr("待核費")
                    : row.balance === 0
                      ? tr("已繳清")
                      : 'NT$ ' + row.balance.toLocaleString('zh-TW')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!total && (
          <p role="status">{tr("沒有符合條件的報名者，請調整搜尋或繳費狀態。")}</p>
        )}
      </DataTableFrame>
    </AdminListPageLayout>
  )
}
