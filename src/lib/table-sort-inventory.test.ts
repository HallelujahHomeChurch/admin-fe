import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function tsxFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? tsxFiles(join(directory, entry.name)) : entry.name.endsWith('.tsx') ? [join(directory, entry.name)] : [])
}

describe('table sorting inventory', () => {
  it('requires every plain table header to document why it is not sortable', () => {
    const misses = tsxFiles(join(process.cwd(), 'src/pages')).flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/<th(?=\s|>)[^>]*>/gu)]
      .filter(([tag]) => !tag.includes('data-sort-excluded'))
      .map((match) => `${file.replace(`${process.cwd()}/`, '')}:${readFileSync(file, 'utf8').slice(0, match.index).split('\n').length}`))
    expect(misses).toEqual([])
  })
})
