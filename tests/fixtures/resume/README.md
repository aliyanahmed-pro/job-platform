# Synthetic resume parser fixtures

All PDF bytes are generated in memory by `synthetic-pdf.mjs`, written solely for
these tests. No real resumes, downloaded PDFs, font binaries, or copyrighted
resume material are included. No fixture-generation dependency is installed.

Run from the repository root:

    node --test tests/resume-parser.test.mjs tests/resume-extraction.test.mjs

The generator writes deterministic PDF 1.7 objects, content streams, byte offsets,
cross-reference tables, trailers, and EOF markers. It uses the standard Helvetica
font name; it does not embed or distribute a font program. Every invocation with
the same arguments produces the same bytes. The fixture variants are:

- Default one-page PDF: `Synthetic embedded text`.
- Two, 20, and 21 pages: numbered text, with exact double-LF page boundaries.
- One RGB pixel image with no text operators: no OCR or image decoding required.
- Malformed signature-only/invalid-structure candidates and truncated PDFs (both
  early-object truncation and a removed final trailer/EOF).
- 99,999, 100,000, and 100,001 raw ASCII characters. Tiny text size keeps all
  glyphs inside the page, avoiding PDF.js clipping. Two-page variants test that
  page separators consume the raw character budget.
- Embedded ToUnicode CMap mapping a glyph to `Café 中文 Ω`.
  This tests French, Chinese, and Greek without external assets. Supplementary
  Unicode variants map to U+1F600 and verify 100,000 UTF-16 units exactly/over.
- Layout variant: adjacent `ab` and `cd` items at different font sizes, followed
  by a new line `Second`; expected text is `abcd\nSecond`.
- Corrupt final page: a missing graphics-state resource raises a page extraction
  failure after an earlier good page. The same variant at 21 pages tests that
  the page limit is checked before extraction.
- Password-protected PDF: standard security handler revision 2 (40-bit RC4),
  user password `test-user`, owner password `test-owner`, and a fixed synthetic
  document ID. MD5 comes from Node crypto; the tiny RC4 implementation is local
  test code. This obsolete encryption is only a reproducible parser fixture,
  not an encryption recommendation. The production parser receives no password.
- JavaScript/URI action dictionaries containing only synthetic test values;
  they must not execute or affect embedded text.
- Real orchestration variants: instruction-like text, two pages, exact snapshot
  SHA-256, image-only output, and 30,000/30,001 normalized characters.

`no-network-preload.mjs` is test instrumentation only. It runs the actual
production parser child with HTTP/HTTPS, sockets, DNS, fetch, WebSocket and WASM
entry points blocked; attempted network use sets a failing exit code even if a
library catches the exception. Canvas resolution is deliberately unavailable.
It does not replace PDF.js or mock extraction. Production does not use this
preload, and these checks are not an OS network sandbox.

`hostile-child.mjs` is unchanged from Checkpoint 2B-1. All crash, protocol, timeout,
environment, concurrency and quarantine regression tests remain in place.

## Runtime and packaging notes for Checkpoint 2B-3

The pinned dependency is `pdfjs-dist@6.3.289` (Apache-2.0), requiring Node
`>=22.13.0 || >=24`; locally tested on Node 24.19.0. Only the child adapter imports
`pdfjs-dist/legacy/build/pdf.mjs`. Node automatically uses a fake worker and loads
its adjacent `legacy/build/pdf.worker.mjs` in the same isolated subprocess.
No viewer or scripting entry point is imported, and no worker override is needed.

Installed with `npm install --save-exact pdfjs-dist@6.3.289 --omit=optional` to
avoid native canvas. npm still records canvas 1.0.9 and its 11 platform packages
as optional lockfile entries. A default future npm install/ci may install them;
2B-3 must validate installation and tracing policy. Omitting all optional packages
also prunes existing Next/Tailwind platform binaries; the existing Windows build
tool binaries were restored locally without changing the manifest/lockfile.

Basic and embedded-Unicode extraction work without external font/CMap/WASM
assets. The adapter rejects every BinaryDataFactory request rather than building
paths or URLs. PDFs that require external CMaps are outside this asset-free
path and may fail safely; this is not a promise of universal font coverage.

All loading options were checked against the installed 6.3.289 getDocument API:

- `data`: the bounded stdin snapshot, with no URL or range transport.
- `stopAtErrors: true`: propagate extraction failures.
- `verbosity: 0`: minimum supported verbosity (errors only).
- `disableFontFace: true`, `useSystemFonts: false`: no font-face/system font use.
- `useWorkerFetch: false`, `BinaryDataFactory: NoExternalDataFactory`: reject
  package asset requests; no document-controlled resource paths.
- `useWasm: false`, `enableXfa: false`, `enableHWA: false`,
  `enableWebGPU: false`, `isOffscreenCanvasSupported: false`,
  `isImageDecoderSupported: false`: disable unused rendering paths.
- `disableRange: true`, `disableStream: true`, `disableAutoFetch: true`:
  disable document network streaming/ranges (text-content streaming remains on).

`isEvalSupported` is absent from this version's getDocument API and is not set.
`enableScripting` is a viewer setting, not used by this extraction-only API.
`streamTextContent` uses `disableNormalization: true` and
`includeMarkedContent: false`; parent normalization remains authoritative.

After page-count validation, pages are read sequentially in PDF.js item order.
Each item string, hasEOL LF, and double-LF page separator is checked before append
against 100,000 UTF-16 units. The reader is cancelled with an Error on early exit,
its lock released, the page cleaned, and the loading task destroyed (including
its document transport and fake worker). The parent retains its original bounds,
timeout, kill/cleanup watchdog, strict result validation and single parser slot.

Missing final EOF (allowing trailing PDF whitespace/NUL padding) is rejected
before loading. InvalidPDFException maps to invalid_file; an explicitly required
password maps to password_protected; other errors become parser_failed with no
exception data. Any page failure discards all text. PDF.js can still repair some
structural defects; this adapter is not a PDF conformance validator.

2B-3 must trace/copy the child, protocol, adapter, pinned PDF.js package metadata,
legacy library and legacy worker, validate module resolution/cwd in the deployed
artifact, and test Node 24 startup, timeout, memory and subprocess behavior on the
target platform. This checkpoint does not prove production asset packaging.
No Next/Vercel configuration or public route was added. Propose a Node 24.x engine
policy before changing deployment settings.
