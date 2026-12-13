import { Link } from 'react-router-dom'
import { useLocale } from '../preferences/locale-context'
import { fileCopy } from './line-file-copy'

export function LineWorkspaceNav({ active }: { active: 'all' | 'inbox' | 'groups' | 'pending' }) {
  const { locale } = useLocale()
  const t = locale.startsWith('zh') ? fileCopy.zh : fileCopy.en
  return (
    <nav className="line-workspace-nav" aria-label={t.title}>
      {([
        ['all', ''],
        ['inbox', '?inbox=1'],
        ['groups', '?view=groups'],
        ['pending', '?view=pending'],
      ] as const).map(([key, query]) => (
        <Link key={key} to={'/line-harness' + query} aria-current={active === key ? 'page' : undefined}>
          {t[key]}
        </Link>
      ))}
    </nav>
  )
}

export function LineSetupGuide() {
  const { locale } = useLocale()
  const t = locale.startsWith('zh') ? fileCopy.zh : fileCopy.en
  return (
    <details className="line-setup-guide">
      <summary>{t.add}</summary>
      <ol>{t.steps.map(step => <li key={step}>{step}</li>)}</ol>
    </details>
  )
}
