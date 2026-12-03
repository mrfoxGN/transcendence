# Shared notification feedback

Messages, incoming friend requests, errors, warnings and successes use one card centered at the top of the viewport. Status changes the icon, accent and subtle glow; the placement, spacing, close control and interaction remain consistent in light and dark themes.

## Behaviour

- Messages expire after 3 seconds, incoming requests after 5 seconds, successes after 2.5 seconds, warnings after 4 seconds, and errors after 4.5 seconds. Hover, keyboard focus, hidden tabs and pending actions pause the timer.
- Field validation and persistent inline errors remain next to the relevant form; operational feedback is also announced by the shared live region.
- One card is visible at a time. Every new notice replaces the previous popup regardless of kind; there is no backlog to replay. Same-thread burst updates preserve focus and reset the countdown. Popup replacement does not delete notification history or mark messages as read.
- Incoming requests offer Accept and Decline using the existing friendship endpoints. Opening the card goes to Chat → People → Received. Requests remain available there after a toast expires.
- Cards move into an open native dialog or profile/notification popover so they remain reachable above its backdrop. Errors use an assertive live region; other feedback is polite. Reduced motion and forced colors are supported.

## Delivery and backend boundary

There is no friendship delivery event in the current backend. The shell checks GET `/api/friendships/requests` every 30 seconds while visible and online, plus focus/reconnect/local friendship writes. Background failures are quiet, retry with exponential backoff, and honor HTTP 429 Retry-After. Existing pending requests form the first baseline rather than generating an arrival flood. Account-scoped sessionStorage prevents repeated notices on reload in the same tab.

These are in-app notifications, not operating-system push notifications or persisted notification records. No backend endpoint, payload or database changes are required. Cross-device preferences, reliable offline delivery and immediate friendship events require backend support.

## Maintaining it

`src/shared/notifications/ToastProvider.tsx` owns latest-only popup state and the operation-feedback bridge. `ToastViewport.tsx` owns presentation, timers and accessible announcements. `useFriendRequestNotices.ts` adapts existing friendship APIs. `MessageToast.tsx` adapts existing message events.

Use `useToasts().notify({ kind, message, ... })` for explicit actions, or `useFeedbackToast(error)` for an existing operation state. Use a stable ID plus a changing version for updates. Clear a resolved operation using `dismiss(id, false)`. Do not move field validation into a toast or emit global errors on every background retry.

## Verification

Run `npm run verify:notifications` with a Playwright Chromium installation (or CHROMIUM_PATH). The runner builds fresh output, starts an isolated preview, and checks request delivery/actions, session deduplication, latest-only replacement, inbox preservation, retries, timer pause, keyboard focus, modal/mobile layouts and automated accessibility. API responses and Socket.IO events are fixtures; this does not replace real screen-reader or multi-user production testing.
