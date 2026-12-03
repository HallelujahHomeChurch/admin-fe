# Admin Console UI Patterns & Reuse Guide

This guide pairs with [DESIGN.md](../DESIGN.md) to ensure every new workspace in `admin-fe` inherits the **Warm Editorial** visual language without duplicating CSS or drifting from console layout contracts.

## 1. Layer Responsibilities

| Layer | Location | Ownership |
| --- | --- | --- |
| Design Language | [DESIGN.md](../DESIGN.md) & Stitch Project `15163824884326833081` | Visual atmosphere, palette, typography, elevation, page archetypes, anti-patterns |
| Shared Primitives | `@hallelujahhomechurch/ui` | Accessible low-level controls (`Button`, `Select`, `Field`, `DatePicker`, `Tabs`, `Modal`, `Drawer`, `DataTableFrame`, `PaginationBar`, `StatusBadge`, `Toast`) |
| Semantic Tokens | [src/styles/admin-tokens.css](../src/styles/admin-tokens.css) | `--admin-*` surface, border, hairline shadow, radius, font, and layout-width tokens mapped onto `--hhc-*` |
| Page Archetypes | [src/components/patterns/](../src/components/patterns/index.ts) + [src/styles/admin-patterns.css](../src/styles/admin-patterns.css) | Composable page shells (`AdminPageHeader`, `AdminListPageLayout`, `AdminEditorPageLayout`, `AdminSectionCard`, `AdminStatLinkCard`) |

## 2. Choosing the Right Page Archetype

1. **Overview / Landing Workspace** -> Compose `AdminPageHeader` + permission-scoped `.overview-group` sections + `AdminStatLinkCard` grids (reference: [DashboardPage.tsx](../src/pages/DashboardPage.tsx)).
2. **Resource Directory / CMS List** -> Use `AdminListPageLayout` wrapping `DataTableFrame` and `PaginationBar` (reference: [UsersPage.tsx](../src/pages/UsersPage.tsx)).
   - Preserves the desktop `100dvh` scroll-containment chain (`.page-stack.cms-list-page.admin-list-page`) so only the table body scrolls while the outer document stays fixed.
   - Keep row delete actions icon-only and editor save/publish actions text-labeled (enforced by [src/index.test.ts](../src/index.test.ts)).
3. **Resource Detail / Content Editor** -> Use `AdminEditorPageLayout` with stacked `AdminSectionCard` sections and an isolated `tone="danger"` `AdminSectionCard` for destructive operations (reference: [ContentEditorPage.tsx](../src/pages/content/ContentEditorPage.tsx)).
   - Main form content stays bounded to `var(--admin-editor-max-width)` (`1040px`) for comfortable scanning on wide displays.
4. **Specialized Operational Tools** (e.g., Broadcast Control Room, Online Bulletin PDF Comparison) -> Keep domain-specific split panes, but style all surfaces, dividers, headers, and cards with `--admin-*` tokens and `AdminSectionCard`.

## 3. Anti-Drift Rules for New Pages

- **No raw hex values** in new TSX or CSS: always reference `--admin-*` or `--hhc-*` semantic tokens so Light and Dark modes stay synchronized.
- **Separate structural vs. interactive borders**: use `--admin-border` for cards, table dividers, and shell boundaries; use `--admin-control-border` (`>= 3:1` WCAG 2.1 SC 1.4.11 contrast) + `--admin-control-shadow` for editable inputs, textareas, selects, date pickers, and search fields.
- **No heavy drop shadows on inline surfaces**: cards, panels, stat tiles, and tables use `1px solid var(--admin-border)` + `var(--admin-shadow-subtle)`. Reserve `var(--admin-shadow-overlay)` exclusively for modals, popovers, and toasts.
- **Do not append new ad-hoc layout classes to `src/index.css`**: reuse `src/components/patterns/` first. If a genuinely new cross-page pattern is needed, add it to `src/components/patterns/` and `src/styles/admin-patterns.css` with unit tests.
- **Tabular numerals for data**: apply `font-variant-numeric: tabular-nums` to counts, dates, timestamps, issue numbers, and numeric table columns.
- **Respect `src/index.test.ts` invariants**: shared modals own the dialog surface, localized editorial fields stack at `1fr`, light theme remains the before-paint default, and mobile toolbar icon actions preserve `44px` tap targets.
- **Shared header & dropdown controls (`ExpandableSearchField`, `AccountMenu`, `Select`, `SearchableSelect`, `Popover`)**: Warm Editorial styling lives in section 6 of [src/styles/admin-patterns.css](../src/styles/admin-patterns.css) as a self-contained override block (keeping `Select` and `SearchableSelect` identical in width alignment, trigger hover, transitions, and option styling) so it can later be promoted upstream into `@hallelujahhomechurch/ui` (`frontend-platform`) for `hhc-web` and `account-fe`.

## 4. Designing New Pages with Stitch MCP

The canonical Stitch project and design system metadata are tracked in [.stitch/metadata.json](../.stitch/metadata.json):

- **Project ID:** `15163824884326833081`
- **Design System Asset:** `assets/2a56d85a79c14c4ebe6f411b949f3873`

When prototyping a new admin screen in Stitch:
1. Pass `projectId: "15163824884326833081"` and `designSystem: "assets/2a56d85a79c14c4ebe6f411b949f3873"`.
2. Describe only **layout, structure, real Traditional Chinese domain content, and user flows** in the generation prompt — never repeat hex codes or font names in the prompt.
3. Map the approved Stitch layout onto `src/components/patterns/` and `@hallelujahhomechurch/ui` components during implementation.
