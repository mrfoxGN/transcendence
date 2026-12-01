# Language rollout — step 1

Implemented languages: English (en), French (fr), and Spanish (es). Arabic was removed from scope on 26 November 2026.

## Foundation

- `src/shared/i18n/messages.ts` owns stable, typed UI keys. French and Spanish must provide every English key.
- `LanguageProvider.tsx` owns the active language, document language/direction, interpolation, and Intl date/number formatting helpers. No translation dependency is required for this initial scope.
- `LanguageSelector.tsx` reuses the shared Select. Language names appear in their own languages.
- Resolution currently uses the explicit browser-local choice (`devup.language`), then supported browser languages, then English. Selection updates immediately and survives refresh; storage failures do not prevent switching.
- Selection is a browser preference, not an account preference. Do not submit language in profile PATCH requests until the backend handoff is deployed. Then integrate the saved account language as the highest-priority source, with an account-scoped startup cache.

## Translated surfaces

Workspace navigation, standard page titles/breadcrumbs, history controls, command search, workspace switcher, and account menu. The selector is available in the account menu, personal Appearance settings, and entry appearance controls.

All supported languages use LTR layouts. Previously stored Arabic selections are unsupported and fall back to a supported browser language or English. Existing workspace feature bodies and the workspace picker retain English until translated in subsequent steps.

## Step 2 — authentication and onboarding

Login, registration, 2FA, email verification, password recovery/reset, avatar selection and onboarding are translated into English, French, and Spanish. Shared OTP, resend-code, verification badges and entry theme controls use the same dictionaries. Native form validation is localized. Small headers keep both language and theme controls reachable.

`auth-messages.ts` owns authentication keys. Frontend error/status state stores stable keys, resolved through `message()` at render time so switching language preserves inputs and updates local messages. Technical inputs and API field names are unchanged. French uses contextual local fallback messages for unstructured backend errors; it does not translate by matching English backend sentences.

Verification: `ENTRY_FR_ONLY=1 node scripts/verify-entry-pages.mjs` exercises French views and interactions; the default script retains the English regression suite.

## Next steps

1. Translate the workspace picker and invitation/join flows, then workspace feature pages.
2. Translate workspace pages one at a time, removing their temporary English/LTR scope only when ready. Localize visible controls, loading/empty/error states, labels and accessibility text together.
3. Apply the shared Intl helpers while retaining workspace reporting time zones and date-only semantics.
4. Integrate account persistence, structured errors/notifications, and localized emails after backend delivery. Never translate errors by replacing fragments of English server prose.

Keep API enums, stored filter values, URLs, SHAs, email addresses, project names, notes, and chat text unchanged. Isolate technical/user content where mixed text needs it. Mirror directional navigation arrows, not arbitrary icons or charts.

Verification: `I18N_ONLY=1 npm run verify:migration` checks language selection, reload persistence, command search, LTR placement and unsupported-language fallback, overflow, both themes, and no unsupported backend writes. Continue existing English entry and workspace regression checks.

Spanish uses the same browser-local preference and API contracts. Run `ENTRY_LANGUAGE=es node scripts/verify-entry-pages.mjs` for Spanish auth coverage. The backend team should support `en`, `fr`, and `es` when language persistence is implemented.
