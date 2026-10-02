# Service account operations

Service accounts are independent HHC identities, not member accounts. Open
**Account and access → Service accounts** (`/service-principals`). Creating one
does not create a human login or inherit its creator's permissions.

## First administrator and permissions

Existing wildcard (`*`) administrators can use this page. Migrations register
permissions but do not grant them to ordinary roles. A wildcard administrator
can use the existing role editor to delegate:

- `iam:service-principals:read`: view principals and credential metadata.
- `iam:service-principals:write`: create, rename, disable and change grants.
- `iam:service-principals:credentials`: issue/revoke credentials. Pair with read
  for console use; it does not permit metadata or grant edits.

The role editor exposes both **Service accounts** and **Recordings**. A manager
must also hold each recording permission they assign. Do not broaden a role
only to bypass a denied operation. If no authorized administrator remains, use
the established Account recovery process, not SQL or an unaudited seed script.

## Provision a host

1. Create a clearly named principal (for example, Church Windows uploader).
2. Select only needed recording read/write/publish grants. Publish must be
   explicitly selected; grants cover organization recordings, not only its own.
3. Issue a credential. The secret is shown once; save it directly in the host's
   secure credential workflow, never in chat, logs, source control or arguments.
4. Under the Windows/macOS OS user that will run the agent, execute the login
   command shown on the detail page. Enter the secret at the hidden prompt.
5. Run `hhc auth status --profile church-uploader --json --no-input` and verify
   identity and scopes before enabling automated publication.

The creator ID is audit provenance, not an ownership ACL. Another authorized
administrator can manage the principal when its creator leaves.

## Rotation, revocation and uncertain responses

Credentials default to 90 days, with at most two active credentials. Issue a
new credential, log in on the host and verify it, then revoke the old one.
The UI never retries issuance automatically. If the response is lost, refresh
the metadata list and revoke any credential whose secret was not received;
reload the page after reconciliation before deliberately issuing again.

Disabling a principal or revoking a credential stops new token issuance. Already
issued access tokens may remain usable for 10 minutes plus clock skew; existing
signed upload URLs have their own expiry. This is not instant termination of
all in-flight uploads. For suspected compromise, also stop the host automation
and follow the incident process for affected recordings and upload sessions.

Audit events retain the service principal UUID independently of a human name.
Check the Audit page for management and recording actions. Do not identify a
service account solely by its mutable display name.

## Acceptance boundaries

Unit/mock checks do not prove real Keychain/Credential Manager or production
authorization. A controlled acceptance run must separately approve temporary
principal/grants, credential handling, upload, cleanup and any publish/notification
step. Revoke test credentials and disable temporary principals afterward.
