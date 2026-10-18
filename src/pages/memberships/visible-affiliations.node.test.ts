import { expect, test } from 'vitest'

import type { ChurchUnit, OrgMembership } from '../../lib/operations-api'
import { visibleAffiliations } from './visible-affiliations'

const unit = (id: string, parentId?: string) => ({ id, parentId }) as ChurchUnit
const affiliation = (id: string, removedAt?: string) => ({ id, orgUnitId: id, removedAt }) as OrgMembership
const units = [unit('church'), unit('family', 'church'), unit('group', 'family'), unit('fellowship', 'church')]

test('shows only active leaf affiliations in each branch', () => {
  expect(visibleAffiliations([affiliation('family'), affiliation('group'), affiliation('fellowship')], units).map((item) => item.orgUnitId)).toEqual(['group', 'fellowship'])
  expect(visibleAffiliations([affiliation('family')], units).map((item) => item.orgUnitId)).toEqual(['family'])
  expect(visibleAffiliations([affiliation('family'), affiliation('group', '2026-09-21T00:00:00Z')], units).map((item) => item.orgUnitId)).toEqual(['family'])
})
