# Design System: HHC Admin Console — Warm Editorial
**Project ID:** 15163824884326833081  
**Stitch Design System Asset:** `assets/2a56d85a79c14c4ebe6f411b949f3873`

## 1. Visual Theme & Atmosphere
A calm, contemporary warm editorial administration console for Hallelujah Home Church (`admin.alive.org.tw`). The atmosphere balances warm pastoral hospitality with crisp, focused operational clarity — like a sunlit modern editorial studio rather than a sterile cold dashboard or a heavily shadowed card stack.

- **Density:** Daily App Balanced (5–6/10) — scannable and comfortable for long-duration church staff workflows (CMS, weekly bulletins, member directory, IAM, operations) without feeling cramped.
- **Elevation Philosophy:** Flat, structural hairline borders over heavy blurred shadows. Distinguish layers through three subtle warm surface tiers (`Warm Sand Rail` -> `Warm Linen Workspace` -> `Pure Crisp White Cards & Controls`) rather than blurred drop shadows.
- **Brand Continuity:** Inherits the `@hallelujahhomechurch/ui` `--hhc-*` token palette across Light (default) and Dark modes while tightening console hierarchy, spacing, and tabular data alignment.

## 2. Color Palette & Roles

### Light Mode (Default)
- **Warm Sand Rail** (`#F5EDE2`) — Persistent left sidebar rail (`--admin-rail-bg`).
- **Warm Linen Workspace** (`#FBF6EE`) — Main workspace canvas and top utility header (`--admin-workspace-bg`).
- **Pure Crisp White** (`#FFFFFF`) — Section cards, data table body, editable form inputs, selects, date pickers, raised popovers, and dialogs (`--admin-surface` / `--admin-surface-raised`).
- **Soft Parchment Well** (`#F4ECE0`) — Sticky table column headers, docked pagination footers, account popover identity headers, and subtle inset strips (`--admin-surface-well`).
- **Disabled Control Fill** (`#F5EFE6`) — Read-only and disabled inputs (`--admin-surface-disabled`).
- **Deep Espresso Ink** (`#372D2B`) — Primary headings, body copy, and primary table cells (`--hhc-text`). Never use pure black (`#000000`).
- **Muted Taupe** (`#746C67`) — Secondary labels, helper copy, table column headers, and inactive navigation (`--hhc-text-muted`).
- **Warm Linen Structural Border** (`#E7DCCF`) — Hairline `1px` dividers separating sidebar rail, header bar, section cards, and table rows (`--admin-border`).
- **Warm Stone Control Border** (`#9C8B7B`, hover `#746C67`) — Interactive form control boundaries (`input`, `textarea`, `select`, `DatePicker`, `Searchbar`) satisfying WCAG 2.1 SC 1.4.11 (`3.29:1` against `#FFFFFF`), paired with a whisper inset shadow (`inset 0 1px 2px rgb(55 45 43 / 6%)`) (`--admin-control-border`).
- **Terracotta Rose Solid** (`#AD493F`, hover `#9D3D35`) — Primary CTA button fill (`--hhc-primary-solid`) with Warm Ivory text (`#FFF8F4`).
- **Terracotta Rose Accent** (`#CF685F`, soft fill `rgb(207 104 95 / 12%)`) — Active navigation pill, selected tab underline, and focus rings (`--hhc-primary`).
- **Calm Church Teal** (`#3A7E7A`, soft fill `rgb(58 126 122 / 12%)`) — Category eyebrows, informational accents, and secondary highlights (`--hhc-secondary`).
- **Semantic Status:** Forest Sage Success (`#24725F`), Warm Amber Warning (`#91610D`), Brick Crimson Danger (`#9D3328`), each paired with a 12–14% tinted pill background.

### Dark Mode (`[data-theme="dark"]`)
- Charcoal Espresso Rail (`#1D1A19`), Warm Dark Workspace (`#221E1C`), Card Surface (`#282321`), Raised Editable Control (`#312A27`), Inset Well (`#231F1D`), Disabled Fill (`#26211F`), Warm Cream Ink (`#F3ECE7`), Muted Sand (`#BCB1AA`), Structural Umber Border (`#443B37`), Interactive Control Border (`#84766E`, `3.22:1` against `#312A27`, hover `#A3958C`), Soft Rose Primary (`#DF7A70` / solid `#B64E45`), Soft Teal (`#65AAA4`).

## 3. Typography Rules
- **Primary UI & CJK Stack:** `"Plus Jakarta Sans", "Noto Sans TC", ui-sans-serif, system-ui, sans-serif` (`--admin-font-sans`). Crisp Traditional Chinese legibility with clean Latin proportions.
- **Monospace & Data:** `"JetBrains Mono", ui-monospace, monospace` (`--admin-font-mono`) with `font-variant-numeric: tabular-nums` enforced on all issue numbers, counts, dates, timestamps, and IDs.
- **Hierarchy Scale:**
  - **Page Title (`h1`):** `24px` (`1.5rem`), weight `700`, tight tracking (`-0.015em`), Espresso Ink (`#372D2B`). Compact to preserve vertical workspace.
  - **Section Heading (`h2`):** `16px` (`1rem`), weight `650`, clean visual anchor inside section cards.
  - **Group Label / Table Header:** `12px`–`13px`, weight `650`–`700`, Muted Taupe (`#746C67`), subtle tracking (`0.02em`).
  - **Body, Table Cells & Inputs:** `14px` (`0.875rem`), line-height `1.55`.
  - **Meta, Hints & Badges:** `12px` (`0.75rem`).

## 4. Component Stylings
- **App Shell:** Fixed `248px` Warm Sand (`#F5EDE2`) left sidebar separated by a `1px` Warm Linen (`#E7DCCF`) right border. Sticky `64px` Warm Linen Workspace (`#FBF6EE`) top utility header with `1px` bottom border carrying contextual expandable search and account avatar menu. Desktop workspace enforces strict `100dvh` scroll containment; mobile (`<= 960px`) collapses sidebar into a left drawer with natural page scroll.
- **Navigation Items:** Subtly rounded (`8px`) rows with `18px` `lucide-react` stroke icons. Active item uses Soft Terracotta tint (`rgb(207 104 95 / 12%)`) with Terracotta Rose Solid (`#AD493F`) text and icon; collapsible group labels stay muted and quiet.
- **Buttons:** Subtly rounded (`8px`), `38px`–`40px` height (`34px` compact). Primary uses solid Terracotta Rose (`#AD493F`); Secondary uses Pure Crisp White (`#FFFFFF`) with clear stone-tinted border; Ghost and Soft for low-emphasis actions; Inline Danger uses Pure Crisp White with Brick Crimson border and text (`#9D3328`) so side-by-side Approve/Reject actions stay unmistakably distinct, while final confirmation dialog Danger buttons use solid Brick Crimson (`#9D3328`). No outer glows.
- **Cards & Section Containers (`AdminSectionCard`):** Softly rounded (`12px`), Pure Crisp White (`#FFFFFF`) fill, `1px` Warm Linen border (`#E7DCCF`), whisper-soft hairline elevation (`0 1px 2px rgb(55 45 43 / 5%)`). Overlays (modals, popovers, toasts) alone carry elevated diffused shadow (`0 12px 32px rgb(55 45 43 / 12%)`).
- **Data Tables:** Contained inside a `12px`-rounded Pure Crisp White (`#FFFFFF`) frame with `1px` border. Sticky column header row tinted Soft Parchment (`#F4ECE0`) with `1px` bottom divider. `16px` outer cell horizontal padding, quiet hover tint (`rgb(55 45 43 / 3.5%)`), right-aligned icon-only row actions, and docked Soft Parchment pagination footer bar.
- **Forms & Inputs:** Pure Crisp White (`#FFFFFF`) editable surface with `1px` Warm Stone control border (`#9C8B7B`, WCAG 2.1 SC 1.4.11 `>= 3:1` contrast) and whisper inset shadow (`inset 0 1px 2px rgb(55 45 43 / 6%)`), `8px` corners, label positioned above input, helper/error text below. Focus state shows Terracotta Rose border (`#CF685F`) with soft `3px` halo. `Select` and `SearchableSelect` share identical trigger, popover width (`min-width: max(var(--trigger-width), 180px)`), `38px` option rhythm, and hover/selected states.
- **Header Searchbar & Account Avatar Menu:** Pure Crisp White (`#FFFFFF`) expandable pill search (`38px` height, expanding to `340px` on desktop) with `1px` Warm Stone control border (`#9C8B7B`) and Terracotta Rose focus halo. Account avatar trigger carries a subtle Warm Linen Workspace + Warm Linen border ring; its `264px` `12px`-rounded popover uses a Soft Parchment (`#F4ECE0`) identity header with bottom divider and separates the destructive `Sign out` item with a hairline top rule.
- **Status Badges:** Pill-shaped (`999px`), `24px` height, `12px` semibold text on soft semantic tint.

## 5. Layout Principles & Page Archetypes
New pages must compose `@hallelujahhomechurch/ui` primitives inside the standardized page shells in `src/components/patterns/` (see `docs/ui-patterns.md`):
- **Overview Dashboard (`AdminPageHeader` + `AdminStatLinkCard`):** Compact page header followed by permission-scoped workspace groups and responsive grids of navigation stat cards with left icon badge, workspace label, and right-aligned tabular count.
- **Standard Resource List Page (`AdminListPageLayout`):** Full-height bounded frame (`100dvh`) with compact header row (title, count pill, primary actions), filter toolbar row, inline alert slot, scrollable `DataTableFrame`, and pinned pagination bar.
- **Detail & Content Editor Page (`AdminEditorPageLayout` + `AdminSectionCard`):** Sticky/framed editor header bar (`Back` link + title + status badges on left; labeled `Save` and `Publish` buttons on right). Main content constrained to `1040px` max width composed of stacked `12px`-rounded `AdminSectionCard` blocks and an isolated bottom Danger Zone card.

## 6. Anti-Patterns (Banned)
- No heavy blurred warm drop shadows (`0 20px 50px ...`) on everyday cards, stat tiles, panels, or data tables.
- No pure black (`#000000`), neon purple/blue gradients, or oversaturated glows.
- No hardcoded raw hex colors in page components or CSS when a semantic `--admin-*` or `--hhc-*` token exists.
- No generic emojis in UI chrome — use `lucide-react` stroke icons exclusively.
- No oversized marketing hero headers (`36px+`) wasting vertical console space.
- No floating input labels, unbounded `1600px+` form fields, or unaligned non-tabular metrics.
- Do not add new ad-hoc page-specific layout selectors to `src/index.css`; reuse `src/components/patterns/` and `src/styles/admin-patterns.css`.
