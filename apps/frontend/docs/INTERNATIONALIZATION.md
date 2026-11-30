# Frontend internationalization

Supported languages: English (`en`), French (`fr`), Spanish (`es`). All use left-to-right layout. Arabic is not supported.

## UI copy

`src/shared/i18n/messages.ts`, `auth-messages.ts`, and `es-messages.ts` contain typed shell and authentication messages. `ui-messages.ts` contains the remaining interface copy, with French and Spanish values for each English source message.

Use `useLanguage().t()` for existing typed keys and `i18nText()` for UI messages. Use named placeholders for complete sentences with dynamic data. `i18nLabel()` is only for controlled display labels; retain canonical values for state, filtering, URLs, and API requests. Subscribe React components with `useLanguage()` so changing language updates them immediately.

Never translate user-written titles, workspace names, custom view names, messages, comments, note bodies, filenames, branch names, or commit messages. Do not translate shared Select options automatically: they may contain user names.

## Preferences and formatting

The shared locale store synchronizes React subscribers and browser tabs. Language selection is stored locally as `devup.language`; browser language and English are fallbacks. No unsupported language field is submitted to the backend. Cross-device preference persistence still requires the backend preference API previously requested from the backend team.

Use `getLocale()` or `useLanguage().formatDate/formatNumber` for displayed dates and numbers. Keep date-only calendar keys, reporting time zones, and API timestamps unchanged.

Native form validation uses localized messages. Known frontend failures are translated. Until the server provides stable error codes and structured notification payloads, unknown server errors use a localized recovery message and notifications use their translated type outside English. This avoids trying to translate arbitrary server or user prose; detailed localized server notifications require the backend handoff.

## Verification

- `npm run check:i18n`: language key parity, nonempty messages, placeholder parity, and static JSX copy coverage.
- `npm run check` and `npm run build`: frontend integration checks.
- `I18N_ONLY=1 node scripts/verify-migration.mjs`: language switching, refresh persistence, desktop/mobile, both themes, and unchanged API writes.
- `I18N_PAGES_ONLY=1 node scripts/verify-migration.mjs`: all twelve workspace pages in three languages and both themes using mock API fixtures.
- `ENTRY_FR_ONLY=1 node scripts/verify-entry-pages.mjs` and `ENTRY_LANGUAGE=es node scripts/verify-entry-pages.mjs`: translated authentication/onboarding flows.

The source guard covers static JSX copy. Review dynamic configuration labels and new server event types when adding features; automated string extraction cannot establish semantic completeness by itself.
