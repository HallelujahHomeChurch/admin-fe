// One pending operation per actor, shared by the LINE page and assistant drawer.
export const fileWrites = new Set<string>()
export const receiptEvent = 'hhc-line-file-receipt-change'
export const groupReceiptEvent = 'hhc-line-group-receipt-change'
