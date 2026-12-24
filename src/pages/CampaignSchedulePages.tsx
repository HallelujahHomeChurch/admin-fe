import { useReleaseHold } from '../lib/use-release-hold'
import { NoFilterMatches } from '../components/patterns/NoFilterMatches'
import { AlertDialog, Button, DataTableFrame, DatePicker, Field, Select, SortableColumnHeader, StatusBadge, useToast } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Pencil, Plus, Save, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { AdminListPageLayout } from '../components/patterns'
import { CampaignDeliveryFields } from '../components/CampaignDeliveryFields'
import { CampaignTranslationSection } from '../components/CampaignTranslationSection'
import { hasPermission } from '../lib/access-control'
import { validateCampaignTarget } from '../lib/campaign-contract'
import { cleanCampaignTranslations, fillBlankCampaignZhHans } from '../lib/campaign-click-behavior'
import type { CampaignInput, CampaignSchedule, CampaignScheduleInput } from '../lib/cms-api'
import { instantToWallTime, wallTimeToISOString } from '../lib/schedule-time'
import { nextSort, sortTableRows, type SortDirection } from '../lib/table-sort'
import { useLocale } from '../preferences/locale-context'

type ScheduleDraft = Omit<CampaignScheduleInput, 'runAt'> & {
  runDate: string
  runTime: string
}
const emptyDraft = (): ScheduleDraft => ({
  name: '',
  channel: 'email',
  audienceType: 'newsletter',
  roleId: '',
  userIds: [],
  scheduleType: 'once',
  runDate: '',
  runTime: '09:00',
  cronExpression: '',
  timezone: 'Asia/Taipei',
  translations: { 'zh-Hant': { subject: '', body: '' } },
  enabled: true,
})

export function CampaignSchedulesPage() {
  const { cmsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const toast = useToast()
  const canWrite = hasPermission(profile, 'campaigns:write')
  const canSend = hasPermission(profile, 'campaigns:send')
  const [params] = useSearchParams()
  const query = params.get('q')?.trim().toLocaleLowerCase() ?? ''
  const [items, setItems] = useState<CampaignSchedule[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reload, setReload] = useState(0)
  const [sort, setSort] = useState<{ key: 'name' | 'channel' | 'audience' | 'schedule' | 'status' | 'next' | 'last'; direction: SortDirection } | null>(null)
  useEffect(() => {
    let active = true
    setLoading(true)
    setError(false)
    void cmsApi
      .listCampaignSchedules()
      .then((value) => {
        if (active) setItems(value)
      })
      .catch(() => {
        if (active) setError(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [cmsApi, reload])
  async function remove(item: CampaignSchedule) {
    try {
      await cmsApi.deleteCampaignSchedule(item.id)
      setItems((current) => current.filter((value) => value.id !== item.id))
      toast.add({ message: messages.scheduleDeleted, tone: 'success' })
    } catch {
      toast.add({ message: messages.saveScheduleError, tone: 'danger' })
    }
  }
  const visibleItems = useMemo(() => {
    const filtered = query
        ? items.filter((item) =>
            `${item.name} ${Object.values(item.translations)
              .map((value) => `${value.subject} ${value.body}`)
              .join(' ')}`
              .toLocaleLowerCase()
              .includes(query),
          )
        : items
    return sort ? sortTableRows(filtered, (item) => ({ name: item.name, channel: item.channel, audience: item.audienceType ?? 'newsletter', schedule: item.scheduleType, status: Number(item.enabled), next: item.nextRunAt ? Date.parse(item.nextRunAt) : 0, last: item.lastRunAt ? Date.parse(item.lastRunAt) : 0 })[sort.key], sort.direction, locale) : filtered
  }, [items, locale, query, sort])
  const header = (key: typeof sort extends { key: infer K } | null ? K : never, label: string, firstDirection: SortDirection = 'asc') => <SortableColumnHeader direction={sort?.key === key ? sort.direction : undefined} onSort={() => setSort((current) => nextSort(current, key, firstDirection))}>{label}</SortableColumnHeader>
  return (
    <AdminListPageLayout
      title={messages.schedules}
      countLabel={`${visibleItems.length} ${messages.items}`}
      headerActions={canWrite && canSend ? (
        <Link aria-label={messages.createSchedule} className="hhc-button hhc-button--primary hhc-button--md mobile-icon-action" to="/campaign-schedules/new">
          <Plus size={17} aria-hidden="true" />
          <span className="mobile-action-label">{messages.create}</span>
        </Link>
      ) : null}
      notices={error ? (
        <div className="error-notice" role="alert">
          <span>{messages.loadSchedulesError}</span>
          <Button variant="secondary" onPress={() => setReload((value) => value + 1)}>
            {messages.retry}
          </Button>
        </div>
      ) : null}
    >
      <DataTableFrame
        className="cms-list-frame"
        footer={
          <div className="table-static-footer">
            {visibleItems.length} {messages.items}
          </div>
        }
      >
        <table className="data-table" aria-busy={loading}>
          <thead>
            <tr>
              {header('name', messages.newsletterName)}
              {header('channel', messages.channel)}
              {header('audience', messages.audience)}
              {header('schedule', messages.scheduleType)}
              {header('status', messages.status)}
              {header('next', messages.nextRun, 'desc')}
              {header('last', messages.lastRun, 'desc')}
              <th className="data-table-actions" data-sort-excluded="action">
                <span className="sr-only">{messages.selectItem}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleItems.map((item) => (
              <tr key={item.id}>
                <td data-column-kind="primary">
                  <Link className="table-row-action" to={`/campaign-schedules/${item.id}`}>
                    {item.name}
                  </Link>
                </td>
                <td>{item.channel === 'web_push' ? messages.webPushChannel : messages.emailChannel}</td>
                <td>{audienceLabel(item.audienceType ?? 'newsletter', messages)}</td>
                <td>{item.scheduleType === 'once' ? messages.oneTimeSchedule : messages.recurringSchedule}</td>
                <td>
                  <StatusBadge tone={item.enabled ? 'success' : 'neutral'}>{item.enabled ? messages.enabled : messages.off}</StatusBadge>
                </td>
                <td>{formatOptionalDate(item.nextRunAt, locale, messages.none)}</td>
                <td>{formatOptionalDate(item.lastRunAt, locale, messages.none)}</td>
                <td className="data-table-actions">
                  <div className="table-row-actions">
                    <Link className="table-icon-action" to={`/campaign-schedules/${item.id}`} aria-label={messages.selectItem}>
                      <Pencil size={16} aria-hidden="true" />
                    </Link>
                    {canWrite ? <AlertDialog trigger={<Button aria-label={messages.delete} className="table-icon-action table-icon-action--danger" size="sm" type="button" variant="ghost"><Trash2 size={16} aria-hidden="true" /></Button>} title={messages.deleteScheduleTitle} description={item.name + " — " + messages.deleteScheduleDescription} confirmLabel={messages.delete} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => remove(item)} /> : null}
                  </div>
                </td>
              </tr>
            ))}
            {!loading && !error && visibleItems.length === 0 ? (
              <tr>
                <td className="empty-table-cell" colSpan={8}>
                  {query ? <NoFilterMatches filters={['q']} /> : messages.noContent}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </DataTableFrame>
    </AdminListPageLayout>
  )
}

export function CampaignScheduleEditorPage() {
  const { scheduleId } = useParams<{ scheduleId: string }>()
  const navigate = useNavigate()
  const { cmsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const toast = useToast()
  const isCreating = !scheduleId || scheduleId === 'new'
  const canWrite = hasPermission(profile, 'campaigns:write')
  const canSend = hasPermission(profile, 'campaigns:send')
  const canReadUsers = hasPermission(profile, 'users:read')
  const canReadRoles = canReadUsers || hasPermission(profile, 'rbac:read')
  const [item, setItem] = useState<CampaignSchedule | null>(null)
  const [draft, setDraft] = useState<ScheduleDraft>(emptyDraft)
  const [baseline, setBaseline] = useState<ScheduleDraft>(emptyDraft)
  const [selectedLocale, setSelectedLocale] = useState('zh-Hant')
  const [loading, setLoading] = useState(!isCreating)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loadErrorRef = useRef(messages.loadSchedulesError)
  useEffect(() => { loadErrorRef.current = messages.loadSchedulesError }, [messages.loadSchedulesError])
  const allowNavigation = useRef(false)
  const isDirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(baseline), [baseline, draft])
  const sourceDirty = JSON.stringify(draft.translations['zh-Hant'] ?? {}) !== JSON.stringify(baseline.translations['zh-Hant'] ?? {})
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !allowNavigation.current && isDirty && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (isCreating || !scheduleId) {
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    void cmsApi
      .getCampaignSchedule(scheduleId)
      .then((value) => {
        if (!active) return
        setItem(value)
        const input = draftFromSchedule(value)
        setDraft(input)
        setBaseline(input)
      })
      .catch(() => {
        if (active) setError(loadErrorRef.current)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [cmsApi, isCreating, scheduleId])
  useReleaseHold(isDirty || saving)
  useEffect(() => {
    if (!isDirty) return
    const guard = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [isDirty])
  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!canWrite || ((isCreating || draft.enabled) && !canSend)) return
    const targetError = validateCampaignTarget(draft)
    if (targetError) {
      setError(targetErrorMessage(targetError, messages))
      return
    }
    setSaving(true)
    setError(null)
    try {
      const input = cleanSchedule(draft)
      const value = isCreating
        ? await cmsApi.createCampaignSchedule(input)
        : await cmsApi.updateCampaignSchedule(item!.id, {
            ...input,
            enabled: draft.enabled,
          })
      setItem(value)
      const next = draftFromSchedule(value)
      setDraft(next)
      setBaseline(next)
      toast.add({ message: messages.scheduleSaved + " " + (value.enabled ? messages.enabled : messages.off), tone: 'success' })
      if (isCreating) {
        allowNavigation.current = true
        navigate(`/campaign-schedules/${value.id}`, { replace: true })
      }
    } catch (cause) {
      setError(cause instanceof RangeError ? messages.invalidScheduleTime : messages.saveScheduleError)
    } finally {
      setSaving(false)
    }
  }
  const leave = () => navigate('/campaign-schedules')
  const preset = recurrencePreset(draft.cronExpression)
  return (
    <section className="page-stack">
      <header className="editor-page-header admin-context-header">
        <Button aria-label={messages.back} className="mobile-icon-action" variant="ghost" onPress={leave}>
          <ArrowLeft size={17} aria-hidden="true" />
          <span className="mobile-action-label">{messages.back}</span>
        </Button>
        <div className="editor-title-group">
          <h1>{isCreating ? messages.createSchedule : (item?.name ?? messages.schedules)}</h1>
          {item ? <StatusBadge tone={item.enabled ? 'success' : 'neutral'}>{item.enabled ? messages.enabled : messages.off}</StatusBadge> : null}
        </div>
        {canWrite ? (
          <Button aria-label={isCreating ? messages.createSchedule : messages.saveScheduleAction} className="mobile-icon-action" type="submit" form="schedule-form" isDisabled={!isDirty || saving || ((isCreating || draft.enabled) && !canSend)}><Save size={16} aria-hidden="true" /><span className="mobile-action-label">{isCreating ? messages.createSchedule : messages.saveScheduleAction}</span></Button>
        ) : null}
      </header>
      {error ? (
        <div className="error-notice" role="alert">
          {error}
        </div>
      ) : null}
      {loading ? (
        <p>{messages.loading}</p>
      ) : (
        <form id="schedule-form" className="campaign-editor" onSubmit={(event) => void save(event)}>
          <fieldset className="content-editor-fields campaign-editor-layout" disabled={!canWrite}>
            <div className="campaign-editor-sidebar">
              <section className="content-editor-section campaign-editor-basics campaign-editor-card">
                <h2>{messages.basicSettings}</h2>
                <div className="content-fields">
                  <Field isRequired maxLength={120} label={messages.newsletterName} value={draft.name} onChange={(name) => setDraft({ ...draft, name })} />
                  <CampaignDeliveryFields value={draft} onChange={(target) => setDraft({ ...draft, ...target })} canManageRoles={canReadRoles} canManageUsers={canReadUsers} />
                </div>
              </section>
              <section className="content-editor-section campaign-editor-schedule campaign-editor-card">
                <h2>{messages.scheduleSettings}</h2>
                <div className="content-fields">
                  <Select
                    label={messages.scheduleType}
                    items={[
                      { id: 'once', label: messages.oneTimeSchedule },
                      { id: 'cron', label: messages.recurringSchedule },
                    ]}
                    selectedKey={draft.scheduleType}
                    onSelectionChange={(scheduleType) =>
                      setDraft({
                        ...draft,
                        scheduleType: scheduleType as 'once' | 'cron',
                        cronExpression: scheduleType === 'cron' ? '0 9 * * 2' : '',
                      })
                    }
                  />
                  {draft.scheduleType === 'once' ? (
                    <>
                      <DatePicker
                        isRequired
                        label={messages.scheduleDate}
                        value={draft.runDate}
                        onChange={(runDate) => setDraft({ ...draft, runDate: runDate ?? '' })}
                        labels={{
                          calendar: messages.scheduleDate,
                          previous: messages.previous,
                          next: messages.next,
                        }}
                      />
                      <Select label={messages.runAt} items={timeItems} selectedKey={draft.runTime} onSelectionChange={(runTime) => setDraft({ ...draft, runTime: String(runTime) })} />
                    </>
                  ) : (
                    <Select
                      label={messages.recurrencePattern}
                      items={[
                        { id: 'daily', label: messages.everyDayAtNine },
                        { id: 'weekly', label: messages.everyTuesdayAtNine },
                        {
                          id: 'monthly',
                          label: messages.firstDayMonthlyAtNine,
                        },
                        { id: 'advanced', label: messages.advancedSchedule },
                      ]}
                      selectedKey={preset}
                      onSelectionChange={(value) =>
                        setDraft({
                          ...draft,
                          cronExpression: cronForPreset(String(value), draft.cronExpression),
                        })
                      }
                    />
                  )}
                  {draft.scheduleType === 'cron' && preset === 'advanced' ? <Field isRequired label={messages.cronExpression} description={messages.cronHint} value={draft.cronExpression} onChange={(cronExpression) => setDraft({ ...draft, cronExpression })} /> : null}
                  <Select label={messages.timezone} items={timezoneItems(locale)} selectedKey={draft.timezone} onSelectionChange={(timezone) => setDraft({ ...draft, timezone: String(timezone) })} />
                  <p className="form-hint">{messages.timezoneHint}</p>
                  {!isCreating ? (
                    <label className="content-checkbox">
                      <input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />
                      <span>{messages.scheduleEnabled}</span>
                    </label>
                  ) : null}
                </div>
              </section>
            </div>
            <CampaignTranslationSection
              resourceId={item?.id}
              version={item?.version}
              channel={draft.channel}
              translations={draft.translations}
              hasSavedSource={Boolean(item?.translations['zh-Hant']?.subject.trim() || item?.translations['zh-Hant']?.body.trim())}
              sourceDirty={sourceDirty}
              canWrite={canWrite}
              selectedLocale={selectedLocale}
              onSelectedLocaleChange={setSelectedLocale}
              onChange={(update) =>
                setDraft((current) => ({
                  ...current,
                  translations: update(current.translations),
                }))
              }
              preview={(id, version, targetLocale, replaceExisting) => cmsApi.previewCampaignScheduleTranslation(id, version, targetLocale, replaceExisting)}
            />
          </fieldset>
        </form>
      )}
      <AlertDialog
        isOpen={blocker.state === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker.state === 'blocked') blocker.reset()
        }}
        title={messages.discardChangesTitle}
        description={messages.unsavedChangesDescription}
        confirmLabel={messages.discardChanges}
        cancelLabel={messages.keepEditing}
        confirmVariant="danger"
        onConfirm={() => {
          if (blocker.state === 'blocked') blocker.proceed()
        }}
      />
    </section>
  )
}

function draftFromSchedule(value: CampaignSchedule): ScheduleDraft {
  const wallTime = value.runAt ? instantToWallTime(value.runAt, value.timezone) : { date: '', time: '09:00' }
  return {
    name: value.name,
    channel: value.channel ?? 'email',
    audienceType: value.audienceType ?? 'newsletter',
    roleId: value.roleId ?? '',
    userIds: value.userIds ?? [],
    scheduleType: value.scheduleType,
    runDate: wallTime.date,
    runTime: wallTime.time,
    cronExpression: value.cronExpression,
    timezone: value.timezone,
    translations: value.translations,
    enabled: value.enabled,
  }
}
function cleanSchedule(draft: ScheduleDraft) {
  const translations = cleanTranslations({
    ...draft,
    translations: fillBlankCampaignZhHans(draft.translations),
  })
  return {
    name: draft.name.trim(),
    channel: draft.channel,
    audienceType: draft.audienceType,
    roleId: draft.audienceType === 'role' ? draft.roleId : '',
    userIds: draft.audienceType === 'users' ? draft.userIds : [],
    scheduleType: draft.scheduleType,
    runAt: draft.scheduleType === 'once' ? wallTimeToISOString(draft.runDate, draft.runTime, draft.timezone) : null,
    cronExpression: draft.scheduleType === 'cron' ? draft.cronExpression.trim() : '',
    timezone: draft.timezone.trim(),
    translations,
  }
}
function cleanTranslations(input: Pick<CampaignInput, 'channel' | 'translations'>) {
  return cleanCampaignTranslations(input.channel, input.translations)
}
function targetErrorMessage(error: NonNullable<ReturnType<typeof validateCampaignTarget>>, messages: ReturnType<typeof useLocale>['messages']) {
  return error === 'role' ? messages.roleRequired : error === 'users' ? messages.usersRequired : messages.usersLimit
}
function audienceLabel(audience: 'newsletter' | 'all' | 'role' | 'users', messages: ReturnType<typeof useLocale>['messages']) {
  return {
    newsletter: messages.newsletterSubscribers,
    all: messages.allPushSubscribers,
    role: messages.roleAudience,
    users: messages.selectedUsers,
  }[audience]
}
function formatOptionalDate(value: string | null | undefined, locale: string, fallback: string) {
  return value
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(value))
    : fallback
}
function recurrencePreset(value: string) {
  return value === '0 9 * * *' ? 'daily' : value === '0 9 * * 2' || value === '' ? 'weekly' : value === '0 9 1 * *' ? 'monthly' : 'advanced'
}
function cronForPreset(preset: string, current: string) {
  return (
    {
      daily: '0 9 * * *',
      weekly: '0 9 * * 2',
      monthly: '0 9 1 * *',
      advanced: recurrencePreset(current) === 'advanced' ? current : '0 9 * * 2',
    }[preset] ?? current
  )
}
const timeItems = Array.from({ length: 48 }, (_, index) => {
  const hour = String(Math.floor(index / 2)).padStart(2, '0')
  const minute = index % 2 ? '30' : '00'
  const value = `${hour}:${minute}`
  return { id: value, label: value }
})
function timezoneItems(locale: string) {
  const labels = locale === 'en' ? ['Taipei, Taiwan', 'Tokyo, Japan', 'Seoul, South Korea', 'Singapore', 'London, United Kingdom', 'New York, United States', 'Los Angeles, United States', 'Sydney, Australia', 'UTC'] : locale === 'zh-Hans' ? ['台北（台湾）', '东京（日本）', '首尔（韩国）', '新加坡', '伦敦（英国）', '纽约（美国）', '洛杉矶（美国）', '悉尼（澳大利亚）', '协调世界时'] : ['台北（台灣）', '東京（日本）', '首爾（韓國）', '新加坡', '倫敦（英國）', '紐約（美國）', '洛杉磯（美國）', '雪梨（澳洲）', '世界協調時間']
  return ['Asia/Taipei', 'Asia/Tokyo', 'Asia/Seoul', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney', 'UTC'].map((id, index) => ({ id, label: `${labels[index]} · ${id}` }))
}
