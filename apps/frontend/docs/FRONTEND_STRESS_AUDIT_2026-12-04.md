# Frontend stress test and audit — 4 December 2026

## Outcome

The frontend stayed functional in all 14 primary stress scenarios and three extended scenarios, including delayed responses, a chat outage, 120 SPA navigations, rapid navigation, and fast typing. Large datasets nevertheless cause substantial main-thread blocking. The automated accessibility scan also found a genuine member-profile label regression.

Priorities are: reduce mounted list/card counts and typing work; correct profile-button accessible names; coalesce chat read receipts; improve metadata collection; and reduce startup bundle weight.

This audit did not change application behavior, backend source, database data, or running containers. Added files are test instrumentation and this report/evidence.

## Scope and reproducibility

- Audited source: `c3721816366210fcbbc3c76a89aa6367a4111416`, branch `frontend`, including the newly merged main changes. Unrelated edits to `SettingsPage.tsx` and `SettingsVisuals.tsx` appeared after this build; they were left untouched and are not covered by this audit.
- Fresh `npm run build`, served by Vite preview at `http://127.0.0.1:5182`; the deployed Docker frontend was not used as a substitute for the current build.
- Chromium `158.0.8127.18`, Playwright `1.65.1`, Node `22.23.2`, Linux/WSL. Reported CPU: Intel Core i5-8350U at 1.70 GHz, eight logical processors, 7.4 GiB memory.
- Real production components and hooks, with isolated synthetic REST responses and Socket.IO event packets. No workspace records were created or edited in the real backend.
- CPU rate is normal unless a scenario explicitly uses Chrome's 4× CPU throttle. API delay is zero unless stated; injected delay is per API response, not a mobile bandwidth simulation.
- Reduced motion was enabled for timing consistency. Physical phones, Firefox/Safari, real network throughput, CDN behavior, many simultaneous users, and backend capacity are outside this test.
- Timings include browser automation and local scheduling. They are observations on this machine, not field INP, a Core Web Vitals certification, or production service-level guarantees. `elapsedMs` in the raw data also includes profiling/forced-GC overhead and should not be treated as a page-load metric.

Raw measurements: [frontend-stress-results-2026-12-04.json](frontend-stress-results-2026-12-04.json).

## Measured results

| Scenario                                          | Observed result                                                                                             | Functional result                                        |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Backlog, 100 tasks                                | Ready in 1.26 s; 3,722 DOM nodes; 6.98 MiB JS heap after GC                                                 | Passed                                                   |
| Backlog, 1,000 tasks                              | Ready in 5.02 s; 29,822 nodes; 21.73 MiB heap                                                               | Passed, visibly heavy                                    |
| Backlog, 3,000 tasks                              | Ready in 12.37 s; 87,822 nodes; 57.50 MiB heap; 1.90 s longest main-thread task                             | Passed, significant blocking                             |
| Backlog, 1,000 tasks, 4× CPU throttle             | 8.17 s longest main-thread task                                                                             | Passed, severe blocking under throttle                   |
| Board, 1,000 supplied tasks                       | 857 board cards, 46,354 nodes; 6.09 s longest main-thread task                                              | Passed, significant blocking                             |
| Members, 1,000 people                             | 35,577 nodes; search result in 1.05 s; 3.28 s longest main-thread task                                      | Passed, significant blocking                             |
| Projects, 300 projects                            | 22,031 nodes; 1.42 s longest main-thread task                                                               | Passed, heavy rendering                                  |
| Files, 2,000 metadata records, 150 ms/API delay   | Open plus finding the last file: 6.29 s; 22 file-list GETs observed                                         | Passed                                                   |
| Notes, 500 records, 150 ms/API delay              | Open plus finding the last note: 2.64 s                                                                     | Passed                                                   |
| Chat, 300 retained history messages               | All history loaded and remained usable                                                                      | Passed                                                   |
| Chat, 200 unique events plus 40 duplicates        | Exactly 500 messages after the burst, with no duplicate messages; 200 mark-read requests                    | Passed, request amplification                            |
| Chat background 503 and recovery                  | All 500 messages stayed visible; recovery removed the warning                                               | Passed                                                   |
| Mobile members with a 252-character unbroken name | No document-width overflow at 375 px                                                                        | Passed                                                   |
| 24 SPA navigations                                | Heap 5.99 → 8.46 MiB; final sampled DOM count stayed at 1,881                                               | Passed                                                   |
| 120 SPA navigations                               | Heap 6.13 → 9.14 MiB; all 20 cycle samples had 1,881 nodes and two documents                                | Passed; longer soak still needed to rule out small leaks |
| Fast typing in a 1,000-task backlog               | Complete 16-character query preserved; isolated confirmation took 5.88 s to type and reach the final result | Passed, poor interaction latency                         |
| 24 rapid navigations with 500 ms/API delay        | Final Home view won; no browser exceptions or stale final route                                             | Passed                                                   |

The projects/files/notes measurements also retained a 1,000-task workspace fixture. The chat and navigation cases used 100 tasks. File and note tables remain paginated in the UI; supplied metadata counts do not mean every document card was mounted. Backlog, members, projects, and board results are actual rendered DOM measurements.

The unthrottled primary measurements ran without another audit browser suite. The additional soak/interaction run overlapped functional checking; fast typing was therefore confirmed in a separate, isolated run. Local timing variance was substantial: a valid pilot measured the 3,000-task backlog at 8.97 s versus 12.37 s in the recorded primary run. Priorities rely on repeated blocking plus DOM size and code structure, not on a single timing threshold.

## Findings and corrections

### P1 — Large lists and board cards block interaction

Backlog rows, member rows, project cards, and board cards are all rendered eagerly. Backlog filtering and sorting also run on every controlled-input update. Full-string search eventually finds the right result, but fast sequential typing exposes much worse responsiveness than a single programmatic fill.

Evidence:

- `src/features/workspace/components.tsx:32`: task-table `items.map`.
- `src/features/workspace/pages/BacklogPage.tsx:101` and `:267`: filtering/sorting and rendering the complete result table.
- `src/features/workspace/pages/BoardPage.tsx:277` and `:439`: all cards mounted; droppable measurement uses `MeasuringStrategy.Always`.
- `src/features/workspace/pages/TeamPage.tsx:210` and `pages/ProjectsPage.tsx:487`: complete member/project collections rendered.

Correction: introduce accessible client-side pagination as an immediate limit for tables, and windowing/load-more behavior for large lists and board columns. Keep input updates synchronous while deferring expensive filtering/list rendering; memoize rows and derived data where it actually prevents repeated work. Recheck keyboard navigation and drag-and-drop when reducing mounted cards. These first improvements can use the current APIs.

Suggested acceptance checks: mounted DOM does not grow linearly with thousands of records; fast typing does not queue for seconds; selected rows, focus, filters, and accessible board movement remain correct.

### P1 — Member-profile triggers fail label-in-name accessibility

The strict axe scan found `label-content-name-mismatch`, rated **serious**, on five member-profile buttons in the Team fixture. Their generated accessible labels do not include all rendered text: fallback-avatar initials are visible, and the self row also includes “You”.

Location: `src/features/workspace/MemberProfileDrawer.tsx:27`, with callers in Team and Chat.

Correction: align each trigger's accessible name with its visible label; handle avatar-only triggers separately from visible-name triggers. Preserve the profile purpose as descriptive text where appropriate. Test fallback avatars, uploaded avatars, the self indicator, and all three languages with axe and speech-input targeting. This is a frontend correction. Do not claim a clean WCAG 2.1 AA result while this regression remains.

The rule failure is automated evidence; this audit did not independently demonstrate failure of a particular screen reader or dictation product.

### P2 — Incoming chat events generate one read receipt each

A burst of 200 unique incoming messages generated 200 PATCH requests to mark messages read. The 40 duplicate events were correctly ignored, but unique events still produce one request each. This adds avoidable network work even though message rendering and deduplication remained correct.

Locations: `src/features/workspace/workspace-chat.ts:140` and `:296`.

Correction: coalesce the latest read position per conversation over a short interval, with a flush when leaving/hiding the conversation. Preserve visibility and active-conversation rules. The existing workspace read endpoint advances a last-read position, so a frontend queue can reduce calls without inventing a new API. Confirm direct-conversation semantics separately when applying the same policy there.

Suggested acceptance check: the same burst ends with the correct read position and far fewer than 200 read requests, without regressing unread notifications or account isolation.

### P2 — Document search waits for a complete metadata scan

`useWorkspaceDocumentCollection` sequentially fetches pages of 100 until the final short page, then publishes the collected list. With 2,000 files and 150 ms of injected delay, the last file was searchable after about 6.3 s and 22 file-list requests were observed during the scenario. Notes use the same collection strategy. Correctness passed; startup/search readiness scales poorly with collection size and latency.

Location: `src/features/workspace/workspace-documents.ts:25` and `:41`.

Correction: share/deduplicate collection requests, reuse cached metadata on navigation, and show initial rows plus explicit indexing/progress feedback while collecting the rest. Maintain accurate global-search semantics rather than silently searching only the current page. The existing APIs support page/limit, so truly scalable server-side search/filtering is a possible later backend addition, not a feature this frontend can pretend already exists.

### P2 — Large initial JS and CSS payloads

The fresh Vite build produced:

| Asset            | Raw build size | Vite gzip estimate |
| ---------------- | -------------: | -----------------: |
| Main JS          |    1,153.02 kB |          344.47 kB |
| Main CSS         |      524.93 kB |           89.50 kB |
| Lazy note editor |      484.20 kB |          153.76 kB |

`src/main.tsx:12` and `:13` statically import both the landing and workspace entry points. The note editor is already split out, which is useful, but the main chunk still exceeds Vite's warning threshold.

Correction: measure route-level splitting of the shell and heavy feature pages, retain the lazy editor, and review CSS duplication/unused page styles. Preserve theme-first-paint and loading behavior when adding suspense boundaries. Gzip estimates are not measured production transfer sizes, and this audit did not establish a real-mobile first-load score.

### P3 — The full static check is not green

`npm run check` stops at Prettier on `src/features/workspace/TaskProjectField.tsx`. This warning was present before audit instrumentation. TypeScript and the production build pass; separately executed style-entry, i18n, and accessibility-inventory checks also pass.

Correction: format that file in a separate, reviewable change. No dependency downgrade or backend change is needed.

## Other checks

| Check                                                    | Result                                                                                                                 |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Production build / TypeScript                            | Passed                                                                                                                 |
| Normal frontend workflows                                | 36 page/theme/viewport views passed; no browser exceptions or unknown fixture endpoints                                |
| Responsive layout                                        | 65 populated/empty page/theme/viewport combinations passed                                                             |
| Stale session request guards                             | Passed: an old account response cannot sign out or verify the new account                                              |
| Workspace access routing                                 | Passed: no-workspace accounts, denied/deleted destinations, login/2FA/registration return handling                     |
| Three-language catalog/static coverage                   | Passed: 1,652 UI messages, key and placeholder parity                                                                  |
| Automated accessibility                                  | 12 light desktop English views scanned; one rule failed on five Team nodes; other 11 views had no automated violations |
| npm dependency audit, including development dependencies | Zero known advisories reported at audit time                                                                           |

The first accessibility attempt hit one transient preview navigation response failure. A serial retry reached all 12 views and produced the actionable label finding above. The initial workspace-routing test launch also required the installed Chromium path to be supplied; the corrected invocation passed. Neither harness/environment interruption was counted as an application stress failure.

## Memory interpretation and limits

The long soak added about 3.01 MiB of retained JS heap after forced garbage collection. Growth slowed after warm-up, while sampled DOM nodes and document counts stayed constant. That supports “no obvious accumulating DOM leak in this run”, not “the app has no memory leaks”. Browser history, caches, delayed work, and retained application state require a longer heap-profile investigation to distinguish small leaks from expected retention.

Zero npm advisories does not establish application security. The automated accessibility subset does not certify complete WCAG conformance, mobile assistive technology, every dialog state, or manual screen-reader behavior. No live-backend capacity or production concurrency claims follow from these browser tests.

## Re-run

From `apps/frontend`, start the fresh preview in one terminal:

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 5182 --strictPort
```

Then run the fixture suite in another terminal:

```sh
FRONTEND_STRESS_ONLY=1 node scripts/verify-migration.mjs
```

If Playwright's default browser is not installed, set `CHROMIUM_PATH` to an installed Chromium executable. This audit used `/home/ntaha/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome`.

Optional selectors:

```sh
FRONTEND_STRESS_ONLY=1 \
STRESS_CASES=spa-memory-120-transitions,rapid-filter-typing-1000,rapid-navigation-24 \
STRESS_CYCLES=20 \
STRESS_REPORT=/tmp/devup-frontend-stress-soak.json \
node scripts/verify-migration.mjs
```

The default suite now includes the rapid-interaction cases after the original 14 scenarios. It writes evidence before asserting functional failures, browser exceptions, or unexpected fixture requests, so failed runs retain diagnostic data. CPU/performance observations are reported rather than enforced as brittle machine-specific CI thresholds.
