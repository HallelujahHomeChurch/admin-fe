import { hasPermission } from '../../../../lib/access-control'
import type { BulletinIssue, ContentItem, ContentWriteInput } from '../../../../lib/cms-api'
import { contentLocales, isBulletinEdition } from '../../../../preferences/preferences'
import type { Context, Tool } from './types'

type Section = 'news' | 'pages' | 'bulletins'
type PDF = BulletinIssue['versions'][number]
const languages = { 'zh-Hant': '繁中', 'zh-Hans': '簡中', en: '英文', ja: '日文', ko: '韓文' }
const notification = '哈利路亞家教會已發布最新內容，請至官網閱讀全文。'
const audience = '電子報寄給訂閱者，Web Push 發給所有符合資格的使用者。已送出的通知無法收回。'

function access(section: Section, action?: 'write' | 'publish', send = false) {
  return ({ profile }: Context) =>
    hasPermission(profile, 'cms:' + section + ':read') &&
    (!action || hasPermission(profile, 'cms:' + section + ':' + action)) &&
    (!send || hasPermission(profile, 'campaigns:send'))
}

function requireState(condition: unknown): asserts condition {
  if (!condition) throw new Error('請回原頁確認內容、版本與處理狀態。')
}

function validVersion(version: number) {
  return Number.isSafeInteger(version) && version > 0
}

const draft: Tool = {
  id: 'news.create',
  topic: 'news',
  verb: 'create',
  label: '新增一般消息草稿',
  impact: '儲存繁中和自動轉換的簡中草稿。請到最新消息校對並補上封面，草稿不會直接發布。',
  allowed: access('news', 'write'),
  fields: async () => [
    { key: 'title', label: '繁中標題', max: 200 },
    { key: 'date', label: '顯示日期（YYYY-MM-DD）', max: 10 },
    { key: 'body', label: '繁中內文', kind: 'textarea', max: 100000 },
  ],
  async prepare({ cmsApi }, { date, title, body }) {
    const parsed = new Date(date)
    requireState(
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(parsed.getTime()) &&
        parsed.toISOString().startsWith(date),
    )
    requireState(title.trim() && body.trim())
    const { tw2s } = await import('../../../../lib/zh-hans')
    const input: ContentWriteInput = {
      kind: 'general',
      displayDate: date,
      detailLayout: 'top',
      featured: false,
      homeEligible: true,
      translations: [
        { locale: 'zh-Hant', title: title.trim(), body },
        { locale: 'zh-Hans', title: tw2s(title.trim()), body: tw2s(body) },
      ],
    }
    return {
      summary: [
        '顯示日期 ' + date,
        ...input.translations.map((t) => languages[t.locale] + '｜' + t.title + '\n' + t.body),
      ],
      fingerprint: JSON.stringify(input),
      async execute() {
        const saved = await cmsApi.createContent('news', input, crypto.randomUUID())
        requireState(saved.id && saved.status === 'draft')
        return '已建立一般消息草稿。請到最新消息補上封面並校對。'
      },
    }
  },
}

function eligible(
  item: ContentItem,
  section: 'pages' | 'news',
  verb: 'publish' | 'withdraw' | 'translate' | 'update',
) {
  if (item.module !== section || !item.id || !validVersion(item.version)) return false
  if (section === 'news' && item.kind !== 'general') return false
  if (
    section === 'pages' &&
    !(
      (item.pageKey === 'home' && item.pageTemplate === 'home.v2') ||
      (item.pageKey === 'about' && item.pageTemplate === 'about.v1')
    )
  )
    return false
  if (verb === 'translate') return !['publishing', 'unpublishing', 'pending_removal'].includes(item.status)
  if (verb === 'update') return item.status === 'draft'
  if (verb === 'withdraw') return item.isPublished && item.status === 'published'
  return item.status === 'draft' || item.status === 'unpublished'
}

function caption(item: ContentItem) {
  const title =
    item.module === 'pages'
      ? item.pageKey === 'home'
        ? '首頁'
        : '關於教會'
      : (item.translations.find((t) => t.locale === 'zh-Hant')?.title ?? '')
  return [title, item.displayDate, '版本 ' + item.version, item.id].filter(Boolean).join(' · ')
}

function choices(
  section: 'pages' | 'news',
  verb: 'publish' | 'withdraw' | 'translate' | 'update',
): Tool['fields'] {
  return async ({ cmsApi }, signal) => {
    const { data } = await cmsApi.listContent(section, {
      pageSize: 100,
      kind: section === 'news' ? 'general' : undefined,
      sort: 'updatedAt',
      direction: 'desc',
      signal,
    })
    return [
      {
        key: 'id',
        kind: 'select',
        label: section === 'news' ? '一般消息（最近 100 則）' : '網站頁面',
        options: data
          .filter((item) => eligible(item, section, verb))
          .map((item) => ({ value: item.id, label: caption(item) })),
      },
    ]
  }
}

const translate: Tool = {
  id: 'news.translate',
  topic: 'news',
  verb: 'translate',
  label: '預覽一般消息簡中翻譯',
  impact: '在本機轉換已儲存的繁中內容，不會覆蓋現有譯文。',
  allowed: access('news', 'write'),
  fields: choices('news', 'translate'),
  async prepare({ cmsApi }, { id }, signal) {
    const item = await cmsApi.getContent('news', id, signal)
    const source = item.translations.find((t) => t.locale === 'zh-Hant')
    requireState(item.id === id && eligible(item, 'news', 'translate') && source?.title && source.body)
    const { tw2s } = await import('../../../../lib/zh-hans')
    const summary = [caption(item), tw2s(source.title), tw2s(source.body)]
    if (source.imageAlt) summary.push('圖片說明 · ' + tw2s(source.imageAlt))
    return { summary, fingerprint: JSON.stringify(summary) }
  },
}

const foreign: Tool = {
  id: 'news.foreign',
  topic: 'news',
  verb: 'translate',
  label: '使用付費翻譯服務預覽外語消息',
  impact: '確認後會將已儲存的繁中消息交給網站翻譯服務，可能產生費用。限尚未建立的語言，不會儲存或發布。',
  allowed: access('news', 'write'),
  async fields(ctx, signal) {
    return [
      ...(await choices('news', 'translate')(ctx, signal)),
      {
        key: 'target',
        label: '目標語言',
        kind: 'select',
        options: (['en', 'ja', 'ko'] as const).map((value) => ({ value, label: languages[value] })),
      },
    ]
  },
  async prepare({ cmsApi }, { id, target }, signal) {
    requireState(target === 'en' || target === 'ja' || target === 'ko')
    const item = await cmsApi.getContent('news', id, signal)
    const source = item.translations.find((t) => t.locale === 'zh-Hant')
    requireState(
      item.id === id &&
        eligible(item, 'news', 'translate') &&
        source?.title &&
        source.body &&
        !item.translations.some((t) => t.locale === target),
    )
    const summary = [
      caption(item),
      source.body,
      '圖片說明 · ' + (source.imageAlt || '無'),
      '翻譯為' + languages[target] + '。確認使用網站翻譯服務，可能產生費用。',
    ]
    return {
      summary,
      fingerprint: JSON.stringify([id, item.version, item.status, target, summary]),
      async execute() {
        const preview = await cmsApi.previewContentTranslation('news', id, item.version, target, false)
        requireState(
          preview.sourceVersion === item.version &&
            preview.sourceLocale === 'zh-Hant' &&
            preview.targetLocale === target &&
            preview.translation.title &&
            preview.translation.body,
        )
        return [
          '譯文預覽（尚未儲存）',
          preview.translation.title,
          preview.translation.body,
          preview.translation.imageAlt,
        ]
          .filter(Boolean)
          .join('\n')
      },
    }
  },
}

const edit: Tool = {
  id: 'news.update',
  topic: 'news',
  verb: 'update',
  label: '修改一般消息的繁中草稿',
  impact: '僅修改繁中標題或內文。其他語言維持原文，請回最新消息檢查翻譯和摘要。此操作不會發布。',
  allowed: access('news', 'write'),
  async fields(ctx, signal) {
    return [
      ...(await choices('news', 'update')(ctx, signal)),
      {
        key: 'title',
        label: '新標題',
        optional: true,
        max: 200,
        hint: '標題或內文至少填寫一項。留空會保留原文。',
      },
      { key: 'body', label: '新內文', kind: 'textarea', optional: true, max: 100000 },
    ]
  },
  async prepare({ cmsApi }, { id, title, body }, signal) {
    const item = await cmsApi.getContent('news', id, signal)
    const source = item.translations.find((t) => t.locale === 'zh-Hant')
    requireState(
      item.id === id &&
        eligible(item, 'news', 'update') &&
        source &&
        item.translations.every((t) => !t.bodyJson && !t.translatedFromSourceHash) &&
        ((title && title !== source.title) || (body && body !== source.body)),
    )
    const input: ContentWriteInput = {
      kind: 'general',
      displayDate: item.displayDate,
      authorName: item.authorName,
      detailLayout: item.detailLayout,
      coverAssetId: item.coverAssetId,
      homeCoverAssetId: item.homeCoverAssetId,
      featured: item.featured,
      homeEligible: item.homeEligible,
      translations: item.translations.map((t) => ({
        locale: t.locale,
        title: t === source && title ? title : t.title,
        body: t === source && body ? body : t.body,
        imageAlt: t.imageAlt,
        dateLabel: t.dateLabel,
      })),
    }
    const summary = [caption(item)]
    if (title) summary.push('新標題 · ' + title)
    if (body) summary.push('原內文 · ' + source.body, '新內文 · ' + body)
    return {
      summary,
      fingerprint: JSON.stringify([id, item.version, item.isPublished, input]),
      async execute() {
        const saved = await cmsApi.updateContent('news', id, item.version, input)
        requireState(saved.id === id && saved.status === 'draft' && saved.version > item.version)
        return '已儲存繁中草稿。請到最新消息核對其他語言。'
      },
    }
  },
}

function complete(item: ContentItem) {
  return (
    item.translations.length === contentLocales.length &&
    contentLocales.every((locale) => item.translations.some((t) => t.locale === locale))
  )
}

// The native publisher includes all videos or history entries in the page revision.
async function checkGroup(ctx: Context, item: ContentItem, signal: AbortSignal, publishing: boolean) {
  const home = item.pageKey === 'home'
  const module = home ? 'videos' : 'history'
  if (publishing) {
    requireState(complete(item))
    if (home) {
      requireState(item.bannerAssetId)
      const banner = await ctx.cmsApi.getHomeBannerStatus(item.id, item.bannerAssetId, signal)
      requireState(
        banner.id === item.bannerAssetId &&
          banner.uploadStatus === 'completed' &&
          banner.scanStatus === 'clean' &&
          banner.processingStatus === 'not_required',
      )
    }
  }
  const children = new Map<string, string>()
  const changes: string[] = []
  let total: number | undefined
  for (let page = 1; ; page++) {
    const result = await ctx.cmsApi.listContent(module, { page, pageSize: 100, signal })
    total ??= result.meta.total
    requireState(Number.isSafeInteger(total) && total >= 0 && total === result.meta.total)
    for (const child of result.data) {
      requireState(child.module === module && child.id && !children.has(child.id) && validVersion(child.version))
      if (publishing && !['unpublished', 'pending_removal'].includes(child.status)) requireState(complete(child))
      children.set(
        child.id,
        JSON.stringify([child.version, child.status, child.isPublished, child.publishedVersion]),
      )
      const action = !publishing
        ? child.isPublished
          ? '下架'
          : ''
        : child.status === 'pending_removal'
          ? '移除'
          : child.status === 'draft'
            ? child.isPublished
              ? '更新'
              : '新增'
            : ''
      if (action) changes.push(action + ' · ' + caption(child))
    }
    if (children.size === total) break
    requireState(children.size < total && result.data.length)
  }
  return { children: [...children.entries()].sort(), changes: changes.sort() }
}

function publication(section: 'news' | 'pages', verb: 'publish' | 'withdraw'): Tool {
  const news = section === 'news'
  const publishing = verb === 'publish'
  const label = (publishing ? '發布' : '下架') + (news ? '一般消息' : '網站頁面')
  return {
    id: section + '.' + verb,
    topic: section,
    verb,
    label: label + (news && publishing ? '並通知' : ''),
    impact: news
      ? publishing
        ? audience
        : '從官網移除這則消息，已送出的通知無法收回。'
      : '影響官網所有語言版本，以及該頁所屬的影片或沿革。請先在網站設定核對內容。',
    allowed: access(section, 'publish', news && publishing),
    fields: choices(section, verb),
    async prepare(ctx, { id }, signal) {
      const { cmsApi } = ctx
      const item = await cmsApi.getContent(section, id, signal)
      requireState(item.id === id && eligible(item, section, verb))
      const summary = [
        label + ' · ' + caption(item),
        item.isPublished
          ? '目前已公開' + (item.publishedVersion ? '，線上版本 ' + item.publishedVersion : '')
          : '目前未公開',
      ]
      const subject = item.translations.find((t) => t.locale === 'zh-Hant')?.title ?? ''
      const group = news ? undefined : await checkGroup(ctx, item, signal, publishing)
      if (group) summary.push('關聯項目共 ' + group.children.length + ' 筆', ...group.changes)
      if (news && publishing) {
        requireState(subject?.trim() && item.coverAssetId && item.displayDate)
        for (const tr of item.translations) {
          requireState('summaryStatus' in tr && tr.summaryStatus === 'ready' && tr.title && tr.body)
          summary.push(languages[tr.locale] + '｜' + tr.title + '\n' + tr.body + '\n摘要 · ' + tr.summary)
        }
        for (const assetId of new Set([item.coverAssetId, item.homeCoverAssetId])) {
          if (!assetId) continue
          const asset = await cmsApi.getNewsCoverStatus(id, assetId, signal)
          requireState(
            asset.id === assetId &&
              asset.uploadStatus === 'completed' &&
              asset.scanStatus === 'clean' &&
              ['ready', 'not_required'].includes(asset.processingStatus),
          )
        }
        summary.push(audience, '通知主旨 · ' + subject, '通知內文 · ' + notification)
      }
      return {
        summary,
        fingerprint: JSON.stringify([
          section,
          verb,
          id,
          item.version,
          item.status,
          item.publishedVersion,
          item.slug,
          item.coverAssetId,
          item.homeCoverAssetId,
          item.bannerAssetId,
          group?.children,
          summary,
        ]),
        async execute() {
          const result = !publishing
            ? await cmsApi.unpublishContent(section, id, item.version)
            : news
              ? await cmsApi.publishContent('news', id, item.version, {
                  requestId: crypto.randomUUID(),
                  channels: ['email', 'web_push'],
                  subject,
                  body: notification,
                })
              : await cmsApi.publishContent('pages', id, item.version)
          requireState(
            result.id === id &&
              (publishing ? ['publishing', 'published'] : ['unpublishing', 'unpublished']).includes(result.status),
          )
          return '已送出' + label + '要求。請回原頁查看處理進度。'
        },
      }
    },
  }
}

function pdfCaption(issue: BulletinIssue, pdf: PDF) {
  return [
    issue.issueDate,
    issue.issueNumber && '第 ' + issue.issueNumber + ' 期',
    pdf.series === 'general' ? '一般版' : '兒童版',
    languages[pdf.locale],
    pdf.title,
    pdf.id,
  ]
    .filter(Boolean)
    .join(' · ')
}

function editablePDF(issue: BulletinIssue, pdf: PDF) {
  // The general Traditional edition from issue 1739 uses the native publication/recovery flow.
  return (
    (pdf.series !== 'general' || pdf.locale !== 'zh-Hant' || (issue.issueNumber && issue.issueNumber < 1739)) &&
    !['publishing', 'unpublishing'].includes(issue.status) &&
    ['draft', 'unpublished'].includes(pdf.status)
  )
}

function bulletin(verb: 'retry' | 'inspect' | 'update'): Tool {
  const update = verb === 'update'
  const retry = verb === 'retry'
  return {
    id: 'bulletins.' + verb,
    topic: 'bulletins',
    verb,
    label: update ? '修改週報 PDF 草稿標題' : retry ? '重試週報 PDF 掃描' : '檢查週報 PDF 處理進度',
    impact: update
      ? '只改此版本的標題，保留副標題。不會發布。第 1739 期起的一般繁中版請回週報修改。'
      : retry
        ? '僅重新送出允許重試的檔案掃描。已設定的自動發布流程可能接續執行。'
        : '查詢掃描、檔案處理及 PDF 發布狀態。',
    allowed: access('bulletins', retry || update ? 'write' : undefined),
    async fields({ cmsApi }, signal) {
      const { data } = await cmsApi.listBulletins({ pageSize: 100, sort: 'date', direction: 'desc', signal })
      return [
        {
          key: 'pdf',
          kind: 'select',
          label: '週報版本（最近 100 期）',
          options: data.flatMap((issue) =>
            issue.versions
              .filter((pdf) => isBulletinEdition(pdf) && pdf.pdfAssetId && (!update || editablePDF(issue, pdf)))
              .map((pdf) => ({ value: issue.id + ':' + pdf.id, label: pdfCaption(issue, pdf) })),
          ),
        },
        ...(update ? [{ key: 'title', label: '新標題', max: 200 }] : []),
      ]
    },
    async prepare({ cmsApi }, values, signal) {
      const [id, versionId] = values.pdf.split(':')
      const issue = await cmsApi.getBulletin(id, signal)
      const pdf = issue.versions.find((t) => t.id === versionId)
      requireState(
        issue.id === id &&
          validVersion(issue.version) &&
          pdf?.issueId === id &&
          validVersion(pdf.version) &&
          isBulletinEdition(pdf) &&
          pdf.pdfAssetId,
      )
      if (update) {
        const edition = { series: pdf.series, locale: pdf.locale }
        requireState(isBulletinEdition(edition))
        const title = values.title.trim()
        requireState(editablePDF(issue, pdf) && title && title !== pdf.title)
        const summary = [
          pdfCaption(issue, pdf),
          '週報版本 ' + issue.version,
          '新標題 · ' + title,
          '副標題 · ' + (pdf.subtitle || '無'),
        ]
        return {
          summary,
          fingerprint: JSON.stringify([
            id,
            issue.version,
            pdf.id,
            pdf.version,
            pdf.pdfAssetId,
            pdf.status,
            summary,
          ]),
          async execute() {
            const saved = await cmsApi.updateBulletinVersion(id, edition, issue.version, title, pdf.subtitle)
            requireState(
              saved.id === id &&
                saved.version > issue.version &&
                saved.versions.some((t) => t.id === pdf.id && t.title === title),
            )
            return '已儲存週報 PDF 草稿標題。'
          },
        }
      }
      const asset = await cmsApi.getBulletinAssetStatus(id, pdf.pdfAssetId, signal)
      requireState(asset.id === pdf.pdfAssetId && (!retry || asset.retryable === true))
      const scan = { pending: '等待掃描', failed: '掃描失敗', infected: '發現威脅', clean: '掃描通過' }
      const processing = { pending: '等待處理', failed: '處理失敗', ready: '處理完成', not_required: '無需轉檔' }
      const summary = [
        pdfCaption(issue, pdf),
        scan[asset.scanStatus] + ' · ' + processing[asset.processingStatus],
        'PDF · ' +
          {
            draft: '草稿',
            publishing: '發布中',
            published: '已發布',
            unpublishing: '下架中',
            unpublish_failed: '下架失敗',
            unpublished: '已下架',
          }[pdf.status],
      ]
      return {
        summary,
        fingerprint: JSON.stringify([
          id,
          issue.version,
          issue.status,
          pdf.id,
          pdf.version,
          pdf.status,
          asset.id,
          asset.uploadStatus,
          asset.scanStatus,
          asset.processingStatus,
          asset.retryable,
          summary,
        ]),
        execute: retry
          ? async () => {
              const status = await cmsApi.retryBulletinAssetScan(id, pdf.pdfAssetId)
              requireState(status.id === pdf.pdfAssetId)
              return '已送出重新掃描要求。請回週報查看最新進度。'
            }
          : undefined,
      }
    },
  }
}

export const contentTools: Tool[] = [
  draft,
  edit,
  translate,
  foreign,
  publication('news', 'publish'),
  publication('news', 'withdraw'),
  publication('pages', 'publish'),
  publication('pages', 'withdraw'),
  bulletin('inspect'),
  bulletin('retry'),
  bulletin('update'),
]
