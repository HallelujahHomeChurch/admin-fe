import { Button } from '@hallelujahhomechurch/ui'
import { readRuntimeConfig } from '../auth/runtime-config'
import { Link } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { firstAuthorizedAdminRoute } from '../lib/access-control'
import { useLocale } from '../preferences/locale-context'

const copy = {
  'zh-Hant': { title: '找不到頁面', description: '網址可能有誤，或是頁面已移動。', workspace: '開啟可用的工作區', publicSite: '返回教會網站' },
  'zh-Hans': { title: '找不到页面', description: '网址可能有误，或是页面已移动。', workspace: '打开可用的工作区', publicSite: '返回教会网站' },
  en: { title: 'Page not found', description: 'The address may be incorrect or the page may have moved.', workspace: 'Open an available workspace', publicSite: 'Return to the church website' },
  ja: { title: 'ページが見つかりません', description: 'アドレスが間違っているか、ページが移動した可能性があります。', workspace: '利用できる作業画面を開く', publicSite: '教会のウェブサイトに戻る' },
  ko: { title: '페이지를 찾을 수 없습니다', description: '주소가 잘못되었거나 페이지가 이동했을 수 있습니다.', workspace: '사용 가능한 작업 공간 열기', publicSite: '교회 웹사이트로 돌아가기' },
}

export function NotFoundPage({ donationSandboxEnabled }: { donationSandboxEnabled: boolean }) {
  const { locale } = useLocale()
  const labels = copy[locale]
  return (
    <section className="page-stack">
      <header className="page-header"><h1>{labels.title}</h1></header>
      <p>{labels.description}</p>
      <WorkspaceReturn donationSandboxEnabled={donationSandboxEnabled} />
    </section>
  )
}

export function WorkspaceReturn({ donationSandboxEnabled = readRuntimeConfig().donationSandboxEnabled, exclude }: { donationSandboxEnabled?: boolean; exclude?: string }) {
  const { operationsAccess, profile, redirectToPublicSite } = useAuth()
  const { locale, messages } = useLocale()
  const labels = copy[locale]
  const route = firstAuthorizedAdminRoute(profile, operationsAccess ?? { status: 'unavailable' }, donationSandboxEnabled, exclude)
  return route ? <Link className="text-link" to={route} replace>{route === '/' ? messages.backToOverview : labels.workspace}</Link>
    : <Button variant="secondary" onPress={redirectToPublicSite}>{labels.publicSite}</Button>
}
