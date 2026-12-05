import { describe, expect, it } from 'vitest'

import { accountAuthorizeBaseUrl, readRuntimeConfig } from './runtime-config'

describe('readRuntimeConfig', () => {
  it('keeps donation Sandbox disabled unless explicitly enabled', () => {
    expect(readRuntimeConfig({}, new URL('https://admin.alive.org.tw')).donationSandboxEnabled).toBe(false)
    expect(readRuntimeConfig({VITE_DONATION_SANDBOX_ENABLED: 'true'}, new URL('https://admin.alive.org.tw')).donationSandboxEnabled).toBe(true)
  })
  it('uses account origin for authorization by default on production admin host', () => {
    const config = readRuntimeConfig(
      {},
      new URL('https://admin.alive.org.tw/users'),
    )

    expect(config.accountApiBaseUrl).toBe('/api/account/v1')
		expect(config.hhcWebApiBaseUrl).toBe('/api')
    expect(config.accountSiteUrl).toBe('https://account.alive.org.tw')
    expect(accountAuthorizeBaseUrl(config.accountSiteUrl)).toBe('https://account.alive.org.tw/api/account/v1')
    expect(config.redirectUri).toBe('https://admin.alive.org.tw/oauth/callback')
    expect(config.adminClientId).toBe('admin-web')
    expect(config.oauthScope).toBe('openid profile email')
    expect(config.oauthScope).not.toMatch(/:/)
  })

  it.each([
    ['admin.alive.org.tw', 'https://www.alive.org.tw', 'https://account.alive.org.tw', 'https://booking.alive.org.tw'],
    ['admin-test.alive.org.tw', 'https://www-test.alive.org.tw', 'https://account-test.alive.org.tw', 'https://booking-test.alive.org.tw'],
  ])('keeps cross-site navigation in the environment for %s', (hostname, publicSiteUrl, accountSiteUrl, bookingSiteUrl) => {
    expect(readRuntimeConfig({}, new URL(`https://${hostname}/memberships`))).toMatchObject({
      publicSiteUrl, accountSiteUrl, bookingSiteUrl,
    })
  })

  it('uses explicitly configured destinations for a custom preview', () => {
    const config = readRuntimeConfig({
      VITE_PUBLIC_SITE_URL: 'https://website.example.test/',
      VITE_ACCOUNT_SITE_URL: 'https://account.example.test/',
      VITE_BOOKING_SITE_URL: 'https://booking.example.test/',
    }, new URL('https://admin.example.test/'))

    expect(config).toMatchObject({
      publicSiteUrl: 'https://website.example.test',
      accountSiteUrl: 'https://account.example.test',
      bookingSiteUrl: 'https://booking.example.test',
    })
  })

  it('can run fully mocked for local UI testing', () => {
    const config = readRuntimeConfig(
      {
        VITE_ACCOUNT_API_MOCK: 'true',
        VITE_ACCOUNT_API_BASE_URL: 'http://localhost:8080/api/account/v1',
			VITE_HHC_WEB_API_BASE_URL: 'http://127.0.0.1:8082/api',
      },
      new URL('http://localhost:5175/'),
    )

    expect(config.mockApi).toBe(true)
    expect(config.accountApiBaseUrl).toBe('http://localhost:8080/api/account/v1')
		expect(config.accountSiteUrl).toBe('http://localhost:5173')
		expect(config.hhcWebApiBaseUrl).toBe('http://127.0.0.1:8082/api')
    expect(config.redirectUri).toBe('http://localhost:5175/oauth/callback')
  })
})
