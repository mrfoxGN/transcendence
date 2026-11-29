# Landing and mobile/tablet refinements

Implemented on 2026-11-29 in the frontend only. No backend endpoints or DTOs changed.

## Landing

- Restored visible word spacing in animated headings while retaining wrapping and translations.
- Replaced the image-based hero with responsive HTML previews for tasks, chat and commits. Labels use English/French/Spanish catalogs. Large hero/portrait PNGs are no longer requested by the landing page.
- Added a compact native mobile navigation disclosure and a language selector in the footer.
- Replaced the oversized automatic board tour with a compact visitor-controlled task-stage example. Product previews share one selected panel; GitHub steps change only on selection.
- Removed the stop/resume animation control, fictional reviews, unsupported tool-logo strip and conceptual diff step. Device reduced motion remains supported; automatic decorative animation is finite. This supersedes the previous accessibility report's pause-button approach.
- Deferred authentication, workspace and editor route code. All feature CSS is loaded before approved global refinements through `src/feature-styles.css`; the style guard protects this order. Loading uses the cached theme, and failed route downloads offer recovery.

The English 390px landing capture decreased from about 7,780px to about 4,470px. Its measured JavaScript decreased from about 1.1MB to about 413KB, and the previous 1.28MB hero plus 1.50MB avatar-sheet requests disappeared. These are local resource/geometry measurements, not a claim about real-world network timings or Core Web Vitals.

## Workspace

- Phones initially use a grouped Board list with stage selection. Board view remains selectable; tablets retain the horizontal board. Moving a task uses the existing transition endpoint and position dialog.
- Files and Activity keep primary content visible and move secondary filters to a shared native modal drawer on phones. Choices survive closing and resizing. Recent files remain independent of the category filter.
- Phone Analytics offers completion/priority, due dates/workload, or all charts. Tablets retain the multi-column layout. All chart drill-down actions remain available.
- GitHub tabs wrap so every section is reachable; pin/edit/delete/move controls have larger touch areas.
- Home summaries and project/note cards use less minimum height.
- Chat follows the visual viewport and safe-area inset. A shortened viewport is tested; physical iOS/Android keyboard behavior still merits a device smoke test.

## Verification

```sh
npm run check
npm run verify:responsive
npm run verify:a11y:full
```

The responsive runner builds first and owns a preview on port 5195, then tests fifteen landing language/viewport combinations, account-themed loading, failed chunk recovery, responsive Board movement, filter drawers, date validation, chart selection, shortened Chat layout, and 24 workspace phone/tablet captures. It uses mocked APIs for write flows. Screenshots and summaries are saved under `/tmp/devup-responsive/`.

The accessibility run covers 285 base-page/overlay scans plus keyboard, display-mode and accessibility-tree checks. Existing workspace functional regressions cover Notes, transitions, upload/Files and GitHub. Passing automation does not replace full manual assistive-device testing.
