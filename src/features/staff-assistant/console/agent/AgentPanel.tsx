import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button, Field, Select, StatusBadge } from '@hallelujahhomechurch/ui'
import { areas } from '../catalog'
import styles from '../../assistant.module.css'
import { canUse, propose, Uncertain, validate, type Review } from './core'
import type { Context, Tool, FieldSpec, Values } from './types'

export function AgentPanel({
  ctx,
  tool,
  cancel,
  openNative,
  initial = '',
}: {
  ctx: Context
  tool: Tool
  cancel: () => void
  openNative: (user?: string) => void
  initial?: string
}) {
  const [fields, setFields] = useState<FieldSpec[]>()
  const [input, setInput] = useState<Values>({})
  const [review, setReview] = useState<Review>()
  const [busy, setBusy] = useState('正在核對可用選項…')
  const [message, setMessage] = useState('')
  const [result, setResult] = useState('')
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const locked = useRef(false)
  const first = useRef(ctx)
  useLayoutEffect(() => {
    const ctrl = new AbortController()
    request.current = ctrl
    const start = first.current
    const timer = window.setTimeout(() => {
      ctrl.abort()
      setMessage('讀取逾時，請重新選擇工作。')
      setBusy('')
    }, 15000)
    void Promise.resolve()
      .then(() => {
        if (ctrl.signal.aborted || !canUse(start, tool)) throw new Error()
        return tool.fields(start, ctrl.signal)
      })
      .then((list) => {
        if (ctrl.signal.aborted) return
        const named = list.find((f) => f.kind !== 'select' && ['title', 'name', 'subject'].includes(f.key))
        if (initial && named) setInput({ [named.key]: initial })
        if (list.some((f) => f.kind === 'select' && !f.optional && !f.options?.length))
          setMessage('目前沒有符合條件的對象，請回原頁核對。')
        else setFields(list)
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setMessage('無法取得選項，請確認權限後重試。')
      })
      .finally(() => {
        window.clearTimeout(timer)
        if (!ctrl.signal.aborted) setBusy('')
      })
    return () => {
      ctrl.abort()
      window.clearTimeout(timer)
    }
  }, [tool, initial])
  useEffect(() => {
    if (!busy) heading.current?.focus()
  }, [busy, review, message])
  useEffect(() => {
    if (!review) return
    const timer = window.setTimeout(
      () => {
        if (!locked.current) {
          setReview(undefined)
          setMessage('核對時間已過，請重新取得預覽。')
        }
      },
      Math.max(0, review.until - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [review])
  const exit = () => {
    request.current?.abort()
    cancel()
  }
  async function run(commit: boolean) {
    const signal = request.current?.signal
    if (locked.current || !fields || !signal || signal.aborted || !canUse(ctx, tool)) return
    locked.current = true
    setBusy(commit ? '正在重新核對並送出，請勿重複操作…' : '正在核對資料…')
    setMessage('')
    const timer = window.setTimeout(() => {
      if (signal.aborted) return
      request.current?.abort()
      setReview(undefined)
      setFields(undefined)
      setBusy('')
      setMessage(commit ? '執行逾時，結果未確認。請先到原頁核對，避免重複送出。' : '核對逾時，請重新選擇工作。')
    }, 30000)
    try {
      if (commit && review?.confirm) {
        const receipt = await review.confirm()
        if (signal.aborted) return
        setResult(receipt)
        setFields(undefined)
        setReview(undefined)
      } else {
        const proposal = await propose(ctx, tool, fields, input, signal)
        if (!signal.aborted) setReview(proposal)
      }
    } catch (e) {
      if (signal.aborted) return
      setReview(undefined)
      if (e instanceof Uncertain) {
        setFields(undefined)
        setMessage('無法確認執行結果。請先到原頁核對，避免重複送出。')
      } else
        setMessage(
          commit
            ? '資料、權限或有效時間已變更，未送出。請重新核對。'
            : '無法建立預覽。請核對欄位、對象狀態及權限，未送出變更。',
        )
    } finally {
      window.clearTimeout(timer)
      locked.current = false
      setBusy('')
    }
  }
  const change = (key: string, value: string) => setInput((prev) => ({ ...prev, [key]: value }))
  let valid = false
  if (fields)
    try {
      validate(fields, input)
      valid = true
    } catch {
      /* incomplete form */
    }
  return (
    <div className={styles.panel}>
      <p className={styles.meta}>
        {areas[tool.topic].label} ·{' '}
        {result ? '執行結果' : review?.confirm ? '確認變更' : review ? '查詢結果' : '準備工作'}
      </p>
      <h3 ref={heading} tabIndex={-1}>
        {tool.label}
      </h3>
      <p>{tool.impact}</p>
      <div className={styles.summary} role="status" aria-live="polite">
        {busy || message || result}
      </div>
      {!busy && fields && !review && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run(false)
          }}
        >
          {fields.map((f) => {
            const value = input[f.key] ?? ''
            const label = f.label + (f.optional ? '（選填）' : '')
            if (f.kind === 'select')
              return (
                <div key={f.key}>
                  <Select
                    label={label}
                    placeholder="請選擇"
                    items={(f.options ?? []).map((o) => ({ id: o.value, label: o.label }))}
                    selectedKey={value || undefined}
                    onSelectionChange={(v) => change(f.key, v)}
                  />
                  {f.hint && <p className={styles.meta}>{f.hint}</p>}
                </div>
              )
            if (f.kind === 'textarea')
              return (
                <label key={f.key}>
                  {label}
                  <textarea
                    className={styles.textarea}
                    autoComplete="off"
                    rows={6}
                    maxLength={f.max ?? 4000}
                    value={value}
                    onChange={(e) => change(f.key, e.target.value)}
                  />
                  {f.hint && <span className={styles.meta}>{f.hint}</span>}
                </label>
              )
            return (
              <Field
                key={f.key}
                autoComplete="off"
                label={label}
                description={f.hint}
                value={value}
                onChange={(v) => change(f.key, v)}
                maxLength={f.max ?? 200}
              />
            )
          })}
          <Button type="submit" isDisabled={!valid}>
            {tool.verb === 'inspect' || tool.topic === 'users' ? '查詢資料' : '預覽變更'}
          </Button>
        </form>
      )}
      {!busy && review && (
        <>
          <section className={styles.result}>
            <StatusBadge>{review.confirm ? '尚未送出' : '已查詢'}</StatusBadge>
            {review.summary.map((line, index) => (
              <p className={styles.summary} key={index}>
                {line}
              </p>
            ))}
          </section>
          {review.confirm && (
            <>
              <p className={styles.meta}>請在兩分鐘內確認。確認後會使用你的帳號執行這項操作。</p>
              <Button
                variant={
                  ['remove', 'disable', 'withdraw', 'reject', 'cancel'].includes(tool.verb) ? 'danger' : 'primary'
                }
                onPress={() => void run(true)}
              >
                確認{tool.label}
              </Button>
            </>
          )}
          <Button variant="secondary" onPress={() => setReview(undefined)}>
            重新填寫
          </Button>
        </>
      )}
      {!busy && (result || message || (review && !review.confirm)) && (
        <Button
          variant="secondary"
          onPress={() => {
            request.current?.abort()
            openNative(
              tool.topic === 'users' && review && Date.now() < review.until ? input.id?.trim() : undefined,
            )
          }}
        >
          {tool.topic === 'users' && review ? '前往使用者詳情' : '前往' + areas[tool.topic].label}
        </Button>
      )}
      <Button variant="ghost" isDisabled={!!busy && locked.current} onPress={exit}>
        {result || (!fields && !busy) || (review && !review.confirm) ? '返回助理' : '取消'}
      </Button>
    </div>
  )
}
