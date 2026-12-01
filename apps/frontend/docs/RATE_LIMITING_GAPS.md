# Missing rate-limit protections

Repository audit: 26 November 2026. These are proposed additions, not implemented controls. Deployment/CDN protections were not audited.

| Priority | Missing protection                                                                                                                                                                 | Owner                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| High     | General API limits per authenticated user and anonymous IP, including short bursts.                                                                                                | Backend; proxy as an additional layer    |
| High     | Login/password-guessing limits combining account and IP counters, with temporary backoff. Include current-password verification endpoints.                                         | Backend                                  |
| High     | Registration, verification/2FA resend, password recovery, and invitation abuse limits: short-term limits plus longer-term quotas. Existing code cooldowns and attempt caps remain. | Backend                                  |
| High     | Workspace and direct-message send limits per user, with per-conversation/workspace budgets where appropriate.                                                                      | Backend HTTP message endpoints           |
| Medium   | Socket connection, reconnection, and subscription-event limits per IP/user, plus concurrent-connection caps.                                                                       | Backend gateways; optional proxy caps    |
| Medium   | Upload frequency, concurrent uploads, and total storage quotas per user/workspace. Existing 10 MiB file cap remains.                                                               | Backend                                  |
| Medium   | GitHub sync cooldown after completion and shared concurrency coordination across backend instances. Existing deduplication covers only simultaneous syncs within one process.      | Backend                                  |
| Medium   | Explicit maximum workspace/direct-message content length. This is a payload safeguard, not a frequency limit.                                                                      | Backend validation, mirrored in frontend |
| Medium   | Consistent HTTP 429 responses with Retry-After and a stable error code; equivalent retry information for rejected socket events.                                                   | Backend                                  |
| Medium   | Respect Retry-After, show a useful countdown, and back off background requests after 429/network/server failures. Do not automatically replay non-idempotent writes.               | Frontend                                 |
| Medium   | Deduplicate shared reads, stagger polling, avoid overlapping refreshes, and coordinate polling across tabs. Current 30-second timers are per reader, not a global request budget.  | Frontend                                 |

## Implementation requirements

- Enforce security limits on the server; disabled buttons and browser timers are UX safeguards only.
- Configure trusted-proxy/client-IP handling correctly. Share limiter counters across instances when scaling; do not rely only on process-local maps.
- Set budgets using measured normal traffic, accounting for polling, pagination, uploads, and users sharing an IP. Avoid permanent account lockouts.
- Record rejected requests without logging passwords, tokens, or verification codes.
- Verify bursts, sustained abuse, recovery after cooldown, multiple backend instances, and normal multi-tab usage. Confirm another user is not accidentally blocked.

References: [NestJS rate limiting](https://docs.nestjs.com/security/rate-limiting), [HTTP Retry-After](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Retry-After).
