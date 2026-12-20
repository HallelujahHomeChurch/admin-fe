import { useStaffCopy } from '../../preferences/staff-copy'
import {
  AlertDialog,
  Button,
  Dialog,
  Select,
  StatusBadge,
  Tabs,
} from '@hallelujahhomechurch/ui'
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { AdminPageHeader, AdminSectionCard } from '../../components/patterns'
import './groups.css'

type Scope = { event: string; version: string; scope: string }
// A proof seals this group's action, audience, roster, and plan on the server.
// A missing proof means the action is unavailable, not zero recipients.
type Audience = { seal: string; count: number }
type Group = {
  id: string
  name: string
  capacity: number
  details: string
  published: string | null
  publish?: Audience
  withdraw?: Audience
}
type Person = {
  id: string
  label: string
  draft: string | null
  visible: string | null
  mutualPreference?: string
}
export type GroupSnapshot = Scope & {
  revision: string
  plan: string
  mode: 'assign' | 'survey' | 'view'
  groups: Group[]
  people: Person[]
}
type Change =
  | { action: 'move'; from: string | null; to: string | null; people: string[] }
  | { action: 'publish' | 'withdraw'; to: string; seal: string }
type Request = Scope & {
  revision: string
  plan: string
  operation: string
} & Change
type Failure = 'forbidden' | 'stale' | 'full'
export interface AssignmentSource {
  read(
    scope: Scope,
    signal: AbortSignal,
  ): Promise<GroupSnapshot | 'forbidden' | 'stale'>
  apply(input: Request, signal: AbortSignal): Promise<'saved' | Failure>
}
// Host must rotate version on session, role, or activity changes. A snapshot
// contains all qualified people for one direction or room night, not a page.
type Props = {
  event: string
  version: string
  title: string
  initial: string
  scopes: string[]
  categories?: Record<string, string>
  source: AssignmentSource
}
function name(scope: string, categories?: Record<string, string>) {
  if (
    /^group:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(scope) &&
    !scope.endsWith('00000000-0000-0000-0000-000000000000')
  )
    return categories?.[scope]?.trim()
      ? '活動小組・' + categories[scope].trim()
      : ''

  switch (scope) {
    case 'shuttle_out':
      return '去程接駁'
    case 'shuttle_back':
      return '回程接駁'
    case 'flight_out':
      return '去程航班'
    case 'flight_back':
      return '回程航班'
    default:
      return /^room:\d{4}-\d\d-\d\d$/.test(scope)
        ? scope.slice(5) + ' 住宿'
        : ''
  }
}
function valid(data: GroupSnapshot, ctx: Scope) {
  const ids = new Set(data.groups.map((g) => g.id))
  const distinct = (values: string[]) =>
    values.every((k) => k.trim()) && new Set(values).size === values.length
  const count = (n: number) => Number.isSafeInteger(n) && n >= 0
  return (
    data.scope === ctx.scope &&
    data.event === ctx.event &&
    data.version === ctx.version &&
    data.revision &&
    data.plan &&
    ['assign', 'survey', 'view'].includes(data.mode) &&
    !ids.has('__unassigned__') &&
    distinct(data.groups.map((g) => g.id)) &&
    distinct(data.groups.map((g) => g.name)) &&
    distinct(data.people.map((p) => p.id)) &&
    distinct(data.people.map((p) => p.label)) &&
    data.people.every((p) => p.draft === null || ids.has(p.draft)) &&
    data.groups.every(
      (g) =>
        count(g.capacity) &&
        [g.publish, g.withdraw].every(
          (a) => !a || (a.seal.trim() && count(a.count)),
        ),
    )
  )
}
export function RegistrationGroups(p: Props) {
  const tr = useStaffCopy()

  if (
    !p.event ||
    !p.version ||
    !p.scopes.includes(p.initial) ||
    p.scopes.some((s) => !name(s, p.categories)) ||
    new Set(p.scopes).size !== p.scopes.length
  )
    return <p role="alert">{tr("沒有查看這項安排的權限。")}</p>
  return (
    <Workspace
      key={JSON.stringify([
        p.event,
        p.version,
        p.initial,
        p.scopes,
        p.categories,
      ])}
      {...p}
    />
  )
}
const errors = {
  forbidden: '權限已變更，請重新進入活動。',
  stale: '安排已變動，請重新核對最新名單。',
  full: '名額已滿，原安排未變。',
  unknown: '尚未收到結果，請重新查詢後核對，勿重複操作。',
  failed: '無法查詢安排，請稍後重試。',
}
function Workspace(p: Props) {
  const tr = useStaffCopy()

  function heading(id: string) {
    const title = name(id, p.categories)
    const display = id.startsWith('group:') ? tr('活動小組・{0}', p.categories?.[id]?.trim())
      : id.startsWith('room:') ? tr('{0} 住宿', id.slice(5)) : tr(title)
    const same = p.scopes.filter((s) => name(s, p.categories) === title).sort()
    return same.length < 2
      ? display
      : tr('第 {0} 類・{1}', same.indexOf(id) + 1, display)
  }
  const [scope, choose] = useState(p.initial)
  const writing = useRef<string | null>(null)
  const [blocked, block] = useState(false)
  if (blocked) return <p role="alert">{tr(errors.forbidden)}</p>
  return (
    <section className="registration-groups">
      <AdminPageHeader title={p.title} eyebrow={tr("分房與分組")} />
      <Tabs
        label={tr("安排項目")}
        selectedKey={scope}
        onSelectionChange={(next) => {
          if (!writing.current) choose(next)
        }}
        items={p.scopes.map((id) => ({
          id,
          label: heading(id),
          content:
            scope === id ? (
              <Panel
                key={scope}
                writing={writing}
                caption={heading(id)}
                event={p.event}
                version={p.version}
                scope={id}
                source={p.source}
                deny={() => block(true)}
              />
            ) : null,
        }))}
      />
    </section>
  )
}
function Panel({
  writing,
  caption,
  event,
  version,
  scope,
  source,
  deny,
}: Scope & {
  writing: { current: string | null }
  caption: string
  source: AssignmentSource
  deny: () => void
}) {
  const tr = useStaffCopy()

  const [generation, reload] = useState(0)
  const [data, setData] = useState<GroupSnapshot | null>(null)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<keyof typeof errors | null>(null)
  const recheck = useRef(false)
  const request = useRef<AbortController | null>(null)
  const feedback = useRef<HTMLParagraphElement>(null)
  const read = useEffectEvent((ctx: Scope, signal: AbortSignal) =>
    source.read(ctx, signal),
  )
  const forbidden = useEffectEvent(() => deny())
  useLayoutEffect(() => {
    function stop() {
      request.current?.abort()
      request.current = null
      setSaving(false)
      setData(null)
      setStatus('')
      setError(writing.current ? 'unknown' : 'stale')
    }
    function hide() {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      stop()
    }
  }, [writing])
  useEffect(() => {
    if (writing.current && !recheck.current) {
      setError('unknown')
      return
    }
    recheck.current = false
    const ctx = { event, version, scope }
    const c = new AbortController()
    request.current = c
    setError(null)
    const timeout = window.setTimeout(() => {
      c.abort()
      setError('failed')
    }, 30000)
    async function get() {
      try {
        const page = await read(ctx, c.signal)
        if (c.signal.aborted) return
        if (page === 'forbidden') return forbidden()
        if (page === 'stale' || !valid(page, ctx)) setError('stale')
        else {
          if (writing.current)
            setStatus("已重新讀取，請核對這次安排是否已經生效。")
          writing.current = null
          setData(page)
        }
      } catch {
        if (!c.signal.aborted) setError('failed')
      } finally {
        window.clearTimeout(timeout)
        if (request.current === c) request.current = null
      }
    }
    void get()
    return () => {
      window.clearTimeout(timeout)
      c.abort()
    }
  }, [event, version, scope, generation, writing])
  useEffect(() => {
    if (status || error) feedback.current?.focus()
  }, [status, error])
  function refresh(message: string) {
    if (message) writing.current = null
    else recheck.current = true
    setData(null)
    setStatus(message)
    setError(null)
    reload((n) => n + 1)
  }
  async function submit(change: Change) {
    if (request.current || !data || error) return
    const c = new AbortController()
    request.current = c
    writing.current = crypto.randomUUID()
    setSaving(true)
    function fail(reason: keyof typeof errors) {
      setData(null)
      setStatus('')
      setSaving(false)
      if (reason !== 'unknown') writing.current = null
      setError(reason)
    }
    const timer = window.setTimeout(() => {
      if (!c.signal.aborted) {
        c.abort()
        request.current = null
        fail('unknown')
      }
    }, 30000)
    try {
      const result = await source.apply(
        {
          event,
          version,
          scope,
          operation: writing.current,
          plan: data.plan,
          revision: data.revision,
          ...change,
        },
        c.signal,
      )
      if (c.signal.aborted) return
      if (result === 'forbidden') deny()
      else if (result !== 'saved') fail(result)
      else {
        setSaving(false)
        refresh(
          change.action === 'move'
            ? '草稿已更新，會員仍看到原安排。'
            : change.action === 'publish'
              ? '已公布本組安排。'
              : '已撤回本組安排。',
        )
      }
    } catch {
      if (!c.signal.aborted) fail('unknown')
    } finally {
      window.clearTimeout(timer)
      if (request.current === c) request.current = null
    }
  }
  if (saving) return <p role="status">{tr("正在核對並儲存，請稍候…")}</p>
  if (error)
    return (
      <>
        <p ref={feedback} tabIndex={-1} role="alert">
          {tr(errors[error])}
        </p>
        <Button onPress={() => refresh('')}>{tr("重新查詢")}</Button>
      </>
    )
  return (
    <>
      {status && (
        <p tabIndex={-1} ref={feedback} role="status">
          {tr(status)}
        </p>
      )}
      {data ? (
        <Board caption={caption} data={data} submit={submit} />
      ) : (
        <p role="status">{tr("正在核對安排…")}</p>
      )}
    </>
  )
}

type Submit = (change: Change) => Promise<void>
function Board({
  caption,
  data,
  submit,
}: {
  caption: string
  data: GroupSnapshot
  submit: Submit
}) {
  const tr = useStaffCopy()

  const [selected, select] = useState<string[]>([])
  const [destination, target] = useState('')
  const { scope, groups, people, mode } = data
  const room = scope.startsWith('room:')
  const chosen = people.filter((p) => selected.includes(p.id))
  const from = chosen[0]?.draft ?? null
  const groupName = (id: string | null) =>
    groups.find((g) => g.id === id)?.name ?? tr('尚未分配')
  const remaining = (g: Group) =>
    g.capacity === 0
      ? Infinity
      : Math.max(0, g.capacity - people.filter((p) => p.draft === g.id).length)
  const label = (g: Group) =>
    g.name +
    (g.capacity
      ? tr(room ? '・剩 {0} 床' : '・剩 {0} 位', remaining(g))
      : tr('・不限人數'))
  const choices = groups.filter((g) => g.id !== from)
  const options = choices.map((g) => ({
    id: g.id,
    label: label(g),
    isDisabled: remaining(g) < chosen.length,
  }))
  const unassigned = '__unassigned__'
  if (from !== null)
    options.push({ id: unassigned, label: tr("尚未分配"), isDisabled: false })
  const release = from !== null && destination === unassigned
  const to = choices.find((g) => g.id === destination)
  const ready =
    chosen.length > 0 && (release || (!!to && remaining(to) >= chosen.length))
  function toggle(id: string) {
    const ids = selected.includes(id)
      ? selected.filter((k) => k !== id)
      : [...selected, id]
    select(ids)
    const source = people.find((p) => ids.includes(p.id))?.draft
    const available = groups.filter(
      (g) => g.id !== source && remaining(g) >= ids.length,
    )
    target(available.length === 1 ? available[0].id : '')
  }
  return (
    <div className="group-board">
      <AdminSectionCard
        title={caption + '・' + people.length + ' ' + tr("人")}
        description={
          mode === 'assign'
            ? tr("先選同一組的人，再核對目的地。儲存草稿後須另外公布。")
            : mode === 'survey'
              ? tr("只調查需求，不會自動分配。")
              : tr("只能查看，無法調整。")
        }
      >
        {!people.length && <p role="status">{tr("目前沒有人需要安排。")}</p>}
        {people.map((p) => (
          <div className="group-row" key={p.id}>
            <label>
              {mode === 'assign' && (
                <input
                  aria-label={tr('選取{0}', p.label)}
                  type="checkbox"
                  checked={selected.includes(p.id)}
                  disabled={!!chosen.length && p.draft !== from}
                  onChange={() => toggle(p.id)}
                />
              )}
              {p.label}
            </label>
            <div>
              {tr("草稿")}　{groupName(p.draft)}
              <br />
              {tr("會員看到")}　{p.visible ?? tr("未公布")}
            </div>
            {room && p.mutualPreference && (
              <small>{tr("雙方同房意願 {0}（尚需安排）", p.mutualPreference)}</small>
            )}
          </div>
        ))}
        {mode === 'assign' && chosen.length > 0 && (
          <div className="group-tools">
            <Select
              key={JSON.stringify(selected)}
              label={room ? tr("移入房間") : tr("移入組別")}
              placeholder={tr("請選擇")}
              items={options}
              selectedKey={destination || undefined}
              onSelectionChange={target}
            />
            {choices
              .filter((g) => remaining(g) < chosen.length)
              .map((g) => (
                <p key={g.id} role="status">{tr("{0}{1}，無法移入。", g.name, remaining(g) === 0 ? tr("已滿") : tr("剩餘名額不足"))}</p>
              ))}
            {!choices.length && <p>{tr("目前沒有其他組別。")}</p>}
            <Dialog
              title={tr("核對移組")}
              closeLabel={tr("關閉")}
              trigger={<Button isDisabled={!ready}>{tr("核對移組")}</Button>}
            >
              {(close) => (
                <div className="group-confirm">
                  <p>
                    {caption}・{groupName(from)} →{' '}
                    {release ? tr("尚未分配") : to?.name}
                  </p>
                  <p>{chosen.map((p) => p.label).join('、')}</p>
                  <p>{tr("只更新這項安排的草稿，不影響其他項目。")}</p>
                  <Button variant="secondary" onPress={close}>
                    {tr("取消")}
                  </Button>
                  <Button
                    isDisabled={!ready}
                    onPress={() => {
                      if (ready) {
                        close()
                        void submit({
                          action: 'move',
                          from,
                          to: release ? null : destination,
                          people: selected,
                        })
                      }
                    }}
                  >
                    {tr("確認移組")}
                  </Button>
                </div>
              )}
            </Dialog>
          </div>
        )}
      </AdminSectionCard>
      {groups.map((g) => (
        <AdminSectionCard
          key={g.id}
          title={label(g)}
          description={tr("草稿・") + g.details}
        >
          <div className="group-tools">
            <StatusBadge>
              {g.published !== null ? tr("已公布") : tr("尚未公布")}
            </StatusBadge>
            {g.published && <span>{tr("會員可見・{0}", g.published)}</span>}
            {mode === 'assign' && g.publish && (
              <Announce
                action="publish"
                group={g}
                proof={g.publish}
                caption={caption}
                submit={submit}
              />
            )}
            {mode !== 'view' && g.withdraw && g.published !== null && (
              <Announce
                action="withdraw"
                group={g}
                proof={g.withdraw}
                caption={caption}
                submit={submit}
              />
            )}
          </div>
        </AdminSectionCard>
      ))}
    </div>
  )
}
function Announce({
  action,
  caption,
  proof,
  group,
  submit,
}: {
  action: 'publish' | 'withdraw'
  caption: string
  proof: Audience
  group: Group
  submit: Submit
}) {
  const tr = useStaffCopy()

  const verb = tr(action === 'publish' ? '公布' : '撤回')
  return (
    <AlertDialog
      trigger={<Button variant="secondary">{tr('{0}{1}', verb, group.name)}</Button>}
      title={verb + caption + '・' + group.name}
      description={
        <span className="group-announcement">
          {((action === 'withdraw' ? group.published : group.details) ||
            group.name) +
            tr("。確認後立即") +
            verb +
            tr("，影響") + ' ' +
            proof.count +
            ' ' + tr("位收件人，不會自動發送通知。")}
        </span>
      }
      confirmLabel={tr('確認{0}', verb)}
      cancelLabel={tr("取消")}
      confirmVariant={action === 'publish' ? 'primary' : 'danger'}
      onConfirm={() => submit({ action, to: group.id, seal: proof.seal })}
    />
  )
}
