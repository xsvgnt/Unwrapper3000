# PL/SQL Unwrapper

A client-side Progressive Web App that unwraps Oracle PL/SQL obfuscated with the
`wrap` utility or `DBMS_DDL.WRAP`.

> **Your code never leaves this device.** All processing happens in your browser.
> No code, file, file name or metadata is ever uploaded. Works offline after the
> first visit.

Supports the Oracle **10g and later** wrap format (10g, 11g, 12c, 18c, 19c, 21c,
23ai). The 9i and older format is detected and reported as not supported.

---

*This README is filled in across the milestones; see milestone 8. Sections below
are placeholders.*

## What it does

_TODO (milestone 8)_

## Privacy model

_TODO — no runtime network requests; strict CSP; nothing persisted except an
optional encoding preference. Note that the service worker is not covered by the
page CSP and only precaches same-origin build assets._

## How to verify it works locally

_TODO — DevTools Network tab shows no third-party requests; offline mode; CSP._

## Supported versions and limitations

_TODO_

## Development

Requires Node.js (LTS) and npm.

```sh
npm ci          # install exact, pinned dependencies
npm run dev      # start the dev server
npm run build    # type-check + production build into dist/
npm run preview  # serve the production build locally
npm test         # unit tests (Vitest)
npm run test:e2e # end-to-end tests (Playwright)
npm run lint     # ESLint
```

### Deploying to GitHub Pages

The app is built for a sub-path. Set the `BASE_PATH` constant in
[`vite.config.ts`](vite.config.ts) and [`playwright.config.ts`](playwright.config.ts)
to `/<your-repo>/` (default placeholder: `/plsql-unwrap/`), then push to `main`.
_Full deployment steps: milestone 7/8._

## Runtime dependencies

| Dependency | License | Why |
|---|---|---|
| fflate | MIT | zlib inflate (`unzlibSync`) and ZIP export (`zipSync`) |
| @codemirror/* + @lezer/highlight | MIT | virtualized read-only source viewer with PL/SQL highlighting |

## Credits

The Oracle 10g+ wrap format (256-byte substitution table, 20-byte SHA-1 prefix,
zlib compression) was reverse-engineered and published as **public domain** by
**Niels Teusink** (2010). The substitution table is copied verbatim from that
source. The Trivadis "PL/SQL Unwrapper for SQL Developer" by Philipp Salvisberg
is acknowledged as prior art (no code from it is used). See [`NOTICE`](NOTICE).

## License

[Apache-2.0](LICENSE). Unwrapping third-party code may be prohibited by that
code's own license or terms; you are responsible for having the right to unwrap
anything you process with this tool.
