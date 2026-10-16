// Local synthetic shell data; no session client, storage, token, or HTTP transport.
const auth = {
  status: 'authenticated', isBootstrapping: false, authorizationStatus: 'available',
  profile: { is_active: true, is_email_verified: true, id: 'fixture-admin', email: 'admin@example.test', nickname: '陳恩典 Grace Chen', first_name: 'Grace', last_name: 'Chen', permissions: ['*'], avatar_url: '/assets/brand/account-placeholder.svg' },
  operationsAccess: { status: 'available', snapshot: { churchMembership: null, responsibilities: [] } },
  navigation: { sources: { account: { ids: ['/', '/users', '/access', '/audit', '/data-requests'] } } },
  api: { dataRequests: { capability: async () => ({ dataRequests: { emailCorrection: { enabled: true } } }) } },
  logout: async () => undefined,
}
export function useAuth() { return auth }
