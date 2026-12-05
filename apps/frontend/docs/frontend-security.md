# Frontend content safety

React renders user names, messages, comments and file names as text. Do not replace those boundaries with raw HTML insertion.

- `safeExternalUrl` allows HTTP/HTTPS (and mailto only when explicitly requested), rejects credentials and control characters, and requires absolute URLs. API-provided GitHub links use `SafeExternalLink`; invalid links remain visible without a navigable destination.
- `safeImageUrl` permits root-relative assets, HTTP/HTTPS images and raster base64 data. It rejects API-provided blob URLs, SVG data, executable schemes and protocol-relative paths. Locally created object URLs for file downloads/previews retain their existing lifecycle.
- Notes remain structured Markdown/Tiptap content. HTML paste passes through DOMPurify with a formatting allowlist. Tiptap's link validator applies the shared URL policy to pasted, imported and manually entered links. Do not sanitize Markdown source as if it were HTML: code examples must remain readable.
- File previews remain limited to raster images and bounded plain text. HTML, SVG and other document types are not embedded as active documents.

## Verification

`npm run check:security` guards application source against raw HTML insertion, dynamic code execution, active document embedding and unvalidated GitHub anchors. This guard is a regression aid, not a complete security scanner.

`node scripts/verify-frontend-security.mjs` checks URL edge cases and DOMPurify behavior in Chromium.

`FRONTEND_XSS_ONLY=1 node scripts/verify-migration.mjs` exercises malicious saved Markdown, HTML paste, save/reload, messages, comments, names, filenames, API links and plain-text file previews using isolated API fixtures. Set `CHROMIUM_PATH` when using an existing Chromium installation. Build and run Vite preview on port 5182 first.

Server-side authorization, actual upload-content validation, CSP and secure cookie/session policy still require backend or deployment enforcement. These frontend checks do not prevent SQL injection; parameterized database queries remain the server's responsibility.
