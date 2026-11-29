# Accessibility evaluation: WCAG 2.1 AA

## Scope and claim

This is an evaluation record, not a declaration of full conformance. The target is the complete DevUP frontend: landing/legal pages, authentication and recovery, onboarding, workspace selection, the shell, twelve workspace pages, dialogs, menus, editor controls, charts, and People. Cover English, French, Spanish, light/dark, desktop/mobile, and loading/empty/error/confirmation states.

All applicable Level A and AA criteria must have evidence. A clean automated scan is necessary but insufficient. Pending manual or assistive-technology checks remain pending. Backend files, environment settings, and user data are outside the implementation changes; a backend-dependent accessibility issue must still be recorded, not excluded from a workflow claim.

## Six delivery groups

1. Criteria inventory and evidence plan.
2. Shared controls: semantics, labels, focus, keyboard, errors, announcements.
3. Complete workflows and alternate ways to operate visual controls.
4. Visual access: contrast, resize/reflow, spacing, hover/focus, reduced motion and forced colors.
5. Assistive technology evaluation and documented manual test results.
6. Repeatable regression checks and final evidence report.

Each group has its own commit. Completion of a delivery group does not mean every WCAG criterion passes.

## Criterion inventory

The machine-readable checklist is `scripts/a11y/wcag21-aa.json`. It retains the historical 4.1.1 identifier explicitly; its obsolete status must not be confused with a newly tested requirement. Every row starts pending and must link to a test, observation, or reasoned applicability decision before its status changes.

Sources: [WCAG 2.1 recommendation](https://www.w3.org/TR/WCAG21/), [W3C evaluation guidance](https://www.w3.org/WAI/test-evaluate/), [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing).

## Verification plan

- Automated axe scans with WCAG 2 A/AA and WCAG 2.1 A/AA tags, full pages and open overlays. Save violations and incomplete results; never silently exclude failing elements or disable a rule just to make a scan pass.
- Keyboard: skip navigation, logical order, visible focus, tabs and custom selects, dialogs/drawers and return focus, no traps, board movement, rich editor, charts and data alternatives, search, notifications, and destructive confirmations.
- Workflows: login/2FA/recovery, avatar/email onboarding, workspace selection, task/project/note CRUD, file actions, Chat/replies/search, friendships, settings, analytics filters/drill-down, activity/audit.
- Visual: 320 CSS-pixel reflow, landscape, 200% text resize, 400% browser zoom where available, WCAG text-spacing overrides, controls and statuses without color, gradients in both themes, reduced motion, hover content, forced colors.
- Assistive technology: real NVDA with Firefox/Chrome and VoiceOver with Safari where available. Windows Narrator is an additional supported test option, not a substitute for falsely reporting those combinations. Record browser, reader, version, route, action, expected/observed speech, and date. Accessibility-tree inspection is recorded separately from actual speech testing.

## Initial evidence and limitations

Existing browser suites cover several keyboard controls, focus return, chart tooltips/data tables, reduced motion, and sampled contrast. They do not establish full conformance. No axe integration was installed at the start of this pass. Windows Narrator is available; NVDA was not found in its standard installation paths. macOS/VoiceOver is not available in this environment.

Use mock API fixtures for write workflows so evaluation does not alter a user's real workspace. Production UI reads can supplement fixture tests. Human review must also consider user-authored content and third-party previews.

## Manual test record template

| Date / platform / reader | Workflow and actions                                         | Expected announcements / operation                                 | Observation       | Result / evidence |
| ------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------ | ----------------- | ----------------- |
| Pending                  | Complete each critical journey using the reader and keyboard | Names, roles, state changes, errors and updates are understandable | Not yet performed | Pending           |

## Group 2 evidence

Shared-control verification in Chromium with mocked APIs: Files base page, profile popover, workspace popover, command dialog, custom Select popover, and native file-details dialog have zero axe A/AA violations in the targeted run. Keyboard assertions verify the first-focus skip link reaches main and file-dialog Escape restores the originating item. Shared native dialogs now exclude hidden/non-tabbable controls from their boundary trap, restore eligible focus, and localize their close names. This is targeted evidence, not a pass for all pages or real spoken output.

The user reported that the supplied five-step Windows Narrator walkthrough works (see group 5). This is a user-reported smoke test; reader/browser versions and individual spoken phrases were not supplied.

## Group 3 evidence

The workflow run covers twelve workspace pages, task creation/detail, note editor, project editor, invitation form, delete confirmation, People, and eight settings sections. No non-contrast axe violations remain in that targeted Chromium run. Two sampled mint-badge contrast failures are recorded for group 4. Task/invitation creation now uses the shared native modal (including a 16-step real Tab containment check); note titles provide the single keyboard opening action, chart legends expose their visible labels and descriptive values, Chat announces additions without reading initial/older history, and page navigation moves focus to the named main landmark.

The existing mocked workspace functional suite passed (Notes, task workflow/transition DTOs, multipart upload, Files, GitHub flows). The French authentication/onboarding suite passed 36 viewport/theme views plus login/2FA, registration, native validation, avatar, verification-error, recovery, language-switch and unchanged-payload checks. Initial entry axe scans cover landing and eight entry routes; landing animation contrast is tracked for group 4. These results do not replace real reader speech testing.

## Group 4 evidence

The workspace matrix completed 144 axe scans (12 pages × 3 languages × 2 themes × 2 widths) with zero automated A/AA violations. Visual stress checks apply WCAG text spacing and synthetic 2× text sizes, and check outer reflow at 320 CSS pixels. These are not observations of real browser zoom. The landing heading, mobile navigation/footer, Chat heading, recent-file text, analytics summaries, and translated recovery controls were corrected for the tested stress conditions. The final regression command reruns entry pages after those fixes.

Primary gradient buttons were tested at rest, hover and keyboard focus in both themes, including interpolated stop colors: sampled foreground contrast meets 4.5:1. Windows forced-colors and reduced-motion emulation passed, including visible keyboard focus. Board screenshots in normal/forced colors and Settings at 844×390 landscape were visually inspected. The landing pause control stops CSS/board demo animation, persists across reloads, and respects device reduced motion. Animation contrast, the mint status color, dark workspace monograms and control boundaries were strengthened without replacing the design.

Artifacts are written to `/tmp/devup-a11y/`: page-level axe findings (including incomplete results), `*-visual.json`, `*-display.json`, and screenshots. Automated contrast does not prove every translucent/gradient state; outstanding human review is retained in the criterion matrix and final report.

## Group 5: assistive technology evidence

On 2026-11-29 the user replied “yes it is working” to the five-step Windows Narrator walkthrough: skip navigation, control names/expanded states, keyboard menu dismissal and return focus, task details announcement/return focus, and Chat → People tabs/search. Record this as **user-reported pass for that smoke test**, not an independent NVDA/VoiceOver test or a complete speech review. Exact reader/browser versions were not provided.

`A11Y_ONLY=1 A11Y_AT=1 node scripts/verify-migration.mjs` checks Chromium accessibility-tree output separately: table headers on desktop/mobile, named file dialog and return focus, existing help-description references, labeled chart values, Chat log announcement attributes, and preference-save failure persistence/dismissal. It saves `.aria.yml` snapshots and a summary under `/tmp/devup-a11y/assistive/`. These inspect names/roles/state exposure, not actual spoken output.

Global feedback now uses a stable polite atomic live region and remains available until dismissed, including errors that previously disappeared after 2.8 seconds. Authentication/recovery functional tests exercise inline error/status feedback with mock APIs. Broader real screen-reader error/editor/chart workflows, NVDA/Firefox and VoiceOver/Safari remain unverified in this environment.

### User-reported browser zoom check

On 2026-11-29 the user answered “Works at both zoom levels” for Home, Settings and Login at 200% and 400% real browser zoom, including readable content and reachable controls without overlap/cutoff. Browser/version was not supplied. This supplements the automated 320 CSS-pixel and synthetic text tests; it does not extend the manual result to every page or state.

## Group 6: regression prevention and final record

Run `npm run check:a11y` for the static criterion/keyboard-order guard, `npm run verify:a11y` for the quick browser suite, and `npm run verify:a11y:full` for the full three-language matrix. The runner builds before scanning and owns an isolated preview server, preventing stale-dist scans. Ordinary `npm run check` includes the static guard.

The full run completed 285 scans with zero automated A/AA violations, plus keyboard, display-mode, pause and accessibility-tree assertions. Type/format/style/i18n checks and existing mocked workspace/French/Spanish entry regressions passed. See `ACCESSIBILITY_REPORT.md`, `accessibility-results.json`, and the criterion inventory for reproducible evidence and the remaining validation needed before an unqualified AA claim.

## Responsive landing follow-up (2026-11-29)

The responsive refinement replaces the pause/resume control and unattended tours with visitor-controlled board/GitHub examples and finite decorative motion. The former fictional review carousel and conceptual diff panel are removed. Device reduced motion still applies. Route JavaScript is deferred while feature CSS is centralized ahead of approved overrides.

The updated 285-scan browser suite passed, as did the dedicated responsive/language checks. See `RESPONSIVE_REFINEMENT.md` for the replacement interactions, performance measurements and device-test limitations. `A11Y_ROUTES=/` can target the landing route when a late visual correction requires a focused repeat.
