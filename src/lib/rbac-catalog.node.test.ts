import { describe, expect, it } from 'vitest'

import { allCapabilityCodes, capabilityCodes, canonicalRoleCodes, isCapabilitySelectionValid, permissionMessageKey, roleDescription, roleMessageKey, selectedCapabilityLevel } from './rbac-catalog'

describe('RBAC catalog presentation', () => {
  it('keeps private chat separate from wildcard and assistant access', () => {
    expect(selectedCapabilityLevel('staffAssistant', new Set(['*']))).toBe('none')
    expect(selectedCapabilityLevel('webui', new Set(['*', 'cms:staff-assistant:use']))).toBe('none')
    expect(selectedCapabilityLevel('webui', new Set(['ai:webui:use']))).toBe('use')
    expect(selectedCapabilityLevel('webui', new Set(['ai:webui:admin']))).toBe('manage')
    expect(capabilityCodes('webui', 'manage')).toEqual(['ai:webui:admin'])
    expect(isCapabilitySelectionValid('webui', new Set(['ai:webui:use', 'ai:webui:admin']))).toBe(true)
    expect(permissionMessageKey('ai:webui:use')).toBe('permissionPrivateChat')
    expect(permissionMessageKey('ai:webui:admin')).toBe('permissionPrivateChatAdmin')
  })

  it('keeps service-account credential administration distinct from metadata editing', () => {
    expect(capabilityCodes('servicePrincipals', 'credentials')).toEqual(['iam:service-principals:read', 'iam:service-principals:credentials'])
    expect(capabilityCodes('servicePrincipals', 'edit')).toEqual(['iam:service-principals:read', 'iam:service-principals:write'])
    expect(capabilityCodes('recordings', 'publish')).toEqual(['cms:recordings:read', 'cms:recordings:write', 'cms:recordings:publish'])
    expect(isCapabilitySelectionValid('servicePrincipals', new Set(['iam:service-principals:read', 'iam:service-principals:credentials']))).toBe(true)
  })
  it('contains the canonical granular system roles and no retired website roles', () => {
    expect(canonicalRoleCodes).toContain('page_settings_editor')
    expect(canonicalRoleCodes).toContain('news_editor')
    expect(canonicalRoleCodes).toContain('bulletin_editor')
    expect(canonicalRoleCodes).toContain('audit_reader')
    expect(canonicalRoleCodes).not.toContain('website_editor')
    expect(canonicalRoleCodes).not.toContain('verified_member')
  })

  it('compiles cumulative business levels to exact permissions', () => {
    expect(capabilityCodes('pageSettings', 'publish')).toEqual(['cms:pages:read', 'cms:pages:write', 'cms:pages:publish'])
    expect(capabilityCodes('reservations', 'approve')).toEqual(['operations:reservations:read', 'operations:reservations:approve'])
    expect(capabilityCodes('auditLog', 'view')).toEqual(['audit:read'])
    expect(selectedCapabilityLevel('news', new Set(['cms:news:read', 'cms:news:write']))).toBe('edit')
    expect([...allCapabilityCodes('memberships')]).toEqual(['memberships:read', 'memberships:manage'])
  })

  it('has no presentation mapping for removed permission codes', () => {
    for (const code of ['cms:read', 'cms:write', 'cms:publish', 'bulletin:read', 'bulletin:trace', 'media-sync:manage']) {
      expect(permissionMessageKey(code)).toBeUndefined()
    }
  })

  it('labels granular roles and permissions without reintroducing CMS aliases', () => {
    expect(roleMessageKey('page_settings_editor')).toBe('rolePageSettingsEditor')
    expect(roleMessageKey('bulletin_editor')).toBe('roleBulletinEditor')
    expect(permissionMessageKey('cms:pages:write')).toBe('permissionPageSettingsWrite')
    expect(permissionMessageKey('cms:bulletins:write')).toBe('permissionBulletinsWrite')
  })

  it('gives every canonical role a business description', () => {
    const messages = new Proxy({}, { get: (_target, key) => String(key) })
    for (const code of canonicalRoleCodes) expect(roleDescription(messages as never, code, '')).not.toBe('')
    expect(roleDescription(messages as never, 'meeting_editor', '')).toBe('permissionMeetingsWrite')
  })

  it('rejects incomplete cumulative permission combinations', () => {
    expect(isCapabilitySelectionValid('pageSettings', new Set(['cms:pages:read', 'cms:pages:write']))).toBe(true)
    expect(isCapabilitySelectionValid('pageSettings', new Set(['cms:pages:read', 'cms:pages:publish']))).toBe(false)
  })
})
