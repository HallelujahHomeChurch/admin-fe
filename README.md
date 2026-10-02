# HHC Admin Console

React/Vite admin console for `admin.alive.org.tw`.

## Local Development

Mock mode is the fastest way to review the UI without starting backend services:

```bash
NODE_AUTH_TOKEN="$(gh auth token)" corepack pnpm install
corepack pnpm dev:mock
```

Open:

```text
http://127.0.0.1:5175/
```

For real account-api integration, start account-api on `127.0.0.1:8080` and run:

```bash
corepack pnpm dev
```

The Vite dev server proxies `/api/account/*` to `http://127.0.0.1:8080`.

## Runtime Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_ACCOUNT_API_BASE_URL` | `/api/account/v1` | API base for token exchange, refresh, `/me`, and admin APIs. |
| `VITE_ACCOUNT_SITE_URL` | environment account host | Hosted sign-in origin. |
| `VITE_HHC_WEB_API_BASE_URL` | `/api` | Website CMS API base. |
| `VITE_OPERATIONS_API_BASE_URL` | same origin | Operations API base. |
| `VITE_ADMIN_CLIENT_ID` | `admin-web` | OAuth client id seeded by account-api. |
| `VITE_ADMIN_REDIRECT_URI` | `${window.location.origin}/oauth/callback` | OAuth callback URI. |
| `VITE_ADMIN_OAUTH_SCOPE` | `openid profile email` | OIDC identity scopes only. Admin capabilities come from the authenticated session's opaque permission list and remain enforced by the API. |
| `VITE_ACCOUNT_API_MOCK` | `false` | Enables in-memory mock account/admin data. |

## Verification

```bash
corepack pnpm test:run
corepack pnpm lint
corepack pnpm build
```

## Scope

The console includes:

- Shared HHC hosted login and session refresh.
- Protected admin route guard.
- User search, detail, and role-assignment management.
- Role and permission management.
- OAuth client listing/creation/secret rotation.
- Website content workspaces for weekly bulletins, news, history, and videos.
- Typed draft, publish, unpublish, revision restore, and scanned asset upload flows through `hhc-web-api`.

`hhc-web-api` owns the website content lifecycle. `asset-api` owns bytes,
ClamAV scanning, derivatives, grants, and stable downloads. The browser never
operates Azure Blob credentials or asset grants directly.

## Production delivery

GitHub Actions builds the Vite application and publishes it to the public
`site` container in the `hhcadminfeprod` storage account. Hashed assets are
uploaded before `index.html`; a failed verification restores the previous
index. `api-gateway` remains the public origin for SPA fallback, security
headers, and `/api/*` routing.

## Bulletin member access

Weekly bulletins are member-only. Staff capability controls bulletin management;
an active church membership and language-specific entitlements separately control
member download access. The Memberships workspace manages the initial
Traditional Chinese, Simplified Chinese, and English bulletin entitlements.
CMS staff roles never need direct Asset Library permission: `hhc-web-api`
performs the allowlisted file operations as its service identity.

## Legal publication

Service account provisioning, delegated administrator permissions and credential
rotation are documented in [Service account operations](docs/service-accounts.md).

`/content/legal/common` captures all five published public privacy/terms
translations into a versioned immutable publication. Edit common copy through
the existing CMS pages first, then capture and save the reviewed pair.
`/content/legal/verified-member` reuses the legal editor for private supplements;
its drafts and publications never enter public projections. Permissions remain
`cms:pages:read`, `cms:pages:write`, and `cms:pages:publish`. Publication requires a
saved exact draft version and matching common version references. Activation is
a separate backend rollout step. This console does not load Google Analytics.
