import {registrationId} from './registration-receipts'
export function overseasUrl(id: string, host: string) {
  if (!registrationId(id)) throw Error()
  return (
    'https://' +
    (host === 'admin.alive.org.tw' ? 'www' : 'www-test') +
    '.alive.org.tw/zh-Hant/registrations/overseas#' +
    id
  )
}
