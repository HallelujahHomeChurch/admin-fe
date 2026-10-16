/// <reference types="node" />

import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const styles = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
const pageSources = readdirSync(resolve(process.cwd(), 'src/pages'), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx'))
  .map((entry) => readFileSync(resolve(entry.parentPath, entry.name), 'utf8'))

describe('admin layout styles', () => {
  it('lets the shared modal own the only dialog surface', () => {
    expect(styles).not.toMatch(/\.modal-container\s*\{[^}]*padding/s)
    expect(styles).not.toMatch(/\.modal-dialog\s*\{[^}]*(?:background|border|box-shadow|padding)/s)
  })

  it('stacks localized editorial fields at full width', () => {
    expect(styles).toMatch(/\.translation-fields\s*\{[^}]*grid-template-columns:\s*1fr/s)
  })

  it('defaults the before-paint theme to light', () => {
    expect(html).toContain("const theme = match?.[1] ?? 'light'")
    expect(html).not.toContain('prefers-color-scheme')
  })

  it('uses compact icon actions in mobile page toolbars', () => {
    expect(styles).toMatch(/@media \(max-width: 760px\)[\s\S]*\.mobile-icon-action[\s\S]*inline-size:\s*44px/)
    expect(styles).toMatch(/@media \(max-width: 760px\)[\s\S]*\.mobile-action-label[\s\S]*display:\s*none/)
  })

  it('keeps editor actions labeled and table deletes icon-only', () => {
    for (const source of pageSources) {
      expect(source).not.toMatch(/<IconButton[\s\S]{0,240}icon=\{<(?:Save|Send)\b/)
      const icons = [...source.matchAll(/<(?:Save|Send|Trash2)\b/g)]
      const labeledButtons = [...source.matchAll(/<(?:Save|Send|Trash2)\b[^>]*\/>[\s\S]{0,160}?(?:mobile-action-label|\{(?:[^{}]*\?)?(?:messages|labels|c)\.[^}]+\})[\s\S]{0,80}?<\/Button>/g)]
      const rowDeleteButtons = [...source.matchAll(/className="table-icon-action table-icon-action--danger"[\s\S]{0,180}?<Trash2\b/g)]
      const studioDeleteButtons = [...source.matchAll(/<Button className="studio-icon-button"[^>]*aria-label=\{t\.remove\}[^>]*><Trash2\b/g)]
      const iconDeleteButtons = [...source.matchAll(/<IconButton[^>]*aria-label=\{messages\.delete\}[^>]*icon=\{<Trash2\b/g)]
      if (source.includes('organization-settings-heading')) {
        expect(source).toContain('aria-label={editing ? labels.save : labels.edit}')
        expect(labeledButtons).toHaveLength(icons.length - 1)
      } else expect(labeledButtons.length + rowDeleteButtons.length + iconDeleteButtons.length + studioDeleteButtons.length).toBe(icons.length)
    }
  })

  it('uses equal media sync configuration columns on desktop', () => {
    const style = document.createElement('style')
    style.textContent = styles
    const grid = document.createElement('div')
    grid.className = 'media-sync-config-grid'
    document.head.append(style)
    document.body.append(grid)

    expect(getComputedStyle(grid).gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))')

    grid.remove()
    style.remove()
  })
})
