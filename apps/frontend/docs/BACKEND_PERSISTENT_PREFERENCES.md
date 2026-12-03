# Persistent user preferences backend handoff

Prepared: 2026-11-26. Repository: `mrfoxGN/transcendence`. Reviewed source: `frontend` at `d9a7188`, including `main` at `3c6d84e`.
Audience: backend team and frontend integration owner.
Status: **proposed additions for agreement; not implemented API contracts.**

DevUP needs selected personal preferences to follow the user across sign-out, browsers and devices. Several controls currently work through browser storage only. This handoff specifies the missing persistence, its ownership and proposed REST contracts. It does not request another implementation of settings that already persist.

All examples use native Nest routes. Browser requests use the existing `/api` proxy prefix. Use the existing authenticated-user and workspace-membership checks. Do not add arbitrary `userId` values to request bodies or require workspace ownership to save a member's personal preferences.

## 1. Existing features to preserve

| Preference or feature            | Current server support                            | Required action                                                                 |
| -------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------- |
| Theme: `system`, `light`, `dark` | Existing own-profile PATCH and profile responses  | Preserve; do not create a second theme preference.                              |
| Notification badge visibility    | Existing profile `notificationBadge`              | Preserve.                                                                       |
| Notification categories          | Existing `GET/PATCH /notifications/preferences`   | Preserve category and user scoping.                                             |
| Username, email and avatar       | Existing profile APIs                             | Preserve their validation, permissions and security flows.                      |
| Named saved backlog views        | Existing `GET/POST /workspaces/:id/backlog-views` | Preserve; these are separate from automatically remembering the last-used view. |
| Task/project/note/file content   | Existing domain APIs                              | No new content persistence requested here.                                      |

The current `UpdateProfileDto` does not accept language or file-layout preferences. Its strict validation rejects unknown properties. The frontend must wait for backend delivery before submitting the proposed fields.

## 2. Requested work and priorities

| ID      | Preference                     | Owner and scope                                   | Current behavior                                                             | Priority |
| ------- | ------------------------------ | ------------------------------------------------- | ---------------------------------------------------------------------------- | -------- |
| PREF-01 | Interface language             | One value per account                             | Not implemented; proposed browser fallback for initial frontend localization | P1       |
| PREF-02 | Files list/grid layout         | One default per account                           | Browser-local `devup:files:view`                                             | P1       |
| PREF-03 | Pinned projects                | Current user within a workspace                   | Browser-local pin/unpin and Home cards                                       | P1       |
| PREF-04 | Last-used backlog filters/sort | Current user within a workspace                   | Browser-local; named saved views already use the server                      | P2       |
| PREF-05 | Recent/last-opened workspace   | Current user's accessible workspaces              | Browser-local, maximum four recent IDs                                       | P2       |
| PREF-06 | Expanded/collapsed sidebar     | Device-local by default; optional account default | Browser-local `devup-sidebar`, responsive fallback                           | Optional |

P1 is the recommended first delivery. P2 can follow without blocking multilingual UI or existing workflows. Please confirm the optional sidebar policy before implementing it.

## 3. Proposed endpoint summary

All new or extended operations below are proposals. Existing endpoint behavior stays backward-compatible.

| Operation                    | Proposed route                                             | Success response                                          |
| ---------------------------- | ---------------------------------------------------------- | --------------------------------------------------------- |
| Save language/file layout    | Extend `PATCH /users/:id`                                  | Existing profile response plus delivered fields, HTTP 200 |
| Read language/file layout    | Extend `GET /auth/profile` and authorized `GET /users/:id` | Existing profile response plus delivered fields, HTTP 200 |
| List personal project pins   | New `GET /workspaces/:id/project-pins`                     | Pin ID collection, HTTP 200                               |
| Pin a project                | New `PUT /workspaces/:id/project-pins/:projectId`          | HTTP 204, no body                                         |
| Unpin a project              | New `DELETE /workspaces/:id/project-pins/:projectId`       | HTTP 204, no body                                         |
| Read last backlog view       | New `GET /workspaces/:id/preferences`                      | Personal workspace preferences, HTTP 200                  |
| Save/reset last backlog view | New `PATCH /workspaces/:id/preferences`                    | Updated personal workspace preferences, HTTP 200          |
| Read recent workspaces       | New `GET /users/:id/recent-workspaces`                     | Accessible recent IDs and last-workspace ID, HTTP 200     |
| Record opening a workspace   | New `POST /workspaces/:id/visits`                          | HTTP 204, no body                                         |

Use explicit DTOs with allow-listed fields. These are not generic arbitrary-JSON preference endpoints. The `:id` in user routes is the authenticated user's UUID; the `:id` in workspace routes is the workspace UUID.

## 4. PREF-01 Interface language

Extend the existing profile contract:

```ts
type SupportedLanguage = 'en' | 'fr' | 'ar';

// Response field: null means no explicit account choice.
language: SupportedLanguage | null;

// Update field: omission leaves the saved value unchanged.
language?: SupportedLanguage | null;
```

```http
PATCH /users/{authenticatedUserId}
Content-Type: application/json
Authorization: Bearer <access-token>
```

```json
{
  "language": "ar"
}
```

Requirements:

- Persist canonical lowercase `en`, `fr` and `ar`. Reject unsupported values rather than silently saving them.
- Accept explicit null to clear the account choice. Do not treat an omitted property as a reset.
- Existing users default to null. New accounts without an explicit choice also remain null.
- Return the field consistently through own-profile reads and update responses using the existing mapper.
- Changing language does not regenerate/revoke an access token, change the account's permissions or change workspace reporting time zones.
- Request headers may select a language for presentation but must not silently overwrite the saved account preference.

Frontend behavior: prefer the saved account language when present; otherwise use a browser-local choice, a supported browser language, then English. The frontend handles translation, right-to-left layout, fonts and displayed dates/numbers.

For structured API errors, translatable notification metadata and localized email delivery, follow the separate [multilingual backend handoff](BACKEND_I18N_HANDOFF.md). Use the same `language` field; do not create a competing locale property.

## 5. PREF-02 Default Files layout

Extend the same profile DTO/entity/mapping path:

```ts
// Response
filesView: 'list' | 'grid' | null;

// PATCH body
filesView?: 'list' | 'grid' | null;
```

Example combined update:

```json
{
  "language": "fr",
  "filesView": "grid"
}
```

Requirements:

- Validate `list`, `grid` or null. Other strings, arrays and objects are invalid.
- Null means no account-level choice; the frontend's initial default is list view.
- Omission preserves the saved value. Updating layout must not reset theme, language, notification settings or avatar fields.
- The layout is a personal account default, not a workspace-wide setting and not permission to alter file data.
- Selecting list/grid updates this preference through an explicit PATCH. GET requests must not write a preference.
- Clear browser storage and sign in on another device: the saved account choice must still be returned.

The current browser key is not user-scoped. Do not automatically copy its value into another account after switching accounts on a shared browser. The frontend will either request confirmation to import it or wait for the user's next explicit layout choice.

A profile response fragment after P1 delivery could be:

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "username": "Example user",
  "theme": "dark",
  "notificationBadge": true,
  "language": "fr",
  "filesView": "grid"
}
```

Keep the rest of the existing response intact. Do not move theme/notification fields into a new envelope.

## 6. PREF-03 Personal project pins

Pins affect the user's Home shortcuts. They do not modify a project, its priority, its ownership or what another member sees.

### Read

```http
GET /workspaces/{workspaceId}/project-pins
Authorization: Bearer <access-token>
```

```json
{
  "projectIds": ["33333333-3333-4333-8333-333333333333", "44444444-4444-4444-8444-444444444444"]
}
```

For an authorized member with no pins, return `{"projectIds":[]}` with HTTP 200. Do not return 404 merely because personal preferences have not been created.

### Write

```http
PUT /workspaces/{workspaceId}/project-pins/{projectId}
Authorization: Bearer <access-token>
```

```http
DELETE /workspaces/{workspaceId}/project-pins/{projectId}
Authorization: Bearer <access-token>
```

Both operations have no request body and return HTTP 204. Pinning twice creates one pin; unpinning an already-unpinned project succeeds for an authorized member. Use explicit set/unset operations, not a `toggle` endpoint whose result changes when retried.

Requirements:

- Derive the user from the access token. Only their own pin collection may change.
- Check membership/read access and ensure the project belongs to the route's workspace and is visible to the user.
- Do not require owner/admin privileges to pin a readable project.
- Enforce uniqueness per user/project. Concurrent operations on different projects must not overwrite one another.
- Return a deterministic order, proposed as pin-creation order ascending with project ID as a tie-breaker. Pin reordering is not requested.
- Exclude deleted/inaccessible projects from reads. Do not disclose another workspace's project through errors.
- An unpin may remove an existing own pin whose project has since disappeared, provided workspace access is still valid; do not force a lookup that makes stale pins impossible to clear.
- A project deletion must remove or safely hide its pin records. Leaving/removal from a workspace must remove that membership's personal pins or otherwise guarantee they cannot reappear without valid access.
- Account deletion cleans up the user's pins. Workspace deletion cleans up its pins.
- Do not create project activity entries or notifications for personal pin changes.
- Define a documented collection-size limit and a clear error on exceeding it; proposed limit is 100 pins per user/workspace. Do not silently truncate valid pins.

The frontend currently stores pins under `devup:studio:project-pins:{workspaceId}:{profileId}`. It will optimistically update the icon and roll back/report a failure when a write is rejected. Refreshing or using another browser reads the authoritative server collection.

## 7. PREF-04 Last-used backlog view

This is one automatically restored personal view, not another named saved view. Do not call the existing `POST /workspaces/:id/backlog-views` on each filter change: that endpoint manages named presets and has its own limits.

### Read

```http
GET /workspaces/{workspaceId}/preferences
Authorization: Bearer <access-token>
```

Initial response:

```json
{
  "lastBacklogView": null,
  "updatedAt": null
}
```

### Update

```http
PATCH /workspaces/{workspaceId}/preferences
Content-Type: application/json
Authorization: Bearer <access-token>
```

```json
{
  "lastBacklogView": {
    "scope": "backlog",
    "sort": "priority",
    "mine": true,
    "blocked": false,
    "search": "",
    "facets": {
      "assignee": "",
      "priority": "High",
      "due": "Overdue"
    }
  }
}
```

Return the saved view in the same envelope with a server-generated UTC ISO `updatedAt`. Sending `{"lastBacklogView":null}` resets only this automatic view. Omitting the property leaves it unchanged.

### Reuse existing validation

Use the existing saved-view `view` shape and validation rather than inventing a competing schema:

| Field             | Existing accepted values                                          |
| ----------------- | ----------------------------------------------------------------- |
| `scope`           | `backlog`, `all`, `review`                                        |
| `sort`            | `manual`, `priority`, `due`                                       |
| `mine`, `blocked` | Boolean                                                           |
| `search`          | String, maximum 200 characters                                    |
| `facets.assignee` | Empty string, `unassigned`, or UUID using the existing validation |
| `facets.priority` | Empty string, `None`, `Low`, `Medium`, `High`, `Urgent`           |
| `facets.due`      | Empty string, `Next 7 days`, `Overdue`, `No due date`             |

These English values are existing API values, not text to translate in stored preferences. Arabic and French interfaces must continue sending the agreed values. A future migration to language-neutral codes needs its own backward-compatible contract; it must not happen implicitly in this preference change.

Requirements:

- Store the view per authenticated user/workspace membership. One member's filters must not become another member's defaults.
- The supplied `lastBacklogView` is a validated whole-view replacement, not a loosely defined recursive merge. Reject unknown fields.
- Preserve all named saved views, their names and their current limits. Automatic view updates consume no named-preset slots.
- Changing a filter does not alter task ordering/data, assignments, project state or a workspace's board configuration.
- Use last-committed-write wins for this convenience setting. Document this so the frontend does not promise simultaneous-device conflict resolution.
- The frontend will debounce writes and avoid a request on every keystroke. Search text can remain empty when only stable filter/sort preferences should be synchronized; do not build search-history analytics from this field.
- When referenced members/resources are no longer available, document a safe restoration policy. Recommended: clear the stale assignee facet rather than making the entire workspace fail to load.

The initial frontend consumer is Backlog. Keep `scope` compatible with the existing DTO, but do not create new all-tasks/review pages as part of this backend work.

## 8. PREF-05 Recent and last-opened workspaces

### Read

```http
GET /users/{authenticatedUserId}/recent-workspaces
Authorization: Bearer <access-token>
```

```json
{
  "items": [
    {
      "workspaceId": "11111111-1111-4111-8111-111111111111",
      "lastOpenedAt": "2026-11-26T10:30:00.000Z"
    }
  ],
  "lastWorkspaceId": "11111111-1111-4111-8111-111111111111"
}
```

Empty response is `{"items":[],"lastWorkspaceId":null}`. `lastWorkspaceId` is the first eligible item, not a separately editable unvalidated UUID.

### Record an opening

```http
POST /workspaces/{workspaceId}/visits
Authorization: Bearer <access-token>
```

No body; return HTTP 204. Record the current user's most recent opening using server time. Upsert one latest timestamp per user/workspace; a full navigation-event log is not requested.

Requirements:

- A user may read only their own recent list. Recording a visit requires current membership/read access.
- A visit must not create a membership or grant access to a workspace.
- Return distinct workspace IDs sorted by `lastOpenedAt` descending, with a stable ID tie-breaker.
- Keep at most four recent records per user for the initial contract, matching the current selector. If a different retention/display limit is chosen, agree it before integration.
- Exclude deleted, inaccessible and archived workspaces from the selector response. Archiving does not need to erase historical rows, but they must not appear as active shortcuts.
- If the latest workspace is no longer eligible, derive `lastWorkspaceId` from the next eligible item, or return null.
- Do not accept a user ID or arbitrary client timestamp in the visit body.
- Do not emit workspace activity or teammate notifications for these personal navigation writes.
- The frontend records entry to a workspace, not every page click, hover or polling refresh.
- A last-workspace value is a navigation convenience. It must not override an explicit URL/deep link or silently bypass the workspace selector without an agreed frontend behavior.

The current key is `devup-recent-workspaces:{profileId}`. Backend persistence removes the dependence on that browser's history but must retain the same membership checks.

## 9. PREF-06 Optional sidebar default

Recommended initial policy: keep sidebar expanded/collapsed behavior device-local. A narrow mobile screen should not inherit an expanded desktop layout or a saved open drawer.

If the product wants a synchronized account default, extend the existing profile route with:

```ts
sidebarMode?: 'auto' | 'expanded' | 'collapsed';
```

Return `sidebarMode` in the profile, defaulting existing users to `auto`. `auto` lets responsive frontend rules decide. A missing PATCH property preserves the current value; explicit `auto` resets to responsive behavior. Reject null and unknown values for this optional enum.

Precedence: device-local override, then account default, then responsive behavior. On mobile, the navigation remains a closed drawer until opened by the user regardless of the desktop default. Do not persist a drawer's temporary open state.

The current `devup-sidebar` key is not user-scoped. Do not silently import it into an account or apply one person's setting to another account on a shared device. No device-fingerprinting or new device-registration API is requested.

## 10. Storage and migration requirements

The backend team owns physical names and entity layout. Suggested logical storage:

| Data                    | Suggested storage and constraints                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `language`, `filesView` | Nullable user columns or an equivalent typed user-preference record; expose through the existing profile mapper.     |
| Optional `sidebarMode`  | User field default `auto`, only if that optional feature is agreed.                                                  |
| Last backlog view       | Separate membership field or user/workspace preference record; unique owner/workspace; separate from `backlogViews`. |
| Project pins            | Relation with unique user/project ownership, server-created pin timestamp and indexed workspace lookup.              |
| Recent workspaces       | Unique user/workspace record with last-opened timestamp; bounded personal collection.                                |

Use new migrations. Do not edit migrations already applied by teammates. Backfill safe defaults without inventing user choices. Keep existing IDs, theme values, named views and notification preferences intact.

Deletion and membership cleanup must cover user deletion, workspace deletion and membership removal. For soft-deleted resources, reads must still filter correctly even if physical cleanup is deferred.

All writes should update only the supplied personal setting. Concurrent language and file-layout PATCH requests must not replace each other's fields. Concurrent pins on different projects must not replace a whole collection. Use transactions/unique constraints where required.

## 11. Authorization and archived-workspace policy

- Authenticate every new route with the existing access-token guard. Never accept a 2FA challenge token as a normal access token.
- Derive the user from the authenticated request; reject attempts to write another user's profile or recent list.
- Apply existing non-disclosure rules to foreign or inaccessible resource IDs.
- Proposed policy: an authorized member may save personal filters, pins and navigation preferences for an archived but readable workspace because no workspace content is changed. The active-workspace recent selector still omits archived workspaces.
- If backend policy forbids any of those personal writes while archived, document the exact routes/statuses so the frontend can disable the matching controls. Do not accidentally remove existing archived-workspace protections from content routes.
- Use existing error shapes and statuses for authentication, invalid data and missing/forbidden resources. Add stable codes under the multilingual error contract when delivered; do not break current English fallback messages during rollout.
- User preferences are private. Workspace owners should not receive other members' pin collections, last filters, searches or navigation history through these endpoints.

## 12. Browser-state migration and failure behavior

The frontend will retain local fallbacks while supported endpoints are rolled out, but server data becomes authoritative after successful hydration.

1. Load the server preference before scheduling automatic writes. Do not overwrite it with a default produced during the initial render.
2. Use local values only when server support is unavailable or an explicit local fallback is required. Clearly handle a failed save instead of claiming it synchronized.
3. Do not treat an empty pin collection or a reset/null setting as proof that it has never been configured. Otherwise an old browser can resurrect deliberately removed pins/settings.
4. Import browser-local state only through an explicit user-approved action, or an agreed atomic initialization contract that distinguishes never-initialized from intentionally empty. Phase one does not require a new bulk-import endpoint; idempotent pin operations can serve an explicit import.
5. Import only values scoped to the authenticated user and accessible workspace. The existing global file-layout/sidebar keys must not be imported automatically into an arbitrary account.
6. Namespace any remaining local caches by account, and by workspace where relevant. Clear sensitive in-memory state on account changes.
7. On failure, preserve server data, allow retry and roll back optimistic changes where appropriate. Do not queue destructive stale state that overwrites another device's newer choices on reconnect.

Immediate cross-device push synchronization is optional. Phase one requires correct reads after login, refresh or returning to the relevant view. Realtime preference events are not required unless separately agreed.

## 13. Explicitly outside this request

Do not add persistence for hover-open menus, dialog visibility, mobile drawer visibility, drag state, browser Back/Forward history, verification-code countdowns or temporary form focus. Those are transient/device states.

Do not add custom project/note color selection now: their current gradient identity is deterministically derived from IDs, so it remains stable without storing a user palette. A future custom-color picker would need its own contract.

Chat draft synchronization, custom dashboard composition, default landing-page choice and account time-zone preferences are separate possible features, not requirements of this handoff.

## 14. Acceptance tests

### Existing behavior

- [ ] Theme, notification badge and notification-category settings still save and load as before.
- [ ] Named backlog views still use their existing routes, validation and per-membership storage; personal automatic views do not consume their 30-view limit.
- [ ] Existing profile fields and permissions are unchanged.

### Language and file layout

- [ ] Save/read all supported values through profile PATCH and both own-profile read paths.
- [ ] A second browser/device receives the same preference after profile loading.
- [ ] Omitted fields remain unchanged; nullable fields can be cleared; invalid values and unknown properties are rejected.
- [ ] Simultaneous updates to different fields do not reset each other.
- [ ] Another user cannot read or write private profile preferences through a foreign user ID.

### Pins

- [ ] Two members can pin different projects in the same workspace without changing each other's Home shortcuts.
- [ ] Repeated pin/unpin requests are idempotent; concurrent distinct pins are both retained.
- [ ] Foreign-workspace projects and inaccessible projects cannot be pinned.
- [ ] Deleted/inaccessible projects disappear safely; membership removal and account/workspace deletion clean up personal records.
- [ ] Empty collections return HTTP 200; declared limits produce clear errors without silent truncation.

### Backlog restoration

- [ ] One member's last filters/sort are restored independently of another member's state.
- [ ] Complete nested validation matches the agreed saved-view shape; invalid fields and values are rejected.
- [ ] Explicit reset clears the automatic view without changing named presets.
- [ ] A stale assignee cannot break workspace loading; search text is not used to create analytics/history events.

### Recent workspaces and optional sidebar

- [ ] Visits use server time, upsert distinct entries, enforce membership and return up to four eligible workspaces in deterministic order.
- [ ] Removed/deleted/archived workspaces do not appear as active shortcuts; the last-workspace ID falls back correctly.
- [ ] Visiting a workspace does not emit public activity or grant membership.
- [ ] If sidebar synchronization is delivered, `auto` and device overrides preserve usable mobile navigation.

### Compatibility and delivery

- [ ] Default/empty preference reads succeed without requiring a prior write.
- [ ] Archived-workspace behavior follows the agreed route-level policy and is documented.
- [ ] English/French/Arabic interfaces send stable API values, not translated labels.
- [ ] Existing clients that ignore new fields continue working.
- [ ] Migrations, Swagger/DTO contracts, representative request/response examples and REST/service tests are included.

## 15. Requested backend delivery

Please return the accepted priority list, exact endpoint/DTO shapes, null/default/reset behavior, limits, authorization and archived-workspace rules, migration commits and test results. Identify any postponed P2/optional item explicitly so the frontend can keep the right fallback.

Implement and publish the agreed routes before asking the frontend to call them. The frontend will not guess endpoint names or add unknown profile fields to the current strict DTO.

## Source references

- [Current profile update fields](../../backend/src/modules/users/dto/update-profile.dto.ts)
- [Current profile controller and ownership checks](../../backend/src/modules/users/controllers/users.controller.ts)
- [Current profile response](../../backend/src/modules/users/dto/user-response.dto.ts)
- [Current saved-backlog-view DTO](../../backend/src/modules/workspaces/dto/save-backlog-view.dto.ts)
- [Existing workspace routes](../../backend/src/modules/workspaces/controllers/workspaces.controller.ts)
- [Existing saved-view service](../../backend/src/modules/workspaces/services/workspaces.service.ts)
- [Browser-local project pins](../src/features/workspace/useProjectPins.ts)
- [Browser-local Files layout](../src/features/workspace/pages/FilesPage.tsx)
- [Browser-local backlog restoration](../src/features/workspace/pages/BacklogPage.tsx)
- [Browser-local recent workspaces](../src/features/workspace/workspace-history.ts)
- [Browser-local sidebar preference](../src/features/WorkspaceApp.tsx)
- [Multilingual backend requirements](BACKEND_I18N_HANDOFF.md)
