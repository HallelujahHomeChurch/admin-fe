import { describe, expect, it } from 'vitest'

import { adminReturnPath } from './admin-return-path'

describe('adminReturnPath', () => {
  it('accepts only known Admin list and detail destinations', () => {
    expect(adminReturnPath('/users/018f47d2-e5d1-7f3f-8f18-6c8e32621f71', '/memberships')).toBe('/users/018f47d2-e5d1-7f3f-8f18-6c8e32621f71')
    expect(adminReturnPath('/memberships?page=2', '/users')).toBe('/memberships?page=2')
    expect(adminReturnPath('https://evil.example', '/users')).toBe('/users')
    expect(adminReturnPath('//evil.example', '/users')).toBe('/users')
    expect(adminReturnPath('/content/news', '/users')).toBe('/users')
  })
})
