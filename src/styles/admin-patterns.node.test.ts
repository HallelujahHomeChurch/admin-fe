import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

interface CssRule {
  selectors: string[]
  body: string
  media?: string
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//gu, '')
}

function extractCssRules(css: string, media?: string): CssRule[] {
  const rules: CssRule[] = []
  let index = 0

  while (index < css.length) {
    const openBrace = css.indexOf('{', index)
    if (openBrace === -1) break

    const header = css.slice(index, openBrace).trim()
    let depth = 1
    let cursor = openBrace + 1

    while (cursor < css.length && depth > 0) {
      if (css[cursor] === '{') depth += 1
      else if (css[cursor] === '}') depth -= 1
      cursor += 1
    }

    const body = css.slice(openBrace + 1, cursor - 1).trim()
    index = cursor

    if (header.startsWith('@media')) {
      rules.push(...extractCssRules(body, header))
    } else if (!header.startsWith('@')) {
      const selectors = header
        .split(',')
        .map((selector) => selector.replace(/\s+/gu, ' ').trim())
        .filter(Boolean)
      rules.push({ selectors, body, media })
    }
  }

  return rules
}

describe('admin-patterns CSS cascade safety against @layer hhc.components', () => {
  const css = stripCssComments(readFileSync(join(process.cwd(), 'src/styles/admin-patterns.css'), 'utf8'))
  const rules = extractCssRules(css)

  it('lets mobile popover menus inherit shared touch sizes without changing listboxes', () => {
    const mobile = rules.find(rule => rule.media === '@media (max-width: 767px)' &&
      rule.selectors.includes('.hhc-menu__popover .hhc-menu__item'))
    expect(mobile?.selectors).toHaveLength(1)
    for (const property of ['min-height', 'padding', 'font-size', 'font-weight']) {
      expect(mobile?.body).toContain(property + ': revert-layer;')
    }
  })

  it('sizes list bodies from their content when the mobile page has auto height', () => {
    const mobile = rules.filter(rule => rule.media === '@media (max-width: 960px)')
    expect(mobile.find(rule => rule.selectors.includes('.admin-list-page__body'))?.body)
      .toMatch(/flex-basis:\s*auto;/u)
  })

  it('keeps wrapped list header actions within the mobile workspace', () => {
    expect(rules.find(rule => rule.media === '@media (max-width: 960px)' &&
      rule.selectors.includes('.admin-list-page .admin-page-header__actions'))?.body)
      .toMatch(/max-inline-size:\s*100%;/u)
  })

  it('does not override .hhc-switch__track colors in unlayered rules', () => {
    // Unlayered .hhc-switch__track color overrides beat @layer hhc.components [data-selected] rules.
    const clobberingRules = rules.filter(
      (rule) =>
        rule.selectors.some((selector) => selector.includes('.hhc-switch__track') && !selector.includes('data-selected')) &&
        /\b(background|background-color|border|border-color)\s*:/u.test(rule.body),
    )

    expect(clobberingRules).toEqual([])
  })

  it('scopes collapsed .hhc-expandable-search width overrides so expanded state inherits @layer hhc.components', () => {
    const clobberingWidthRules = rules.filter(
      (rule) =>
        /\bwidth\s*:/u.test(rule.body) &&
        rule.selectors.some(
          (selector) =>
            /(?:^|\s)\.hhc-expandable-search(?:--header-overlay)?(?:[:[][^\s>+~]*)?$/u.test(selector) &&
            !selector.includes('data-expanded'),
        ),
    )

    expect(clobberingWidthRules).toEqual([])
  })

  it('keeps a single clear action beside the header search trigger', () => {
    const body = (selector: string) => rules.find(rule => rule.selectors[0] === selector)?.body ?? ''
    expect(body('.hhc-expandable-search')).toContain('--admin-search-action-size: 36px;')
    expect(body('.hhc-expandable-search--header-overlay')).toContain('--admin-search-action-size: 44px;')
    expect(body('.hhc-expandable-search__field input::-webkit-search-cancel-button')).toContain('display: none;')
    expect(body('.hhc-expandable-search__clear')).toContain('top: 0;')
    expect(body('.hhc-expandable-search__clear')).toContain('right: var(--admin-search-action-size);')
    expect(body('.hhc-expandable-search__field input')).toContain('calc(2 * var(--admin-search-action-size))')
  })

  it('scopes .hhc-expandable-search__trigger[data-hovered] overrides to collapsed state', () => {
    const clobberingHoverRules = rules.filter(
      (rule) =>
        /\b(background|background-color|color)\s*:/u.test(rule.body) &&
        rule.selectors.some(
          (selector) =>
            selector.includes('.hhc-expandable-search__trigger[data-hovered]') &&
            !selector.includes(':not([data-expanded="true"])') &&
            !selector.includes(":not([data-expanded='true'])"),
        ),
    )

    expect(clobberingHoverRules).toEqual([])
  })

  it('disables transitions for .hhc-searchable-select__option under prefers-reduced-motion', () => {
    const reducedMotionRules = rules.filter(
      (rule) =>
        rule.media?.includes('prefers-reduced-motion: reduce') &&
        /\btransition\s*:\s*none\b/u.test(rule.body),
    )
    const coveredSelectors = reducedMotionRules.flatMap((rule) => rule.selectors)

    expect(coveredSelectors).toContain('.hhc-searchable-select__option')
  })
})
