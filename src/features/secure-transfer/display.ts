import { passwordStaffTransfers, type TransferPost, type TransferRow } from '@hallelujahhomechurch/operations-client/secure-transfer'

export type InboxQuery = {page:number; code:string; unopened:boolean}

export function staffMessages(post:TransferPost) {
  const api = passwordStaffTransfers(post)
  return {
    ...api,
    async page(query:InboxQuery,signal:AbortSignal) {
      let hasMore = false
      const reader = passwordStaffTransfers(async (path,body,requestSignal) => {
        if (!body || typeof body !== "object") throw Error()
        const result = await post(path,{...body,...query},requestSignal)
        hasMore = !!result && typeof result === 'object' && 'hasMore' in result && result.hasMore === true
        return result
      })
      return {rows:await reader.inbox(signal),hasMore}
    },
    async read(row:TransferRow, password:string, signal:AbortSignal) {
      // Scope the receipt to this request. The SDK only returns decrypted text.
      let receipt: string | undefined
      const reader = passwordStaffTransfers(async (path, body, requestSignal) => {
        const value = await post(path, body, requestSignal)
        if (path.endsWith('/claim') && value && typeof value === 'object' &&
          'receipt' in value && typeof value.receipt === 'string') receipt = value.receipt
        return value
      })
      const text = await reader.claim(row,password,signal)
      return {text, report:receipt ? () => post('/api/admin/operations/secure-transfer/opened',{version:2,receipt},signal) : undefined}
    }
  }
}
