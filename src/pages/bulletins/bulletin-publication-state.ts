import type {BulletinPublicationOutcome} from '@hallelujahhomechurch/hhc-web-client'

export function bulletinIsPublic(outcome?:BulletinPublicationOutcome){return Boolean(outcome&&Object.values(outcome.availability).some(Boolean))}
