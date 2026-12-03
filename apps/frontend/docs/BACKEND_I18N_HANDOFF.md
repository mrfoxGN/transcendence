# Backend requirements for English French and Arabic

Prepared: 2026-11-25. Audience: backend team and frontend integration owner.
Repository: `mrfoxGN/transcendence`. Reviewed baseline: `frontend` at `d9a7188`, including `main` at `3c6d84e`.
Status: **proposed contract for agreement; these additions are not implemented.**

DevUP will support English (`en`), French (`fr`) and Modern Standard Arabic (`ar`). The frontend can translate its interface, format displayed dates/numbers and implement right-to-left layouts independently. Backend additions are needed to save an account's language across devices, describe server-generated messages in a translatable form, and send localized transactional emails.

Please implement the additions below without changing existing authentication, permissions, HTTP methods, status codes, workflow values or user-written content. Do not introduce a second profile or notifications API.

## 1. Current behavior and integration boundary

| Area              | Current source behavior                                                                                                                      | Addition needed                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Profile           | `PATCH /users/:id` updates the authenticated user's own profile; its DTO includes theme and notification badge preferences, but no language. | Add an optional persisted language preference.                                                                                            |
| Profile reads     | `GET /auth/profile`, `GET /users/:id` and successful profile updates expose `UserResponseDto` through the existing user mapping.             | Return the saved preference consistently.                                                                                                 |
| Errors            | Nest exceptions and validation responses primarily expose English `message` strings or arrays.                                               | Add stable codes and translation metadata without changing legacy messages initially.                                                     |
| Notifications     | Responses include `type`, English `message`, `payload`, related-resource fields, timestamps and read state.                                  | Add a stable template key and structured parameters for new notifications.                                                                |
| Emails            | Authentication code emails use English subjects and a shared `sendCodeEmail` helper.                                                         | Localize subject and body using the recipient's language.                                                                                 |
| Chat and activity | Chat content is user-written; several events already expose stable event types and structured data.                                          | Preserve user text and event names. Add metadata only where system prose cannot already be reconstructed from existing structured fields. |

Routes here are native Nest paths. The browser accesses them through the existing `/api` proxy, for example `/api/users/:id`.

The current global validation pipe rejects unknown DTO properties. The frontend must **not** send a `language` body field until this contract is deployed.

## 2. Priorities and deliverables

| ID      | Priority | Deliverable                                                                                       |
| ------- | -------- | ------------------------------------------------------------------------------------------------- |
| I18N-01 | P1       | Persist and return the account language through existing profile routes.                          |
| I18N-02 | P1       | Add structured domain and validation error metadata.                                              |
| I18N-03 | P1       | Add translation metadata to newly generated notifications.                                        |
| I18N-04 | P1       | Provide English, French and Arabic transactional email templates.                                 |
| I18N-05 | P1       | Document request-language resolution and ensure shared realtime payloads remain language-neutral. |
| I18N-06 | P2       | Localized server-rendered fallback text, if a client needs it beyond the structured contract.     |

The UI translation work can start with browser-local preferences while these changes are developed. Complete account synchronization and email localization depend on the backend deliverables.

## 3. I18N-01 Account language preference

### Proposed field

```ts
type SupportedLanguage = 'en' | 'fr' | 'ar';

// Profile response: null means no explicit account choice yet.
language: SupportedLanguage | null;

// PATCH body: omission leaves the current value unchanged.
language?: SupportedLanguage | null;
```

Use a nullable persisted field with a default of `null`. Existing users and new accounts without an explicit choice remain unset. Do not turn a browser's automatic request language into a permanently saved preference on every request.

### Existing endpoint extension

```http
PATCH /users/{authenticatedUserId}
Authorization: Bearer <access-token>
Content-Type: application/json
```

```json
{
  "language": "ar"
}
```

Return the normal profile response with the added field; this is a response fragment, not a replacement DTO:

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "username": "Example user",
  "language": "ar",
  "theme": "dark"
}
```

Requirements:

- Accept only the canonical lowercase values `en`, `fr`, `ar`, or explicit `null` to clear the preference.
- Omission is a no-op. Distinguish `undefined` from `null` in the update service.
- Reject invalid values using the existing validation status behavior; do not silently save unsupported values.
- Preserve the existing own-profile permission check. Another member or workspace owner cannot change this preference for the user.
- Return `language` in `GET /auth/profile`, authorized `GET /users/:id`, and the profile update response.
- Keep authentication response shapes unchanged: a login response that currently returns an access token should continue doing so. The frontend reads the preference from the profile.
- Do not add language to access-token authorization claims or require token regeneration for a language change.
- The preference is account-wide, not per workspace. It does not change the workspace reporting time zone.

Expected implementation areas: `User` entity, a new database migration, `UpdateProfileDto`, `UserResponseDto`, `UserMapper`, and the profile update service. Add a new migration instead of editing an applied migration.

Frontend selection order: saved account choice when available, otherwise the browser-local choice, otherwise a supported browser language, otherwise English. The frontend owns applying `lang` and `dir`; the API returns the language value only.

## 4. I18N-02 Structured API errors

The frontend needs machine-readable error identity and interpolation data. It should not translate by matching or replacing fragments of English sentences.

### Additive response contract

Keep the existing `statusCode`, `message` and `error` fields and their current types. Add:

```ts
code?: string;
messageKey?: string;
messageParams?: Record<string, string | number | boolean | null>;
fieldErrors?: {
  field: string;
  code: string;
  messageKey: string;
  messageParams: Record<string, string | number | boolean | null>;
}[];
```

Example proposed archived-workspace error:

```json
{
  "statusCode": 409,
  "error": "Conflict",
  "message": "This workspace is archived.",
  "code": "WORKSPACE_ARCHIVED",
  "messageKey": "errors.workspaceArchived",
  "messageParams": {}
}
```

The sample English text is illustrative. Preserve each endpoint's actual current message during the compatibility phase. In particular, the frontend currently checks the English prefix `This workspace is archived.` to trigger archived-workspace recovery. It will migrate to `code` once the new contract is available.

Example additional field-level metadata alongside an existing validation error:

```json
{
  "fieldErrors": [
    {
      "field": "username",
      "code": "MIN_LENGTH",
      "messageKey": "validation.minLength",
      "messageParams": { "min": 3 }
    }
  ]
}
```

Requirements:

- Use stable codes for invalid credentials, expired sessions, permission denial, missing resources, archived workspaces, WIP limits, invalid transitions/dependencies, upload type/size rejection, conflicts, rate limits and delivery failures.
- Cover validation pipes as well as domain exceptions; provide field names and numeric constraints instead of only English text.
- Keep HTTP status codes, business rules and security behavior unchanged.
- Use generic authentication/recovery errors where required to avoid revealing whether an account exists.
- Never place passwords, access tokens, verification codes or raw sensitive input in error parameters.
- Send raw numeric parameters such as `min`, `maxBytes` or `retryAfterSeconds`. The frontend formats units, numbers and plural forms.
- Return a safe legacy `message` when no key is available. Unknown keys must not make the UI unusable.

The backend owns the code/key catalog; the frontend owns UI translations for those agreed keys. Supply examples and a list of parameter names and types for each key. Changing a key or its required parameters is an integration-contract change.

## 5. I18N-03 Translatable notifications

Extend the existing notification response additively:

```ts
messageKey?: string | null;
messageParams?: Record<string, string | number | boolean | null> | null;
```

Example response fragment for a newly generated assignment notification:

```json
{
  "type": "TASK_ASSIGNED",
  "message": "You were assigned to Release planning",
  "messageKey": "notifications.taskAssigned",
  "messageParams": { "taskTitle": "Release planning" }
}
```

Continue returning all existing identity, resource, payload, invitation-status and read-state fields. Do not replace or repurpose `payload` silently.

Requirements:

- Persist a stable key and allow-listed parameters when creating a new notification. Keep the existing English `message` as a legacy fallback.
- Cover assignment, watched comments/status changes, workspace invitations and their outcomes, friend requests and their outcomes, and direct-message notification types currently emitted by the application.
- Keep the same `type` values, categories, IDs, permissions, deduplication, pagination and read/unread behavior.
- Retain only context the recipient is authorized to receive. Handle deleted or unavailable resources with an agreed generic template when necessary.
- Do not store only a rendered Arabic/French sentence: a user must be able to switch languages and view a new structured notification in another language later.
- Do not parse old English sentences to invent missing metadata. Older records may return null/absent metadata and retain their existing message fallback.
- Do not translate a task title, username, workspace name or quoted user-written message inside the parameters.

A nullable schema extension or a documented compatible metadata representation can provide persistence. Agree the response shape above before the frontend depends on storage details. Do not introduce a new notification endpoint just for translations.

## 6. I18N-04 Transactional email localization

Provide reviewed `en`, `fr` and `ar` subject/body templates for email verification, password reset and two-factor authentication code delivery, including resend paths that currently send email. Include invitation emails only where that delivery feature is actually implemented.

Recipient-language resolution:

1. Use the recipient's saved account language when set.
2. For recipient-initiated authentication/recovery without a saved choice, use the supported request language.
3. Otherwise use English. Do not assume the inviter's language is the recipient's preference.

Apply localization to subjects, explanatory text, action labels and expiry descriptions. Keep codes, tokens, URLs, expiry instants, sender settings and recipient selection unchanged. Keep the selected email language consistent across a pending challenge and its resend behavior, and document how it is resolved at delivery time.

For Arabic HTML email, set Arabic language/right-to-left direction and keep codes, links and email addresses isolated left-to-right. Preserve a plain-text version. If the current delivery remains plain text, localize that version without requiring an HTML redesign.

Escape inserted names/content in HTML templates. Include the same anti-enumeration responses, rate limits and invalidation/expiry rules as the existing flows. Translation must not change the authentication protocol or expose a code in the API response.

## 7. I18N-05 Request language and realtime behavior

### Request language

Use the standard `Accept-Language` request header. Do not add locale query parameters to every route or add unrecognized body properties to authentication DTOs.

```http
Accept-Language: fr
```

The frontend will send its resolved language explicitly. For server presentation that needs request-language resolution, use the first supported preference in the header, honoring quality weights and excluding `q=0`; then use the authenticated account preference when available; then fall back to English. Normalize supported regional variants such as `ar-MA`, `fr-FR` and `en-GB` to `ar`, `fr` and `en`. Unsupported or malformed preferences must fall back safely rather than make an otherwise valid operation fail.

This does not authorize changing the legacy English error `message` field in phase one. Structured metadata is the primary UI contract. If localized server-rendered fallback text is later required, agree an additional `localizedMessage` field and its language indicator; keep the legacy field during migration. If responses then vary by language, handle `Content-Language` and language-aware caching correctly.

Do not persist a preference simply because a header was received. An explicit authorized profile PATCH is the persistence action. The email recipient rules in section 6 take precedence over the triggering actor's request language.

### Realtime and user-written data

Keep current socket namespaces, event names, join/read contracts and raw payload values. Do not broadcast one recipient's translated sentence to an entire workspace room.

Use stable event types and structured fields for frontend-rendered system text. Where system prose has no structured equivalent, agree translation metadata using the same key/parameter rules. Do not translate chat content, note content, filenames, custom column names, project names, GitHub commit text or audit identifiers.

Language changes must not require reconnecting a socket for client-side rendering, mutate existing messages, change API enum values, alter chronological ordering or change timestamps. Dates remain machine-readable in the existing format; locale-specific display belongs to the frontend.

## 8. Rollout and backward compatibility

1. Agree field names, codes, template keys, parameters, fallback rules and ownership with the frontend team.
2. Deploy additive migrations and profile support. Existing users remain `language: null` until an explicit choice is saved.
3. Deploy structured errors and notification metadata while retaining existing messages, event types and API behavior.
4. Deploy reviewed recipient-language email templates.
5. The frontend adopts the new fields and keeps fallbacks for older deployments and older notifications.

Do not rewrite historical notifications, change workflow statuses, translate database identifiers, or remove existing fields as part of this work. No machine-translation service is required for this scope.

## 9. Acceptance checklist

- [ ] A user can save each of `en`, `fr` and `ar`, and read it through all supported own-profile responses.
- [ ] The preference survives sign-out/sign-in and is available on a second device after profile loading.
- [ ] Omission preserves the preference; explicit null clears it; unsupported values are rejected.
- [ ] Profile authorization and existing theme/avatar/notification preference updates still work.
- [ ] Supported regional/weighted headers resolve predictably; unsupported, malformed and excluded preferences fall back safely.
- [ ] Domain and validation failures include agreed codes/keys/parameters without changing existing status codes or legacy message types.
- [ ] Existing archived-workspace recovery remains functional until the frontend switches to stable codes.
- [ ] A new structured notification renders in another UI language after switching; old records still have a readable fallback.
- [ ] Notification permissions, invitation actions, pagination, deduplication and unread counts are unchanged.
- [ ] Verification, reset and 2FA emails use the recipient-resolution rules in all three languages, including resends.
- [ ] Arabic email displays mixed-direction codes/links correctly; code validity and expiry are unchanged.
- [ ] Authentication/recovery responses do not reveal account existence or expose tokens/codes through metadata.
- [ ] Socket event names and user-written text are unchanged, including mixed Arabic/French/English content.
- [ ] English-only clients and clients that ignore the new fields continue working.
- [ ] Swagger/DTO documentation, migrations and representative REST/socket/email tests are delivered with the feature.

## 10. Requested response from the backend team

Please return the agreed contracts and key catalogs, relevant migration/implementation commits, representative success/error/event examples, test results and rollout order. Identify any unsupported notification/email type explicitly. Confirm whether cross-device preference synchronization is available through the existing profile response; a new live preference-update event is not required for phase one.

## Current source references

- [Profile update DTO](../../backend/src/modules/users/dto/update-profile.dto.ts)
- [Profile response DTO](../../backend/src/modules/users/dto/user-response.dto.ts)
- [User mapper](../../backend/src/modules/users/mappers/user.mapper.ts)
- [Profile controller](../../backend/src/modules/users/controllers/users.controller.ts)
- [Notification response](../../backend/src/modules/notifications/dto/notification-response.dto.ts)
- [Notification generation](../../backend/src/modules/notifications/notification-events.ts)
- [Notification controller](../../backend/src/modules/notifications/controllers/notifications.controller.ts)
- [Authentication email helper](../../backend/src/modules/auth/services/auth.service.ts)
- [Validation configuration](../../backend/src/main.ts)
- [Frontend error compatibility](../src/features/workspace/workspace-api.ts)

These references describe the reviewed baseline, not an already implemented multilingual API.
