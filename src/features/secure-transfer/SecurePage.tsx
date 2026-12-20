import { passwordStaffTransfers } from '@hallelujahhomechurch/operations-client/secure-transfer'
import { useMemo } from 'react'
import { useAuth } from '../../auth/auth-context'
import { useReceiverId } from './poll'
import { transferPost } from './post'
import { Receiver } from './Receiver'

export default function SecurePage() {
  const account = useReceiverId()
  const { getAccessToken } = useAuth()
  const api = useMemo(() => account ? passwordStaffTransfers(transferPost(getAccessToken)) : null, [account,getAccessToken])
  return api ? <Receiver key={account} api={api}/> : null
}
