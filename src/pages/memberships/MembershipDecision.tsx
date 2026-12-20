import { AlertDialog, Button } from '@hallelujahhomechurch/ui'
import { Check, X } from 'lucide-react'
import { listCopy } from '../../components/patterns/list-copy'
import type { MembershipQueueItem } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { identifiable, useMembershipReview } from './use-membership-review'
import { copy, reviewLabels } from './membership-copy'

export function DecisionNotice({ memberId }: { memberId?: string }) {
  const { outcome, unresolved, recheck } = useMembershipReview()
  const { locale } = useLocale()
  const labels = reviewLabels[locale]
  const issues = unresolved.filter(item => !memberId || item.memberId === memberId)
  const saved = outcome?.state === 'saved' && (!memberId || outcome.memberId === memberId)
  return <>
    {saved && <p className="notice" role="status">{labels.saved}</p>}
    {issues.length > 0 && <div className="error-notice" role="alert">
      <span>{issues.some(item => item.state === 'unknown') ? listCopy[locale].decisionError : labels.denied}</span>
      <Button size="sm" variant="outline" isDisabled={outcome?.state === 'busy'} onPress={recheck}>{listCopy[locale].retry}</Button>
    </div>}
  </>
}

export function DecisionButtons({ row, approveOnly = false }: { row: MembershipQueueItem; approveOnly?: boolean }) {
  const { decide, blocked } = useMembershipReview()
  const { locale } = useLocale()
  const labels = copy[locale]
  if (!identifiable(row)) return null
  return <>{row.allowedActions.filter(action => !approveOnly || action === 'approve').map(action => {
    const variant = action === 'approve' ? 'primary' : 'danger'
    const Icon = action === 'approve' ? Check : X
    return <AlertDialog key={row.id + ':' + row.version + action}
      trigger={<Button size="sm" variant={variant} isDisabled={blocked(row)}><Icon size={15} aria-hidden="true" />{labels[action]}</Button>}
      title={labels[action]} description={(row.displayName || row.email) + ' · ' + row.churchName}
      confirmLabel={labels[action]} cancelLabel={listCopy[locale].back} confirmVariant={variant}
      onConfirm={() => decide(row, action)} />
  })}</>
}
