# Confirmed email change: backend handoff

## Current behavior (verified in this repository)

- `PATCH /api/users/:id` accepts `email`, checks uniqueness, immediately replaces the login email, and clears its verification state/code.
- `POST /api/auth/email-verification/request` sends a code to the current stored email. It accepts no new-email payload.
- `POST /api/auth/email-verification/confirm` accepts only `{ "code": "123456" }` and verifies the current email.
- There is no pending-email-change API. These endpoints cannot preserve the original address until ownership of a replacement is confirmed.

The frontend uses the existing API for a simplified flow in both profile views: enter a replacement address, review and explicitly confirm the immediate login-email change, PATCH the profile, then request/confirm verification of the newly stored address. A failed PATCH keeps the old email. A failed or abandoned verification leaves the new address active and unverified. This behavior was explicitly accepted as the current API-compatible implementation.

The pending-email contract below remains a future improvement: it is required to keep the original address active until ownership of the replacement is confirmed. Browser state cannot provide that guarantee.

## Proposed contract (not implemented endpoints)

All operations require authentication and are scoped to the authenticated user, never a supplied user ID.

1. `POST /api/auth/email-change/request` with `{ "newEmail": "new@example.com" }`.
   Validate/normalize the address, reject the unchanged address, and check uniqueness. Store a pending change independently of the active email and send a 6-digit code to the new address. Return `{ "challengeId": "opaque-id", "maskedEmail": "n***@example.com", "expiresAt": "ISO timestamp", "resendAvailableAt": "ISO timestamp" }`.
2. `POST /api/auth/email-change/confirm` with `{ "challengeId": "opaque-id", "code": "123456" }`.
   Validate ownership, expiry and attempt limits; atomically recheck uniqueness, replace the email, mark it verified, and invalidate the challenge. Return the complete updated profile, including `email` and `emailVerified`. Notify the old address after success.
3. `POST /api/auth/email-change/resend` with `{ "challengeId": "opaque-id" }`.
   Enforce server cooldown/limits; rotate the code and invalidate the previous one. Return updated expiry/cooldown timestamps.
4. `DELETE /api/auth/email-change/:challengeId` cancels only this user's pending change. Return 204. The active email remains unchanged.

Use stable machine-readable error codes for invalid/expired codes, exhausted attempts, conflicts and rate limits. Use 429 with `Retry-After` for rate limits. Store code hashes, never plaintext; bind codes to account, target address and challenge; never return/log codes. Limit requests/resends/confirmation attempts per account and IP. Agree on recent-authentication requirements and session handling for an email change before shipping.

## Frontend behavior after backend delivery

Use one shared email-change component in Profile settings and the workspace-selector profile dialog. Enter a new email, request a challenge, then show the existing OTP input, masked address, resend countdown and cancel. Keep the active profile/email unchanged during the challenge. Only use the confirmed profile response to update both displays. Keep entered data on recoverable errors; support EN/FR/ES, keyboard navigation, mobile and light/dark mode. Never expose this as an immediately saved email field.

## Acceptance checks

- Request, resend, cancellation, wrong/expired codes and exhausted attempts never modify the active email.
- Another account cannot confirm/cancel the challenge; old or superseded codes fail.
- Concurrent ownership of the same address is rejected atomically at confirmation.
- Successful confirmation changes the login email and verified status together, invalidates the challenge and notifies the old address.
- Rate limiting and mail-delivery failures have usable, consistent errors.
- Existing 2FA, password reset and sessions remain consistent with the documented session policy.
