/// <reference types="node" />

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const styles = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')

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
