import { AlertDialog, Button, Field, Select, StatusBadge, Tabs } from '@hallelujahhomechurch/ui'
import { LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'

import type { CampaignChannel } from '../lib/campaign-contract'
import { effectiveClickBehavior } from '../lib/campaign-click-behavior'
import { convertCampaignZhHans } from '../lib/campaign-click-behavior'
import { CmsApiError, type CampaignTranslation, type CampaignTranslationTargetLocale, type TranslationPreview } from '../lib/cms-api'
import { mapWithConcurrency } from '../lib/translation-previews'
import { useLocale } from '../preferences/locale-context'
import { contentLocales, localeMetadata, type ContentLocale } from '../preferences/preferences'

type PreviewState = { status: 'loading' | 'generated' } | { status: 'error'; message: string; replaceExisting: boolean; retryable: boolean }
type Translations = Record<string, CampaignTranslation>
const aiTargets = ['en', 'ja', 'ko'] as const satisfies readonly CampaignTranslationTargetLocale[]

export function CampaignTranslationSection({
  resourceId, version, channel, translations, hasSavedSource, sourceDirty, canWrite, selectedLocale, onSelectedLocaleChange, onChange, preview,
}: {
  resourceId?: string
  version?: number
  channel: CampaignChannel
  translations: Translations
  hasSavedSource: boolean
  sourceDirty: boolean
  canWrite: boolean
  selectedLocale: string
  onSelectedLocaleChange: (locale: string) => void
  onChange: (update: (translations: Translations) => Translations) => void
  preview: (id: string, version: number, locale: CampaignTranslationTargetLocale, replaceExisting: boolean) => Promise<TranslationPreview>
}) {
  const { messages } = useLocale()
  const [states, setStates] = useState<Partial<Record<CampaignTranslationTargetLocale, PreviewState>>>({})
  const [cooldownSeconds, setCooldownSeconds] = useState(0)
  const [stale, setStale] = useState(false)
  const replacementLocales = (['zh-Hans', ...aiTargets] as const).filter((locale) => hasText(translations[locale]))
  const inFlight = Object.values(states).some((state) => state?.status === 'loading')
  const saved = Boolean(resourceId && version && hasSavedSource && !sourceDirty)
  const disabled = !saved || stale || inFlight || cooldownSeconds > 0

  useEffect(() => { setStates({}); setStale(false) }, [resourceId, version])
  useEffect(() => {
    if (cooldownSeconds <= 0) return
    const timer = window.setTimeout(() => setCooldownSeconds((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldownSeconds])

  async function generate(locale: CampaignTranslationTargetLocale, replaceExisting: boolean) {
    if (!canWrite || !resourceId || !version || !saved || stale) return
    setStates((current) => ({ ...current, [locale]: { status: 'loading' } }))
    try {
      const result = await preview(resourceId, version, locale, replaceExisting)
      if (result.sourceVersion !== version) throw new CmsApiError(412, 'version_mismatch', '')
      onChange((current) => { const value = current[locale] ?? { subject: '', body: '' }; return { ...current, [locale]: { ...value, subject: result.translation.subject ?? value.subject, body: result.translation.body ?? value.body } } })
      setStates((values) => ({ ...values, [locale]: { status: 'generated' } }))
      const resultCooldown = result.retryAfterSeconds
      if (resultCooldown) setCooldownSeconds((seconds) => Math.max(seconds, resultCooldown))
    } catch (error) {
      if (error instanceof CmsApiError && error.status === 412) setStale(true)
      const retryAfter = error instanceof CmsApiError && 'retryAfterSeconds' in error && typeof error.retryAfterSeconds === 'number' ? Math.ceil(error.retryAfterSeconds) : 0
      if (retryAfter > 0) setCooldownSeconds(retryAfter)
      setStates((values) => ({ ...values, [locale]: { status: 'error', message: translationError(error, messages), replaceExisting, retryable: !(error instanceof CmsApiError && error.code === 'translation_content_filtered') } }))
    }
  }

  async function generateAll(replaceExisting: boolean) {
    onChange((current) => convertCampaignZhHans(current, replaceExisting))
    await mapWithConcurrency(aiTargets, 2, (locale) => generate(locale, replaceExisting))
  }

  const action = canWrite ? replacementLocales.length ? (
    <AlertDialog
      trigger={<Button type="button" variant="secondary" isDisabled={disabled}>{inFlight ? <LoaderCircle className="translation-spinner" size={16} aria-hidden="true" /> : null}{actionLabel(messages, inFlight, cooldownSeconds)}</Button>}
      title={messages.replaceAITranslationsTitle}
      description={formatMessage(messages.replaceAITranslationsDescription, { languages: replacementLocales.map(localeLabel).join(', ') })}
      confirmLabel={messages.replaceAITranslations}
      cancelLabel={messages.cancel}
      onConfirm={() => generateAll(true)}
    />
  ) : <Button type="button" variant="secondary" isDisabled={disabled} onPress={() => void generateAll(false)}>{inFlight ? <LoaderCircle className="translation-spinner" size={16} aria-hidden="true" /> : null}{actionLabel(messages, inFlight, cooldownSeconds)}</Button> : null

  return <section className="content-editor-section campaign-editor-content campaign-editor-card">
    <div className="content-editor-section-header"><h2>{messages.contentSection}</h2>{action}</div>
    {!saved ? <p className="form-hint">{messages.saveBeforeAITranslation}</p> : null}
    {stale ? <div className="error-notice" role="alert">{messages.translationSourceChanged}</div> : null}
    <Tabs label={messages.contentLocale} selectedKey={selectedLocale} onSelectionChange={onSelectedLocaleChange} items={contentLocales.map((locale) => ({
      id: locale,
      label: localeLabel(locale),
      content: <CampaignTranslationFields key={locale} channel={channel} locale={locale} value={translations[locale]} state={locale === 'en' || locale === 'ja' || locale === 'ko' ? states[locale] : undefined} onRetry={locale === 'en' || locale === 'ja' || locale === 'ko' ? (replaceExisting) => generate(locale, replaceExisting) : undefined} onChange={(value) => onChange((current) => ({ ...current, [locale]: value }))} />,
    }))} />
  </section>
}

function CampaignTranslationFields({ channel, locale, value = { subject: '', body: '' }, state, onRetry, onChange }: {
  channel: CampaignChannel
  locale: ContentLocale
  value?: CampaignTranslation
  state?: PreviewState
  onRetry?: (replaceExisting: boolean) => Promise<void>
  onChange: (value: CampaignTranslation) => void
}) {
  const { messages } = useLocale()
  const clickBehavior = effectiveClickBehavior(value)
  return <div className="translation-fields">
    <Field maxLength={200} label={channel === 'web_push' ? messages.notificationTitle : messages.subject} value={value.subject} onChange={(subject) => onChange({ ...value, subject })} />
    <label className="content-field"><span>{messages.body}</span><textarea aria-label={messages.body} maxLength={20000} value={value.body} onChange={(event) => onChange({ ...value, body: event.target.value })} /></label>
    {channel === 'web_push' ? <Select label={messages.notificationClickBehavior} items={[{ id: 'home', label: messages.notificationOpenHome }, { id: 'url', label: messages.notificationOpenUrl }, { id: 'dismiss', label: messages.notificationDismissOnly }]} selectedKey={clickBehavior} onSelectionChange={(next) => onChange({ ...value, clickBehavior: next as typeof clickBehavior })} /> : null}
    {channel === 'web_push' && clickBehavior === 'url' ? <Field isRequired label={messages.actionUrl} description={messages.actionUrlHint} value={value.actionUrl ?? ''} onChange={(actionUrl) => onChange({ ...value, actionUrl })} /> : null}
    {state?.status === 'generated' ? <StatusBadge tone="warning">{messages.generatedPreviewNotSaved}</StatusBadge> : null}
    {state?.status === 'error' && onRetry ? <div className="error-notice" role="alert"><span>{state.message}</span>{state.retryable ? <Button type="button" variant="secondary" aria-label={formatMessage(messages.retryTranslationPreviewFor, { language: localeLabel(locale) })} onPress={() => void onRetry(state.replaceExisting)}>{messages.retry}</Button> : null}</div> : null}
  </div>
}

function hasText(value?: CampaignTranslation) { return Boolean(value?.subject.trim() || value?.body.trim()) }
function localeLabel(locale: ContentLocale) { return localeMetadata.find((item) => item.code === locale)!.nativeLabel }
function actionLabel(messages: ReturnType<typeof useLocale>['messages'], loading: boolean, seconds: number) { return loading ? messages.generatingTranslations : seconds > 0 ? formatMessage(messages.translationRetryAfter, { seconds: String(seconds) }) : messages.generateMissingTranslations }
function formatMessage(template: string, values: Record<string, string>) { return Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, value), template) }
function translationError(error: unknown, messages: ReturnType<typeof useLocale>['messages']) {
  if (!(error instanceof CmsApiError)) return messages.translationPreviewError
  if (error.code === 'translation_content_filtered') return messages.translationContentFiltered
  if (error.status === 412) return messages.translationSourceChanged
  if (error.status === 429) return messages.translationRateLimited
  if (error.status === 503 && error.code === 'translation_disabled') return messages.translationUnavailable
  if (error.status === 504) return messages.translationTimeout
  if (error.status === 502 || error.status === 503) return messages.translationProviderError
  return messages.translationPreviewError
}
