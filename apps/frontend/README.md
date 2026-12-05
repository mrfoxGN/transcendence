# DevUP frontend

React + TypeScript + Vite. Changes in this directory implement the DevUP interface against the repository's existing APIs.

- [Frontend structure and development](docs/FRONTEND_GUIDE.md)
- [Design foundations and reusable components](docs/DESIGN_SYSTEM.md)
- [Migration notes](UI_MIGRATION.md)
- [Current API limitations](API_LIMITATIONS.md)
- [Multilingual backend handoff](docs/BACKEND_I18N_HANDOFF.md)
- [Persistent user preferences backend handoff](docs/BACKEND_PERSISTENT_PREFERENCES.md)
- [Account deletion backend handoff](docs/BACKEND_ACCOUNT_DELETION_HANDOFF.md)

There is no component showcase route. The reusable system is used directly by production pages.

Run `npm run check` and `npm run build` before committing. See the frontend guide for fixture-based browser verification.

## Material UI layouts

DevUP uses Material UI without a global CSS reset. `StyledEngineProvider injectFirst` puts MUI styles before the existing stylesheet; `CssBaseline` is intentionally absent. Our CSS variables, cards, controls, typography, icons, and light/dark appearance remain authoritative.

- Dashboard and Settings use responsive `Stack` layouts.
- Analytics, Files, and Notes use wrapping `Stack` toolbars.
- Projects uses `Grid` with responsive columns and the existing semantic list/card markup.
- Chat and Board keep their existing implementations.

Run the fixture-based layout and interaction checks against a production preview:

```bash
npm run build
npm run preview -- --host 127.0.0.1 --port 5182
# In another terminal:
MUI_LAYOUT_ONLY=1 MUI_SMOKE=1 npm run verify:migration
```

The checks cover 320, 390, 768, and 1440px widths in both themes, page controls, and project-grid wrapping. They write screenshots and a JSON report under `/tmp`. Set `CHROMIUM_PATH` when using an existing Chromium installation.

For a visual migration comparison, capture the original version with `MUI_LAYOUT_PHASE=before MUI_LAYOUT_ONLY=1 npm run verify:migration`, then run the updated version with `MUI_COMPARE_BASELINE=1 MUI_LAYOUT_ONLY=1 npm run verify:migration`. This also checks that Chat and Board geometry and existing card styles have not changed.
