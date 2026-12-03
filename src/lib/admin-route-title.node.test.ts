import { describe, expect, it } from 'vitest'

import { mobileEditorTitleKey } from './admin-route-title'

describe('mobileEditorTitleKey', () => {
  it.each([
    ['/campaigns/new', 'createNewsletter'],
    ['/campaigns/campaign-1', 'newsletters'],
    ['/campaign-schedules/new', 'createSchedule'],
    ['/campaign-schedules/schedule-1', 'schedules'],
    ['/content/news/new', 'latestNews'],
    ['/content/news/news-1', 'latestNews'],
    ['/content/bulletins/issue-1', 'weeklyBulletins'],
    ['/content/bulletins/investigations', 'bulletinInvestigations'],
    ['/content/pages/page-home', 'siteSettings'],
    ['/content/pages/page-about/history/history-1', 'siteSettings'],
    ['/content/pages/page-home/videos/new', 'siteSettings'],
    ['/users/user-1', 'users'],
    ['/service-principals/principal-1', 'servicePrincipals'],
    ['/access/roles/role-1', 'rolesPermissions'],
    ['/line-harness', 'lineHarness'],
    ['/operations/resources/new', 'resources'],
    ['/operations/resources/reservations', 'reservations'],
    ['/operations/resources/reservations/request-1', 'reservations'],
    ['/operations/resources/venue-1/edit', 'resources'],
    ['/operations/resources/venue-1', 'resources'],
    ['/operations/meetings/new', 'meetings'],
    ['/operations/meetings/meeting-1', 'meetings'],
  ] as const)('maps %s to %s', (pathname, expected) => {
    expect(mobileEditorTitleKey(pathname)).toBe(expected)
  })

  it('keeps list pages on the product brand', () => {
    expect(mobileEditorTitleKey('/campaigns')).toBeNull()
    expect(mobileEditorTitleKey('/content/news')).toBeNull()
    expect(mobileEditorTitleKey('/content/history/history-1')).toBeNull()
    expect(mobileEditorTitleKey('/content/videos/video-1')).toBeNull()
    expect(mobileEditorTitleKey('/content/locations/location-1')).toBeNull()
    expect(mobileEditorTitleKey('/site-settings')).toBeNull()
  })
})
