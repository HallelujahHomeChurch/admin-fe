import { Button } from '@hallelujahhomechurch/ui'
import { useSearchParams } from 'react-router-dom'

import { useLocale } from '../../preferences/locale-context'
import { listCopy } from './list-copy'

/** Reset list filters while retaining the sort, page size and any embedding context. */
export function NoFilterMatches({ filters }: { filters: readonly string[] }) {
  const [params, setParams] = useSearchParams()
  const labels = listCopy[useLocale().locale]
  return <>{labels.noMatch} <Button variant="ghost" onPress={() => {
    const next = new URLSearchParams(params)
    for (const key of filters) next.delete(key)
    next.delete('page')
    setParams(next, {replace: true})
  }}>{labels.clear}</Button></>
}
