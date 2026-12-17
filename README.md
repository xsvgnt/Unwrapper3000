# PL/SQL Unwrapper

A client-side Progressive Web App that unwraps Oracle PL/SQL obfuscated with the
`wrap` utility or `DBMS_DDL.WRAP`.

> **Your code never leaves this device.** All processing happens in your browser,
> in a Web Worker. No code, file, file name or metadata is ever uploaded. After
> the first visit the app works fully offline.

Supports the Oracle **10g and later** wrap format (10g, 11g, 12c, 18c, 19c, 21c,
23ai). The 9i and older format is detected and reported as *not supported*.

---

## What it does

- **Paste and unwrap** a single wrapped unit, or **drop / select many files or
  whole folders**. Everything runs locally.
- **PL/SQL syntax highlighting** in a read-only, virtualized CodeMirror 6 viewer
  (handles packages that are tens of thousands of lines long) with line numbers
  and copy-to-clipboard.
- **Multiple units per input**: every wrapped unit in an input is unwrapped, in
  its original order. If an input also contains non-wrapped text, that text is
  dropped from the output and a notice is shown.
- **Batch mode**: a results list (status, unit count, warnings) per file, a
  per-file download, and **Download all as ZIP** (keeps the original relative
  paths and names, plus a `_unwrap-report.txt`).
- **Integrity**: a unit is only produced if its payload decompresses and
  decodes cleanly — a corrupt payload cannot inflate and is reported as an
  error. (Each unit also carries the raw 20-byte header prefix as a hex
  diagnostic; see the note under "How the unwrap works".)
- **Character sets**: text is decoded as UTF-8, falling back to windows-1252
  with a warning; a manual override (UTF-8 / windows-1252 / ISO-8859-15)
  re-decodes the current results.
- **PWA**: installable, works offline, with an offline indicator and an explicit
  "update available — reload" prompt (never a silent auto-update).
- Light/dark theme (follows the system), keyboard-operable, labelled controls.

## Privacy and security model

This is the whole point of the project. The guarantees:

- **No runtime network requests** other than loading the app's own static assets
  on first visit. No analytics, CDNs, web fonts, external images, error
  reporting or update pings. This is enforced by a strict Content-Security-Policy
  and proven by an automated test (see below).
- **Strict CSP**, shipped as a `<meta http-equiv="Content-Security-Policy">` tag
  (GitHub Pages cannot set response headers):

  ```
  default-src 'self'; connect-src 'none'; script-src 'self'; style-src 'self';
  img-src 'self' data:; worker-src 'self'; manifest-src 'self'; object-src 'none';
  base-uri 'none'; form-action 'none'
  ```

  There is **no `'unsafe-inline'` and no `'unsafe-eval'`**. `connect-src 'none'`
  means the page cannot make `fetch`/XHR/WebSocket requests at all. CodeMirror is
  mounted in a shadow root so it injects its styles via `adoptedStyleSheets`
  rather than an inline `<style>`, which would otherwise require `'unsafe-inline'`.
- **Nothing from your input is stored** — no `localStorage`, `IndexedDB` or
  Cache API writes of user data. The only thing that may persist is your
  optional encoding preference (and even that is off by default).
- **Honest caveat about the service worker.** The service worker is *not* covered
  by the page's CSP (a service worker has its own policy, and GitHub Pages cannot
  set one). Our service worker only **precaches same-origin build assets** and
  adds no runtime caching of third-party resources, so it never contacts another
  origin. You can confirm this by reading `dist/sw.js` after a build.

## How to verify it works locally

You do not have to take any of the above on faith.

1. **Network tab.** Open your browser's DevTools → **Network**, then load the
   app and do a full session: paste and unwrap, drop some files, change the
   encoding, download a ZIP. After the initial page load you should see **zero**
   new requests, and every request that *did* happen (the initial load) is to
   the app's own origin. The automated test
   [`tests/e2e/network.spec.ts`](tests/e2e/network.spec.ts) asserts exactly this.
2. **Offline.** Load the app once, then in DevTools → **Network** switch to
   **Offline** (or turn off your network) and reload. The app still loads and
   still unwraps. (`tests/e2e/offline.spec.ts` covers this.)
3. **CSP.** View source and confirm the `Content-Security-Policy` meta tag above
   is present with no `'unsafe-inline'`/`'unsafe-eval'`. The Console shows no CSP
   violations during use (`tests/e2e/app.spec.ts` asserts none occur).
4. **Service worker.** Read `dist/sw.js` — it precaches only same-origin files
   from the build manifest.

## Supported versions and limitations

- **Supported:** Oracle 10g, 11g, 12c, 18c, 19c, 21c, 23ai wrap format
  (package spec/body, type spec/body, standalone procedure, function). Both
  header forms are recognised: the `CREATE OR REPLACE <type> <name> wrapped`
  form from `DBMS_DDL.WRAP` / SQL Developer, and the bare `<type> <name>
  wrapped` form (no `CREATE`) emitted by the `wrap` command-line utility.
- **Not supported:** the Oracle 9i and older wrap format (a different, pre-Base64
  scheme). It is detected and reported with a clear message.
- **Not in v1:** preserving the non-wrapped text that surrounds wrapped units
  (it is dropped, with a notice), and OS file-handler registration.

## Development

Requires Node.js (LTS) and npm.

```sh
npm ci            # install exact, pinned dependencies from package-lock.json
npm run dev       # dev server (no service worker, relaxed CSP for HMR)
npm run build     # type-check + production build into dist/
npm run preview   # serve the production build locally (SW + CSP active)
npm test          # unit tests (Vitest)
npm run test:e2e  # end-to-end tests (Playwright: Chromium + Firefox)
npm run typecheck # tsc across src, tests and config
npm run lint      # ESLint
```

Regenerating generated assets (rarely needed):

```sh
npm run gen:table         # regenerate the substitution table from the vendored source
node scripts/gen-icons.mjs # re-rasterize the PNG icons from public/*.svg
```

### Project layout

- `src/core/` — the pure, DOM-free unwrap logic (`unwrap.ts`, `substitution-table.ts`, `types.ts`).
- `src/worker/` — the Web Worker that runs the core off the main thread.
- `src/ui/` — the DOM UI, CodeMirror editor, file/zip/download helpers, PWA wiring.
- `tests/unit/` — Vitest unit tests; `tests/fixtures/` — user-supplied fixture pairs.
- `tests/e2e/` — Playwright tests, including the network-isolation test.

### Tests and fixtures

Fixtures are pairs `tests/fixtures/<name>.wrapped.sql` + `<name>.plain.sql`; the
unit tests iterate over whatever pairs exist and compare the unwrapped output to
the expected source, **normalizing only**: CRLF/CR → LF, trailing whitespace per
line, and trailing blank lines at EOF (see
[`tests/fixtures/README.md`](tests/fixtures/README.md)). The suite also includes
synthetic round-trip tests that wrap data in-process, so it is meaningful even
with an empty `tests/fixtures/`.

## Deploying to GitHub Pages

1. In [`vite.config.ts`](vite.config.ts), set **`BASE_PATH`** to `'/<your-repo>/'`
   (leading and trailing slash; the placeholder is `/plsql-unwrap/`). For a
   user/org root site use `'/'`. Also set **`REPO_URL`** (used only by the
   footer's "How to verify" link) and, in
   [`playwright.config.ts`](playwright.config.ts), the matching `BASE_PATH`.
2. In the repository, go to **Settings → Pages** and set **Source: GitHub
   Actions**.
3. Push to `main`. The [CI workflow](.github/workflows/ci.yml) runs type-check,
   lint, unit tests, build and E2E (Chromium + Firefox) and, only if all pass,
   deploys `dist/` to Pages. The workflow never runs on pull requests' deploy
   step.

## Runtime dependencies

All runtime dependencies are MIT-licensed and pinned exactly in
[`package.json`](package.json) / `package-lock.json`.

| Dependency | Reason |
|---|---|
| `fflate` | zlib inflate (`unzlibSync`) of the payload, and ZIP creation (`zipSync`) for batch download |
| `@codemirror/state`, `@codemirror/view` | editor core + virtualized rendering of very large output |
| `@codemirror/language` | highlighting infrastructure (`HighlightStyle`, `syntaxHighlighting`) |
| `@codemirror/lang-sql` | PL/SQL dialect grammar |
| `@lezer/highlight` | highlight tags used by the highlight style |

There are **no** analytics, telemetry, network, or font dependencies.

## How the unwrap works

For each wrapped unit: locate the `… wrapped` header, the `a000000`
marker, the hex-length line and the Base64 payload → Base64-decode (ignoring line
breaks) → strip the first 20 bytes (a header prefix); map every following byte
through a 256-byte substitution table → zlib-inflate → decode the text, strip
trailing NULs, and rebuild a runnable statement with a trailing `/`. If the
wrapped header began with `CREATE [OR REPLACE]`, the output is `CREATE OR
REPLACE <source>`; if it was the bare `<type> <name> wrapped` form, the output
keeps that bare form (no `CREATE OR REPLACE` is added).

**About the 20-byte prefix.** It is widely described as a SHA-1 hash, and it is
SHA-1-sized, but tested against real Oracle `wrapped` output it is **not** a
SHA-1 of the payload, the zlib stream, or the inflated source (nor any simple
variant). Its exact construction is undocumented, so this tool does not treat it
as a verifiable checksum: it is kept per unit as a hex diagnostic (`prefixHex`)
but never used to accept or reject output. The reliable integrity signal is that
the zlib stream inflates and the bytes decode — corruption breaks both.

Note that Oracle discards comments and upper-cases unquoted identifiers when it
wraps, so the recovered source is Oracle's normalized form, not necessarily the
original source text. This is inherent to wrapping and affects every unwrapper.

## Credits

The Oracle 10g+ wrap format (the 256-byte substitution table, the 20-byte SHA-1
prefix and zlib compression) was reverse-engineered and published as **public
domain** by **Niels Teusink** in 2010
([blog.teusink.net](http://blog.teusink.net/2010/04/unwrapping-oracle-plsql-with-unwrappy.html)).
The substitution table in
[`src/core/substitution-table.ts`](src/core/substitution-table.ts) is copied
verbatim from that public-domain source (vendored at
[`scripts/reference/teusink-unwrap.py`](scripts/reference/teusink-unwrap.py)).

The Trivadis **PL/SQL Unwrapper for SQL Developer** by Philipp Salvisberg is a
well-known implementation of the same format and itself credits Teusink for the
table; it is acknowledged here as prior art. It is licensed CC-BY-NC-ND 3.0 and
**no code from it is used**. See [`NOTICE`](NOTICE).

## License

[Apache-2.0](LICENSE). **Unwrapping third-party code may be prohibited by that
code's own license or terms; you are responsible for having the right to unwrap
anything you process with this tool.**
