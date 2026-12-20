import type { WindowProps } from './RegistrationWindows'

// Remove the optional shape when the minimum Operations SDK includes guestPolicy.
// The installed SDK supplies both the real contract and the only transport.
type Windows = WindowProps['api']
type LegacyGuest = {
  typeId: string
  labels: Record<string, string>
  sortOrder: number
  enabled: boolean
  rule: 'adultOnly' | 'ageBased'
  maxPerEntry: number
  remindMembership: boolean
}
type Scope = { eventId: string; eventVersion: string }
type Changes = { expectedPolicyRevision: string; types: LegacyGuest[] }
type OptionalPolicy = {
  guestPolicy(input: Scope & { authorityId:string } & (
    { action:'query' } | ({ action:'preview' } & Changes) | ({ action:'apply'; previewId:string } & Changes)
  ), signal?: AbortSignal): Promise<Scope & { revision:string; types:LegacyGuest[]; liveCount:number; previewId?:string }>
}

export type GuestPolicyApi = Windows extends { guestPolicy: unknown } ? Windows : Windows & OptionalPolicy
export type GuestPolicyResult = Awaited<ReturnType<GuestPolicyApi['guestPolicy']>>
export type RegistrationGuestType = GuestPolicyResult['types'][number]

export function hasGuestPolicy(api: Windows): api is GuestPolicyApi {
  return 'guestPolicy' in api && typeof api.guestPolicy === 'function'
}
