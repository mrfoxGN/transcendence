# Account deletion: backend handoff

Status: proposed contract, not implemented. Reviewed 3 December 2026.

## Current support and blocker

Users expose only own-profile GET/PATCH routes. Auth has logout, password, email verification, password reset and 2FA operations, but no account-deletion operation. Users have a deletedAt field and token-version revocation support; neither constitutes a complete deletion flow. Workspace ownership, direct conversations/messages and friendships have restrictive foreign keys in the schema. Deleting a user row without an explicit data policy cannot implement this safely.

The frontend must not show a working Delete account action or call an invented endpoint until the backend implements and agrees on this contract. Backend source was not changed for this handoff.

## Proposed authenticated contract

### GET /api/auth/account-deletion/eligibility

Return `{ "canDelete": false, "ownedWorkspaces": [{ "id": "uuid", "name": "Workspace" }], "requiresTwoFactor": true }`.

Evaluate ownership server-side, including archived owned workspaces. Block deletion until ownership is transferred or the workspace is deleted through its existing authorized operation. Do not silently delete shared workspaces. This check is advisory: recheck eligibility transactionally when deleting.

### DELETE /api/auth/account

Suggested body: `{ "currentPassword": "...", "confirmation": "DELETE", "code": "123456" }`. The authenticated session determines the user; never accept arbitrary user IDs. Validate the current password and, when enabled, the account's second factor. Use a dedicated short-lived deletion challenge; do not reuse email verification or password-reset codes. If a challenge is required, add a request/resend operation with server cooldown and attempt limits before enabling the final action.

Return 204 only after the account is inaccessible and the deletion policy has been applied. If external asset cleanup is asynchronous, use a durable cleanup job and define completion/retry behavior; do not report a hard purge as complete prematurely.

Return stable machine-readable errors and appropriate HTTP status: 401 for expired authentication; 403 for failed re-authentication; 409 with owned-workspace IDs for ownership blockers; 422 for invalid/expired confirmation challenges; 429 with Retry-After for throttling. A failed operation must leave the account usable and must not partially revoke/delete unrelated records.

## Required backend behavior

- Recheck account state and workspace ownership during the transaction; prevent races with workspace creation/transfers.
- Revoke every session/token, invalidate authentication challenges and disconnect live sockets. Deleted/disabled accounts must fail REST and socket authentication, login and recovery.
- Define soft deletion versus final purge explicitly. A disabled account is not equivalent to erasure. Document identifier retention/reuse and the treatment of backups before implementing UI promises.
- Remove or anonymize username, email, avatar and sensitive account credentials under the agreed policy. Cancel pending personal invitations and remove friendships, watch subscriptions, preferences and membership access.
- Preserve other users' workspaces, tasks, shared files and history. Decide how shared comments, notes, chat messages, DMs, assignments and activity actors appear after deletion; return a stable deleted-member fallback without disclosing the removed profile. Resolve restrictive foreign keys in migrations/services as appropriate.
- Revoke/remove private GitHub integration credentials belonging to the account without breaking shared integration ownership; specify transfer behavior if applicable.
- Clean up private avatar/attachment storage only when no retained/shared records require it. Define retention for shared uploads and backups; do not blindly delete shared assets.
- Rate-limit password/challenge attempts and deletion requests; never log passwords, codes or tokens. Record an audit event without retaining unnecessary profile data.

## Frontend implementation once APIs exist

Use one shared Delete account component in Settings -> Security. Show a separate danger section and a keyboard-accessible confirmation dialog with explicit red Delete account action. Explain the backend's actual data policy. Show ownership blockers with links to the existing workspace transfer/delete controls. Require password and the supported second-factor challenge, keep confirmation disabled until complete, prevent duplicate requests and show recoverable errors without discarding user input.

After a successful deletion, sign out locally, clear account-scoped cached preferences/drafts, close sockets and redirect to Login. Do not clear unrelated users' browser data. Support EN/FR/ES, mobile and light/dark modes. Never call logout as a substitute for deleting an account.

## Acceptance tests for the backend team

1. Another user cannot delete the account, and expired authentication fails.
2. Incorrect password/code, expired/replayed challenges and rate limits leave the account unchanged.
3. Ownership blockers include archived workspaces; concurrent ownership changes cannot bypass the restriction.
4. Success revokes access on all devices and REST/socket transports; login and recovery cannot reactivate a deleted account.
5. Shared workspace data and other members' access remain intact; all retained authors render correctly.
6. Restrictive relationships are handled transactionally, and cleanup failures have durable retry coverage.
7. API errors expose stable codes and no secrets; the agreed privacy/retention policy is testable.
