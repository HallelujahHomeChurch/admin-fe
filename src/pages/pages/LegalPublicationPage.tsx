import { AlertDialog, Button, Field } from '@hallelujahhomechurch/ui'
import type {
  LegalDraft,
  LegalDocuments,
} from '@hallelujahhomechurch/hhc-web-client'
import { useEffect, useState } from 'react'
import { useBlocker, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { CmsApiError } from '../../lib/cms-api'
import {
  contentLocales,
  type ContentLocale,
} from '../../preferences/preferences'
import { useLocale } from '../../preferences/locale-context'
import { LocaleTabs } from '../../components/LocaleTabs'
import { LegalFields } from './LegalFields'

const labels = {
  'zh-Hant': {
    title: '法律文件發布',
    capture: '讀取已公開文件',
    terms: '使用條款版本',
    privacy: '隱私權版本',
    commonTerms: '對應公開使用條款版本',
    commonPrivacy: '對應公開隱私權版本',
    confirm:
      '發布後會保留不可修改的文件版本，並於啟用檢查後要求適用帳號重新確認。',
    private: '私人補充文件',
  },
  'zh-Hans': {
    title: '法律文件发布',
    capture: '读取已公开文件',
    terms: '使用条款版本',
    privacy: '隐私权版本',
    commonTerms: '对应公开使用条款版本',
    commonPrivacy: '对应公开隐私权版本',
    confirm:
      '发布后会保留不可修改的文件版本，并在启用检查后要求适用账号重新确认。',
    private: '私人补充文件',
  },
  en: {
    title: 'Legal publication',
    capture: 'Read published documents',
    terms: 'Terms version',
    privacy: 'Privacy version',
    commonTerms: 'Referenced common terms version',
    commonPrivacy: 'Referenced common privacy version',
    confirm:
      'Publication preserves immutable documents. Applicable accounts must confirm new versions once enforcement is enabled.',
    private: 'Private supplements',
  },
  ja: {
    title: '法的文書の公開',
    capture: '公開文書を読み込む',
    terms: '規約バージョン',
    privacy: 'プライバシーバージョン',
    commonTerms: '参照する公開規約バージョン',
    commonPrivacy: '参照する公開プライバシーバージョン',
    confirm:
      '公開すると変更できない文書版が保存されます。確認機能が有効になると、対象アカウントに再確認を求めます。',
    private: '非公開の補足文書',
  },
  ko: {
    title: '법적 문서 게시',
    capture: '게시된 문서 불러오기',
    terms: '약관 버전',
    privacy: '개인정보 버전',
    commonTerms: '참조하는 공개 약관 버전',
    commonPrivacy: '참조하는 공개 개인정보 버전',
    confirm:
      '게시하면 변경할 수 없는 문서가 보존됩니다. 확인 기능 활성화 후 해당 계정은 새 버전을 확인해야 합니다.',
    private: '비공개 추가 문서',
  },
}
function blankDocuments(): LegalDocuments {
  const document = {
    schemaVersion: 1 as const,
    template: 'legal.v1' as const,
    data: {
      heroTitle: '',
      updatedAtLabel: '',
      updatedAt: '',
      intro: '',
      sections: [{ title: '', body: [''] }],
    },
  }
  return {
    terms: structuredClone(document),
    privacy: structuredClone(document),
  }
}
export function LegalPublicationPage() {
  const { scope: parameter } = useParams()
  const scope =
    parameter === 'common' || parameter === 'verified-member' ? parameter : null
  const { cmsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const copy = labels[locale]
  const [language, setLanguage] = useState<ContentLocale>('zh-Hant')
  const [draft, setDraft] = useState<LegalDraft | null>(null)
  const [baseline, setBaseline] = useState('')
  const [version, setVersion] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const dirty = Boolean(draft && JSON.stringify(draft) !== baseline)
  const blocker = useBlocker(() => dirty)
  const canWrite = hasPermission(profile, 'cms:pages:write')
  const canPublish = hasPermission(profile, 'cms:pages:publish')
  useEffect(() => {
    let active = true
    setDraft(null)
    setError(false)
    if (!scope || !cmsApi.legal) {
      setError(true)
      return
    }
    cmsApi.legal
      .getLegalDraft(scope)
      .then((value) => {
        if (active) {
          setDraft(value)
          setVersion(value.version ?? 0)
          setBaseline(JSON.stringify(value))
        }
      })
      .catch((error) => {
        if (!active) return
        if (error instanceof CmsApiError && error.status === 404) {
          const value: LegalDraft = {
            scope,
            termsVersion: '',
            privacyNoticeVersion: '',
            translations: {
              'zh-Hant': blankDocuments(),
              'zh-Hans': blankDocuments(),
              en: blankDocuments(),
              ja: blankDocuments(),
              ko: blankDocuments(),
            },
          }
          setDraft(value)
          setVersion(0)
          setBaseline(JSON.stringify(value))
        } else setError(true)
      })
    return () => {
      active = false
    }
  }, [scope, cmsApi, revision])
  async function capture() {
    if (!draft || !cmsApi.legal || scope !== 'common') return
    setPending(true)
    setError(false)
    try {
      const translations = { ...draft.translations }
      await Promise.all(
        contentLocales.map(async (language) => {
          const [terms, privacy] = await Promise.all([
            cmsApi.legal!.getPublicPage('terms-of-use', language),
            cmsApi.legal!.getPublicPage('privacy-policy', language),
          ])
          if (
            terms.content.template !== 'legal.v1' ||
            privacy.content.template !== 'legal.v1' ||
            terms.resolvedLocale !== language ||
            privacy.resolvedLocale !== language
          )
            throw new Error('Invalid legal publication')
          translations[language] = {
            terms: terms.content,
            privacy: privacy.content,
          }
        }),
      )
      setDraft({ ...draft, translations })
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }
  async function save() {
    if (!draft || !scope || !cmsApi.legal || !canWrite || pending) return
    setPending(true)
    setError(false)
    try {
      const value = await cmsApi.legal.saveLegalDraft(scope, version, draft)
      setDraft(value)
      setVersion(value.version ?? 0)
      setBaseline(JSON.stringify(value))
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }
  async function publish() {
    if (
      !scope ||
      !cmsApi.legal ||
      !canPublish ||
      dirty ||
      version < 1 ||
      pending
    )
      return
    setPending(true)
    setError(false)
    try {
      await cmsApi.legal.publishLegalDraft(scope, version)
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }
  const update = (
    key:
      | 'termsVersion'
      | 'privacyNoticeVersion'
      | 'commonTermsVersion'
      | 'commonPrivacyNoticeVersion',
    value: string,
  ) => setDraft((current) => (current ? { ...current, [key]: value } : null))
  return (
    <section className="page-stack">
      <h1>
        {copy.title}
        {scope === 'verified-member' ? ` — ${copy.private}` : ''}
      </h1>
      {error ? (
        <div role="alert">
          {messages.loadContentError.replace('{module}', copy.title)}{' '}
          <Button onPress={() => setRevision((value) => value + 1)}>
            {messages.retry}
          </Button>
        </div>
      ) : null}
      {draft ? (
        <>
          <fieldset disabled={!canWrite || pending}>
            <Field
              label={copy.terms}
              value={draft.termsVersion}
              onChange={(value) => update('termsVersion', value)}
            />
            <Field
              label={copy.privacy}
              value={draft.privacyNoticeVersion}
              onChange={(value) => update('privacyNoticeVersion', value)}
            />
            {scope === 'verified-member' ? (
              <>
                <Field
                  label={copy.commonTerms}
                  value={draft.commonTermsVersion ?? ''}
                  onChange={(value) => update('commonTermsVersion', value)}
                />
                <Field
                  label={copy.commonPrivacy}
                  value={draft.commonPrivacyNoticeVersion ?? ''}
                  onChange={(value) =>
                    update('commonPrivacyNoticeVersion', value)
                  }
                />
              </>
            ) : (
              <Button onPress={capture}>{copy.capture}</Button>
            )}
          </fieldset>
          <LocaleTabs
            label={messages.contentLocale}
            items={contentLocales.map((id) => ({ id, label: id }))}
            selectedKey={language}
            onSelectionChange={(key) => {
              if (contentLocales.includes(key as ContentLocale))
                setLanguage(key as ContentLocale)
            }}
          />
          <fieldset disabled={!canWrite || pending || scope === 'common'}>
            {(['terms', 'privacy'] as const).map((key) => (
              <section key={key}>
                <h2>
                  {key === 'terms'
                    ? messages.fixedPageTerms
                    : messages.fixedPagePrivacy}
                </h2>
                <LegalFields
                  idPrefix={key}
                  value={draft.translations[language][key]}
                  onChange={(value) =>
                    setDraft({
                      ...draft,
                      translations: {
                        ...draft.translations,
                        [language]: {
                          ...draft.translations[language],
                          [key]: value,
                        },
                      },
                    })
                  }
                />
              </section>
            ))}
          </fieldset>
          <Button isDisabled={!canWrite || pending || !dirty} onPress={save}>
            {messages.save}
          </Button>
          <AlertDialog
            trigger={
              <Button
                isDisabled={!canPublish || pending || dirty || version < 1}
              >
                {messages.publish}
              </Button>
            }
            title={copy.title}
            description={`${copy.confirm} ${draft.termsVersion} / ${draft.privacyNoticeVersion}`}
            confirmLabel={messages.publish}
            cancelLabel={messages.cancel}
            onConfirm={publish}
          />
        </>
      ) : null}
      {blocker.state === 'blocked' ? (
        <AlertDialog
          isOpen
          title={messages.discardChangesTitle}
          description={messages.unsavedChangesDescription}
          confirmLabel={messages.discardChanges}
          cancelLabel={messages.cancel}
          onConfirm={() => blocker.proceed()}
          onOpenChange={(open) => {
            if (!open) blocker.reset()
          }}
        />
      ) : null}
    </section>
  )
}
