import { useStaffCopy } from '../../preferences/staff-copy'
import { useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@hallelujahhomechurch/ui'
import {
  AdminEditorPageLayout,
  AdminSectionCard,
} from '../../components/patterns'
import './template.css'

import { labels } from './template-labels'

type Module = keyof typeof labels
const all = Object.keys(labels) as Module[]
type Origin = { kind: 'copy' | 'template'; id: string; version: string }
type Source = Origin & { title: string }
export type DraftRequest = {
  source: Origin | null
  modules: readonly Module[]
  operation: string
  contextVersion: string
}
type Created = DraftRequest & {
  status: 'created'
  id: string
  version: string
  published: false
  url: null
  schedule: null
}
export type DraftResult =
  | Created
  | { status: 'missing'; required: readonly Module[] }
  | { status: 'forbidden' | 'stale' }
// Replaying an unchanged request must return its original receipt. The
// adapter must check authorization and source versions on every call.
export type CreateDraft = (
  input: DraftRequest,
  signal: AbortSignal,
) => Promise<DraftResult>
type Props = {
  allowed: boolean
  contextVersion: string
  sources: readonly Source[]
  create: CreateDraft
}

export function RegistrationTemplate(props: Props) {
  const tr = useStaffCopy()

  if (!props.allowed || !props.contextVersion)
    return <p role="alert">{tr("沒有建立活動草稿的權限。")}</p>
  return <Editor key={props.contextVersion} {...props} />
}

function matches(r: Created, q: DraftRequest) {
  return (
    !!r.id &&
    !!r.version &&
    r.id !== q.source?.id &&
    r.version !== q.source?.version &&
    r.operation === q.operation &&
    r.contextVersion === q.contextVersion &&
    r.published === false &&
    r.url === null &&
    r.schedule === null &&
    (q.source === null
      ? r.source === null
      : r.source?.kind === q.source.kind &&
        r.source.id === q.source.id &&
        r.source.version === q.source.version) &&
    Array.isArray(r.modules) &&
    r.modules.length === q.modules.length &&
    q.modules.every((m) => r.modules.includes(m))
  )
}

function sourceKey(s: Origin) {
  return JSON.stringify([s.kind, s.id, s.version])
}

function Editor({ sources, contextVersion, create }: Props) {
  const tr = useStaffCopy()

  const [selected, select] = useState(() =>
    sources.length ? sourceKey(sources[0]) : null,
  )
  const source = sources.find((s) => sourceKey(s) === selected)
  const unavailable = selected !== null && !source
  const [chosen, choose] = useState<readonly Module[]>(source ? all : [])
  const [phase, setPhase] = useState<
    'edit' | 'busy' | 'unknown' | 'blocked' | 'done'
  >('edit')
  const [error, setError] = useState('')
  const request = useRef<DraftRequest | null>(null)
  const controller = useRef<AbortController | null>(null)
  const focus = useRef<HTMLParagraphElement>(null)
  const [created, setCreated] = useState<Created | null>(null)
  useLayoutEffect(() => () => controller.current?.abort(), [])
  useLayoutEffect(() => {
    focus.current?.focus()
  }, [phase, error, unavailable])

  async function submit() {
    if (controller.current || unavailable) return
    const q = request.current ?? {
      source: source
        ? { id: source.id, version: source.version, kind: source.kind }
        : null,
      modules: [...chosen],
      contextVersion,
      operation: crypto.randomUUID(),
    }
    request.current = q
    const pending = new AbortController()
    controller.current = pending
    setError('')
    setPhase('busy')
    function unknown() {
      if (controller.current !== pending) return
      controller.current = null
      pending.abort()
      setPhase('unknown')
    }
    const timer = window.setTimeout(unknown, 15000)
    const stop = () => window.clearTimeout(timer)
    pending.signal.addEventListener('abort', stop, { once: true })
    try {
      const r = await create(
        { ...q, source: q.source && { ...q.source }, modules: [...q.modules] },
        pending.signal,
      )
      if (pending.signal.aborted) return
      if (r.status === 'created' && matches(r, q)) {
        setCreated({ ...r, modules: [...r.modules] })
        setPhase('done')
      } else if (r.status === 'missing' && q.source) {
        if (
          !Array.isArray(r.required) ||
          !r.required.length ||
          !r.required.every((m) => all.includes(m) && !q.modules.includes(m))
        ) {
          unknown()
          return
        }
        const needed = all
          .filter((m) => r.required.includes(m))
          .map((m) => labels[m])
        request.current = null
        setError(tr("請在進階設定加選「") + needed.join('」、「') + '」。')
        setPhase('edit')
      } else {
        setError(
          r.status === 'forbidden'
            ? tr("建立權限已變更，請回到活動列表。")
            : tr("無法核對來源或草稿，請先回到活動列表確認。"),
        )
        setPhase('blocked')
      }
    } catch {
      unknown()
    } finally {
      stop()
      if (controller.current === pending) controller.current = null
    }
  }

  if (unavailable)
    return (
      <p role="alert" tabIndex={-1} ref={focus}>
        {tr("來源版本已變更或無法使用。請回到活動列表核對原操作。")}
      </p>
    )
  if (created)
    return (
      <AdminEditorPageLayout
        title={tr("新活動草稿")}
        className="registration-template"
      >
        <p tabIndex={-1} ref={focus} role="status">
          {tr("草稿已建立，尚未發布")}
        </p>
        <AdminSectionCard
          title={
            source
              ? tr("沿用") + ' ' +
                source.title +
                ' ' + tr("的") + ' ' +
                created.modules.length +
                ' ' + tr("項設定")
              : tr("空白草稿")
          }
        >
          {created.modules.length > 0 && (
            <ul>
              {created.modules.map((m) => (
                <li key={m}>{tr(labels[m])}</li>
              ))}
            </ul>
          )}
        </AdminSectionCard>
        <AdminSectionCard title={tr("發布前要核對")}>
          <p>
            {tr("網址與發布時間尚未設定。請核對日期、資格、名額、費用及保存期限，並檢查文案是否仍有舊資料。")}
          </p>
        </AdminSectionCard>
      </AdminEditorPageLayout>
    )
  if (phase === 'blocked')
    return (
      <p ref={focus} tabIndex={-1} role="alert">
        {tr(error)}
      </p>
    )
  const locked = phase !== 'edit'
  return (
    <AdminEditorPageLayout
      title={tr("建立下次活動")}
      description={tr("先建立未發布的草稿。原活動的名單、權限和寄送排程都不會帶入。")}
      className="registration-template"
    >
      <AdminSectionCard title={tr("選擇來源")}>
        <fieldset disabled={locked}>
          <legend>{tr("從哪裡開始？")}</legend>
          {sources.map((s) => (
            <label key={sourceKey(s)}>
              <input
                type="radio"
                name="registration-source"
                checked={selected === sourceKey(s)}
                onChange={() => {
                  select(sourceKey(s))
                  choose(all)
                  setError('')
                }}
              />
              {s.kind === 'copy' ? tr("複製活動") : tr("使用範本")} · {s.title}
            </label>
          ))}
          <label>
            <input
              type="radio"
              name="registration-source"
              checked={!source}
              onChange={() => {
                select(null)
                choose([])
                setError('')
              }}
            />
            {tr("從空白開始")}
          </label>
        </fieldset>
      </AdminSectionCard>
      {source && (
        <AdminSectionCard
          title={tr("沿用") + ' ' + chosen.length + ' ' + tr("項設定")}
          description={tr("只想沿用部分設定時，請展開調整。")}
        >
          <details>
            <summary>{tr("進階設定")}</summary>
            <fieldset disabled={locked}>
              <legend>{tr("要沿用的項目")}</legend>
              {all.map((m) => (
                <label key={m}>
                  <input
                    type="checkbox"
                    checked={chosen.includes(m)}
                    onChange={(e) => {
                      const checked = e.target.checked
                      choose(
                        all.filter((x) =>
                          x === m ? checked : chosen.includes(x),
                        ),
                      )
                      setError('')
                    }}
                  />
                  {tr(labels[m])}
                </label>
              ))}
            </fieldset>
          </details>
        </AdminSectionCard>
      )}
      {error && (
        <p tabIndex={-1} ref={focus} role="alert">
          {tr(error)}
        </p>
      )}
      {phase === 'unknown' && (
        <p tabIndex={-1} ref={focus} role="alert">
          {tr("還無法確認草稿是否已建立。請重查原操作，避免重複建立。")}
        </p>
      )}
      <Button
        isDisabled={
          phase === 'busy' ||
          (!!source && (!source.id || !source.version || !chosen.length))
        }
        onPress={() => void submit()}
      >
        {phase === 'unknown'
          ? tr("重查原操作")
          : phase === 'busy'
            ? tr("正在核對…")
            : tr("建立草稿")}
      </Button>
    </AdminEditorPageLayout>
  )
}
