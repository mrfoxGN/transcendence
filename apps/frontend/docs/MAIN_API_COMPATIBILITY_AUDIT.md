# Compatibility audit after merging main

Baseline: frontend merge `e3431f4`, incorporating remote main `6a877a7`.
Scope: source-level comparison of frontend requests and the current backend controllers, DTOs, and services. No application behavior or backend files were changed. This is not a live end-to-end API certification.

## File renaming: resolved in frontend

### File renaming

Before this update, the frontend showed Rename file, opened a rename form, and sent `PATCH /api/workspaces/:workspaceId/files/:fileId` from `src/features/workspace/pages/FilesPage.tsx`.

The backend FilesController no longer declares this route. A rename service method remains, but a service method is not an accessible HTTP endpoint. That UI action would receive an HTTP error with this backend. The frontend now removes the action, form, request handler, callback, and unused styling.

The mock route in `scripts/verify-migration.mjs` now returns 404 for file PATCH requests, and models DELETE by removing the file and returning 204. File-action checks cover upload/download/delete and the absence of rename UI/PATCH requests across three languages, two themes, and desktop/mobile.

Completed first implementation step: remove the unsupported Rename action/form/request and its unused callbacks, keep upload/download/delete, and make the test fixture reject file PATCH requests. Restore rename only when an endpoint is available again. Do not simulate persistence in browser storage.

## Compatible contracts reviewed

| Flow                            | Current contract and frontend behavior                                                                                                                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File upload                     | Multipart POST with field `file`, bearer authentication, 10 MiB maximum. The controller no longer imposes its previous image-only validation. The frontend upload helper matches this contract.            |
| File listing                    | GET with `page` and `limit` (maximum 100), returning an array. The frontend collects metadata in pages and applies filename/type/uploader filters and sorting locally.                                     |
| File access                     | GET metadata, GET download, and DELETE remain exposed. Existing frontend calls use these routes.                                                                                                           |
| Invitations                     | POST accepts exactly one of invitedUserId, invitedEmail, or invitedUsername and resolves an existing DevUP account. The frontend sends email or username and uses the new registered-user success message. |
| Invitation decisions            | PATCH accept/reject/cancel routes remain. The frontend notification and Team actions use these routes.                                                                                                     |
| Removed link invitations        | Main removed redeem/resend endpoints, invitePath, and JoinWorkspace. The merged frontend no longer contains the join page or calls to those invitation endpoints.                                          |
| Notes                           | Update DTO still supports optional title, content, and pinned. No new frontend-breaking field change was identified in the incoming notes changes.                                                         |
| Activity                        | Existing array and paginated responses remain; paginated results expose items and hasNext. Categories, actor/date filters, resource states, and actor/subject names remain supported.                      |
| Projects and workspace settings | No new request/response mismatch was identified in this audit; much of the incoming diff is restructuring and formatting.                                                                                  |

The internal frontend state name `delivery` now represents the created invitation; it does not imply email delivery or a returned invitation link. Renaming this state can be a later cleanup.

## Friendships: frontend integration added

All endpoints require bearer authentication:

| Method | Path after /api                        | Purpose                                     |
| ------ | -------------------------------------- | ------------------------------------------- |
| POST   | friendships/requests/:userId           | Send a request                              |
| GET    | friendships/requests                   | List incoming and outgoing pending requests |
| POST   | friendships/requests/:requestId/accept | Accept an incoming request                  |
| POST   | friendships/requests/:requestId/reject | Reject an incoming request                  |
| DELETE | friendships/requests/:requestId        | Cancel an outgoing request                  |
| GET    | friendships                            | List accepted friendships                   |
| DELETE | friendships/:userId                    | Remove a friend                             |

Responses contain id, otherUser (id, username, avatarUrl), requestedById, status, requestedAt, and respondedAt. Use requestedById to distinguish incoming/outgoing requests; only the recipient can accept/reject and only the requester can cancel a pending request.

Chat now includes a People drawer backed by these APIs: account-wide friends and incoming/outgoing requests, workspace-member discovery, supported actions, and direct-message creation. There is no global user search because the backend exposes no directory/search endpoint. The new service does not create notifications or emit realtime events. Labels alone do not mean friendship notifications are implemented. The frontend refreshes after actions and polls every 30 seconds while People is open and the document is visible, with focus/online recovery; realtime notification delivery would require additional backend support.

## Suggested implementation order

1. Remove unsupported file rename and correct the mock API contract. Commit and verify file upload/download/delete in all languages.
2. Verify invitation creation for an existing account, unknown-account feedback, pending invitations, recipient accept/reject, owner revoke, and refresh behavior. Keep the removed email-link flow absent. Commit any necessary frontend fixes.
3. Completed: add a typed friendships client and request/friend list state with incoming/outgoing distinctions.
4. Completed: build the friendship UI using the existing design system, three languages, loading/empty/error states, and permission-aware actions. Commit each coherent step.
5. Verify against a running backend with dedicated test accounts. Document any remaining backend requirements rather than inventing local persistence or notification delivery.

Language preference persistence across devices and structured localized notification/error payloads were not added by this main update; the existing backend handoff documents still apply.
