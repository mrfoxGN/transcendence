# Language rollout — step 1

Implemented languages: English (en), French (fr), Modern Standard Arabic (ar).

## Foundation

- `src/shared/i18n/messages.ts` owns stable, typed UI keys. French and Arabic must provide every English key.
- `LanguageProvider.tsx` owns the active language, document language/direction, interpolation, and Intl date/number formatting helpers. No translation dependency is required for this initial scope.
- `LanguageSelector.tsx` reuses the shared Select. Language names appear in their own languages.
- Resolution currently uses the explicit browser-local choice (`devup.language`), then supported browser languages, then English. Selection updates immediately and survives refresh; storage failures do not prevent switching.
- Selection is a browser preference, not an account preference. Do not submit language in profile PATCH requests until the backend handoff is deployed. Then integrate the saved account language as the highest-priority source, with an account-scoped startup cache.

## Translated surfaces

Workspace navigation, standard page titles/breadcrumbs, history controls, command search, workspace switcher, and account menu. The selector is available in the account menu, personal Appearance settings, and entry appearance controls.

Arabic mirrors the shell and mobile navigation drawer. Existing feature bodies explicitly retain English/LTR during this staged rollout; page titles have their own translated language/direction. Entry forms remain English/LTR. The selector itself uses the selected language. Arabic uses system fonts with Arabic coverage; a bundled Arabic family can be evaluated during page localization.

## Next steps

1. Translate authentication/onboarding forms and recovery states; adapt their RTL layouts.
2. Translate workspace pages one at a time, removing their temporary English/LTR scope only when ready. Localize visible controls, loading/empty/error states, labels and accessibility text together.
3. Apply the shared Intl helpers while retaining workspace reporting time zones and date-only semantics.
4. Integrate account persistence, structured errors/notifications, and localized emails after backend delivery. Never translate errors by replacing fragments of English server prose.

Keep API enums, stored filter values, URLs, SHAs, email addresses, project names, notes, and chat text unchanged. Isolate technical/user content where mixed text needs it. Mirror directional navigation arrows, not arbitrary icons or charts. Arabic plural forms require dedicated translation forms when count-sensitive messages are added; the current shell count label avoids grammatical inflection.

Verification: `I18N_ONLY=1 npm run verify:migration` checks language selection, reload persistence, command search, mobile RTL placement, overflow, both themes, and no unsupported backend writes. Continue existing English entry and workspace regression checks.
