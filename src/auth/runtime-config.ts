// Enabled only after the recording privacy notice and CMS trace rollout.
export const recordingTraceEnabled = import.meta.env.VITE_RECORDING_WATERMARK_TRACE_ENABLED === 'true'

export type RuntimeConfig = {
  accountApiBaseUrl: string
	accountSiteUrl: string
	hhcWebApiBaseUrl: string
  operationsApiBaseUrl: string
  adminClientId: string
  redirectUri: string
  oauthScope: string
  mockApi: boolean
  publicSiteUrl: string
  bookingSiteUrl?: string
  donationSandboxEnabled?: boolean
  staffAssistantEnabled?: boolean
  staffAssistantAIEnabled?: boolean
}

export function accountAuthorizeBaseUrl(accountSiteUrl: string) {
  return `${accountSiteUrl.replace(/\/$/, '')}/api/account/v1`
}

type EnvLike = Record<string, string | boolean | undefined>

export function readRuntimeConfig(
  env: EnvLike = import.meta.env,
  currentUrl: URL = new URL(window.location.href),
): RuntimeConfig {
  const origin = currentUrl.origin
  const accountApiBaseUrl = stringEnv(env.VITE_ACCOUNT_API_BASE_URL, '/api/account/v1')
  const production = currentUrl.hostname === 'admin.alive.org.tw'
  const test = ['admin-test.alive.org.tw', 'localhost', '127.0.0.1', '[::1]'].includes(currentUrl.hostname)
  const bookingDefault = production ? 'https://booking.alive.org.tw' : test ? 'https://booking-test.alive.org.tw' : ''
  const bookingSiteUrl = stringEnv(env.VITE_BOOKING_SITE_URL, bookingDefault).replace(/\/$/, '')
  return {
    accountApiBaseUrl,
		hhcWebApiBaseUrl: stringEnv(env.VITE_HHC_WEB_API_BASE_URL, '/api'),
    operationsApiBaseUrl: stringEnv(env.VITE_OPERATIONS_API_BASE_URL, ''),
		accountSiteUrl: stringEnv(env.VITE_ACCOUNT_SITE_URL, defaultAccountSiteUrl(currentUrl)).replace(/\/$/, ''),
    adminClientId: stringEnv(env.VITE_ADMIN_CLIENT_ID, 'admin-web'),
    redirectUri: stringEnv(env.VITE_ADMIN_REDIRECT_URI, `${origin}/oauth/callback`),
    oauthScope: stringEnv(env.VITE_ADMIN_OAUTH_SCOPE, 'openid profile email'),
    mockApi: env.VITE_ACCOUNT_API_MOCK === 'true' || env.VITE_ACCOUNT_API_MOCK === true,
    publicSiteUrl: stringEnv(env.VITE_PUBLIC_SITE_URL, production ? 'https://www.alive.org.tw' : 'https://www-test.alive.org.tw').replace(/\/$/, ''),
    bookingSiteUrl: bookingSiteUrl || undefined,
    staffAssistantEnabled: env.VITE_STAFF_ASSISTANT_ENABLED === 'true',
    staffAssistantAIEnabled: env.VITE_STAFF_ASSISTANT_AI_ENABLED === 'true',
    donationSandboxEnabled: env.VITE_DONATION_SANDBOX_ENABLED === 'true',
  }
}

function defaultAccountSiteUrl(currentUrl: URL) {
  if (currentUrl.hostname === 'admin.alive.org.tw') return 'https://account.alive.org.tw'
  if (currentUrl.hostname === 'admin-test.alive.org.tw') return 'https://account-test.alive.org.tw'
  return 'http://localhost:5173'
}

function stringEnv(value: string | boolean | undefined, fallback: string) {
  return typeof value === 'string' && value.trim() !== '' ? value : fallback
}
