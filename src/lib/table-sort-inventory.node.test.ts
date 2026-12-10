import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function tsxFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? tsxFiles(join(directory, entry.name)) : entry.name.endsWith('.tsx') ? [join(directory, entry.name)] : [])
}

describe('table sorting inventory', () => {
  it('requires every plain table header to document why it is not sortable', () => {
    const allowedExclusions = new Set(['action', 'channel', 'detail', 'organization-order', 'configuration-matrix', 'execution-matrix'])
    const misses = tsxFiles(join(process.cwd(), 'src/pages')).flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/<th(?=\s|>)[^>]*>/gu)]
      .filter(([tag]) => {
        const exclusion = tag.match(/data-sort-excluded="([^"]+)"/)?.[1]
        // Email correction cursor pages retain the producer's verifiedAt/ID queue order.
        const correctionQueue = file === join(process.cwd(), 'src/pages/DataRequestsPage.tsx') && exclusion === 'email-correction-queue-order'
        // Recording analytics pages retain the CMS date and recording ID cursor order.
        const recordingAnalytics = file === join(process.cwd(), 'src/pages/recordings/RecordingAnalyticsPage.tsx') && exclusion === 'recording-analytics-cursor-order'
        // LINE files retain the server’s received-at and source-ID order across cursor pages.
        const lineFileQueue = file === join(process.cwd(), 'src/pages/LineFileWorkspace.tsx') && exclusion === 'line-file-cursor-order'
        return !correctionQueue && !recordingAnalytics && !lineFileQueue && (!exclusion || !allowedExclusions.has(exclusion))
      })
      .map((match) => `${file.replace(`${process.cwd()}/`, '')}:${readFileSync(file, 'utf8').slice(0, match.index).split('\n').length}`))
    expect(misses).toEqual([])
  })
})
