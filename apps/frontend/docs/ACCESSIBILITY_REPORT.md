# Accessibility implementation and evaluation report

Date: 2026-11-29. Target: WCAG 2.1 Level AA. Repository branch: `frontend`. Changes are limited to `apps/frontend`; backend source and API payloads are unchanged.

## Result and scope

The six implementation/evaluation groups have been delivered with separate commits. This is **not a declaration of complete WCAG conformance**. The machine-readable 50-row historical criterion inventory distinguishes verified, partial, not-applicable and obsolete items. Partial means evidence exists but the entire criterion across every applicable process has not been established. A clean axe run must never be used to mark every criterion passed.

Coverage includes nine entry/landing routes, twelve workspace pages, shared menus/select/search, task/invitation dialogs, note/project editors, file delete confirmation, People and eight settings sections. Matrix views cover English/French/Spanish, light/dark, desktop at 1440 and mobile at 320 CSS pixels. Fixtures isolate API writes from real accounts.

## Reproduce

Run from `apps/frontend` using Node 22 or a compatible supported version:

```sh
npm ci
npx playwright install chromium
npm run check
npm run verify:a11y          # quick matrix plus shared/workflow/display/tree checks
npm run verify:a11y:full     # three-language, two-theme, two-width matrix
```

The browser command builds before testing, starts an isolated Vite preview on port 5194, and stops it when done. Set `CHROMIUM_PATH` for an existing Chromium installation. `DEVUP_APP_URL` may target another frontend; API requests are still intercepted by fixtures. Do not use these test fixtures to assess server-side security or live data accuracy.

Evidence is saved under `/tmp/devup-a11y/`: per-page axe violations and incomplete checks, visual stress geometry, screenshots, accessibility-tree snapshots, and `regression-summary.json` with versions, commands and results. Ordinary `npm run check` includes the criterion inventory/keyboard-order guard; browser suites are explicit commands for CI.

## Recorded regression result

The full regression command completed successfully: **285 axe scans, zero automated A/AA rule violations** (108 entry views, 144 workspace views, 6 shared-control states, 27 workflow/settings states). Axe 4.14.1 and Playwright 1.65.1 were used with Chromium. All display-mode, pause/persistence, tree and keyboard assertions passed. `docs/accessibility-results.json` preserves a compact run record.

`npm run check` and the existing mocked workspace functional suite passed. Both French and Spanish authentication suites passed 36 theme/viewport views each, plus login/2FA, registration, native validation, avatar saving, verification errors, language switching and recovery with unchanged API payloads. The sampled primary-button foreground contrast minimum was 4.89:1 in light mode hover and 5.09:1 in dark mode hover.

## Evidence categories

- Automated: axe WCAG 2 A/AA and 2.1 A/AA rules without disabled rules or node exclusions. Incomplete results remain in raw artifacts for review.
- Keyboard: skip link, dialog Tab containment, Escape/focus return, custom select/menu behavior and existing complete-flow regressions.
- Visual: text-spacing override, synthetic 2× font stress and 320 CSS-pixel outer reflow; gradient button contrast at rest/hover/focus including interpolated colors; forced colors and reduced motion; sampled screenshots inspected. Geometry candidates are diagnostics and are not proof that all content remains usable.
- Assistive: Chromium tree snapshots validate names, table headers, descriptions, chart values and log attributes; failed-save feedback persists until dismissed. Tree exposure is not real speech output.
- User reported: five-step Windows Narrator navigation/dialog/People smoke test passed. Real 200%/400% zoom passed on Home, Settings and Login. Browser/reader versions and exact utterances were not supplied.

## Remaining validation before an unqualified AA claim

1. Complete manual reading/keyboard/error/editor/chart journeys across applicable states and review every partial criterion in `scripts/a11y/wcag21-aa.json`.
2. Review axe incomplete results, transparency/gradient contrast, non-text chart/control contrast, and diagnostic clipping candidates; sampled button measurements do not establish all visual contrast.
3. Broaden real assistive-platform testing: Narrator full workflows, NVDA with Firefox/Chromium and VoiceOver with Safari where supported. No NVDA/VoiceOver pass is claimed here.
4. Verify backend-dependent expiry/recovery, session timing and irreversible data policies in the complete product; frontend fixtures do not establish these outcomes.
5. Evaluate user-authored/third-party content and reassess media applicability if players or live audio/video are introduced.

No changes were pushed as part of this pass. Existing unrelated backend-request documentation edits were left outside these commits.
