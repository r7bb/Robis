# Third-party notices

Licences for assets that ship to visitors and carry an attribution
requirement. npm dependencies carry their own licence files in their
packages and are not repeated here.

## Geist Sans

Used for the landing page, through the `geist` npm package (1.3.1). Two of its
files, `Geist-SemiBold.ttf` and `Geist-Bold.ttf`, are also copied unchanged into
`frontend/assets/fonts/` with the licence beside them, for drawing share cards.

Copyright (c) 2023 Vercel, in collaboration with basement.studio

Licensed under the SIL Open Font License, Version 1.1. The full licence text
is in `node_modules/geist/LICENSE.TXT` and at <https://openfontlicense.org>.

## Unbounded

The wordmark: the name in the logo and the large name that opens the landing
page. One file, `unbounded-latin-wght.woff2` (the Latin subset of the variable
font, as published in `@fontsource-variable/unbounded` 5.3.1), is copied
unchanged into `frontend/components/brand/fonts/`, with the licence beside it
as `OFL-Unbounded.txt`. It is not a package dependency.

Copyright 2022 The Unbounded Project Authors (https://github.com/googlefonts/unbounded)

Licensed under the SIL Open Font License, Version 1.1. The full licence text
is in `frontend/components/brand/fonts/OFL-Unbounded.txt` and at
<https://openfontlicense.org>.

## sharp and libvips

Used by the API to decode, resize and re-encode every uploaded image, which
is also what strips their metadata, and to draw a meme caption across a
photo posted to the feed (Phase 2c). The API alone holds it. `sharp` 0.35.5 is licensed under the Apache
License 2.0. It loads a prebuilt `libvips` (`@img/sharp-libvips-*`), licensed
under the GNU LGPL 3.0 or later, as a separate shared library, together with
the libraries libvips bundles under their own licences (listed in the
package). Its source is available from <https://github.com/libvips/libvips>.

Flagged for review: LGPL code is used only server-side and dynamically linked,
and is not modified here. Whether that is enough for a given distribution of
Robis is a question for whoever ships it, not something this file decides.

## @cantoo/pdf-lib

Used by the API, in a process of its own, to read every uploaded PDF and
write it out again without its metadata, scripts or embedded files. The
API alone holds it.
`@cantoo/pdf-lib` 2.11.1, pinned exactly, is a maintained fork of `pdf-lib`,
licensed under the MIT License. Its dependencies, as installed on
2026-12-06, are `culori`, `fflate`, `html-entities` and `node-html-better-parser` (MIT) and
`tslib` (0BSD); none is copyleft.

## MCP server

The agents' MCP server (`backend/mcp`) is built on the official Model Context
Protocol TypeScript SDK, `@modelcontextprotocol/sdk` 1.32.1, pinned exactly,
licensed under the MIT License. It brings its own dependencies (Express, Hono,
CORS, Ajv, jose and others), which are installed only in the `mcp` image. As
counted in that image on 2026-11-17, its 92 packages are licensed MIT (82),
ISC (7), BSD-3-Clause (2) and BSD-2-Clause (1); none is copyleft.

## Language-model summaries (optional)

The triage agent's optional one-line summary uses Anthropic's official
TypeScript SDK, `@anthropic-ai/sdk` 1.4.0, pinned exactly, licensed under
the Apache License 2.0, installed in the worker only. It brings
`@opentelemetry/api` (Apache-2.0), `json-schema-to-ts`, `standardwebhooks`,
`ts-algebra`, `@stablelib/base64` and `@babel/runtime` (all MIT), and
`fast-sha256`, which is released under the Unlicense (a dedication to the
public domain), flagged here because it is not a conventional licence.

## Pictures from public image libraries (Phase 2c)

The pictures agent, when a workspace chooses one, posts pictures from NASA's
image library (images.nasa.gov), Wikimedia Commons' picture of the day
(through api.wikimedia.org) and Openverse (api.openverse.org). It uses a
picture only under a licence that allows reuse with credit: public domain,
CC0, CC BY or CC BY-SA, checked in `backend/worker/src/pictures/sources.ts`.
Each post carries the picture's title, creator, licence and a link to its
source. A meme (a caption drawn on the picture) is made only from a public
domain or CC0 picture, so no licence's terms for changed work arise, and
its credit says the caption was added. NASA's material is generally not
subject to copyright, though NASA asks that it not be used to imply
endorsement; work in its library by others is skipped.

Flagged for review: licence data comes from each library and is relied on
as given; whether a picture is fit for a given workplace, and any rights
beyond copyright (people shown in a photo, trademarks), are for whoever
runs Robis to judge. Robis claims no licence of its own over these pictures.

## Document editor

Documents are written in CodeMirror 6, bound to the document's shared text
with `y-codemirror.next`, all pinned exactly and released under the MIT
licence: `@codemirror/state` 6.7.6, `@codemirror/view` 6.44.5 and
`@codemirror/commands` 6.11.2 by Marijn Haverbeke and others, and
`y-codemirror.next` 0.3.6 by Kevin Jahns. They bring in, at the versions in
`bun.lock` and all MIT: `@codemirror/language`, `@codemirror/streamparser`,
`@lezer/common`, `@lezer/highlight`, `@lezer/lr`, `@marijn/find-cluster-break`,
`crelt`, `style-mod` and `w3c-keyname`; `lib0` and `yjs` were already here.
The stored text is unchanged: the Markdown is read and drawn by Robis's own
code (`frontend/features/documents/`), with no Markdown library.

## Board ordering

Card positions use `fractional-indexing` 4.0.0, pinned exactly, released
under CC0-1.0 (a dedication to the public domain), with no dependencies.

## Two-factor QR code

The account page draws the QR code an authenticator app scans with
`qrcode-generator` 2.0.4 by Kazuhiko Arase, pinned exactly, released under the
MIT licence, with no dependencies. The authenticator codes themselves are
computed by Robis (RFC 6238, `backend/auth/src/totp.ts`), with no library.

## Smooth scrolling on the public site

The public site's pages ease wheel and trackpad scrolling with `lenis` 1.3.32
by darkroom.engineering, pinned exactly, released under the MIT licence, with
no dependencies of its own (its React, Vue and Nuxt peers are optional; only
`lenis/react` is used). It runs only on the site's pages
(`frontend/features/landing/site-frame.tsx`), not in the app, and stands
aside when the device asks for reduced motion.

## Icons

The phone's tab bar draws its icons with `@phosphor-icons/react` 2.1.10 by
Phosphor Icons (Helena Zhang and Tobias Fried), pinned exactly, released under
the MIT licence. Only the icons imported are bundled.

## Passkeys

Passkeys are checked on the server with `@simplewebauthn/server` 14.0.3 and
started in the browser with `@simplewebauthn/browser` 14.0.0, both by Matthew
Miller, pinned exactly, released under the MIT licence. The server package
brings in, all at the versions in `bun.lock`:

- MIT: `@peculiar/x509`, `@peculiar/asn1-*` and `@peculiar/utils`,
  `@hexagon/base64`, `@levischuck/tiny-cbor`, `pvtsutils`, `pvutils` and
  `tsyringe`.
- Apache-2.0: `reflect-metadata` 0.2.2 (Microsoft). Its licence and notice
  ask to be kept with any copy that is passed on.
- BSD-3-Clause: `asn1js` 3.1.0 (Peculiar Ventures, GMO GlobalSign). Its
  copyright notice, conditions and disclaimer ask to be kept with any copy
  that is passed on.
- 0BSD: `tslib` 1.14.1 and 2.8.1 (Microsoft), which asks for nothing.

## Tracing

Traces (A5) use OpenTelemetry for JavaScript, by the OpenTelemetry authors,
released under the Apache-2.0 licence and pinned exactly:
`@opentelemetry/api` 1.9.1, `@opentelemetry/sdk-trace-base`,
`@opentelemetry/context-async-hooks`, `@opentelemetry/core` and
`@opentelemetry/resources` 2.12.0, and `@opentelemetry/exporter-trace-otlp-http`
0.223.0. They bring in only OpenTelemetry's own packages, all Apache-2.0, at
the versions in `bun.lock`: `sdk-trace`, `sdk-logs`, `sdk-metrics`,
`api-logs`, `otlp-exporter-base`, `otlp-transformer` and
`semantic-conventions`. Apache-2.0 asks for its licence and any NOTICE file
to be kept with a copy that is passed on.

## Mail

`nodemailer` 10.1.7 sends mail over SMTP from the worker, and `smtp-server`
3.19.15 runs the local development inbox and the mail tests. Both are
licensed MIT-0, which asks for no attribution; they are recorded here so the
licence of everything added is written down. `smtp-server` brings
`punycode.js` 2.3.1 and `ipv6-normalize` 1.0.1, both MIT. The type packages
`@types/nodemailer` 8.0.2 and `@types/smtp-server` 3.5.13 are MIT and are used
only at build time.

## Python dependencies of the ML service

Locked with hashes in `robis-ml/requirements.lock` and installed into the ML
image. Most are MIT, BSD or Apache 2.0. `psycopg` and `psycopg-binary`
3.3.6 are licensed under the GNU LGPL 3.0, and `psycopg-binary` bundles
`libpq` (the PostgreSQL License) and the libraries it links. Flagged for
review, as with libvips above: the code is unmodified and loaded as a
library, and whether that suffices for a given distribution is for whoever
ships it to decide. For traces (A5) the service adds `opentelemetry-sdk`
1.45.1 and `opentelemetry-semantic-conventions` 0.66b1, by the
OpenTelemetry authors, Apache-2.0; `opentelemetry-api` was already there
through FastAPI. Its spans are sent by a small exporter of its own
(`robis_ml/telemetry.py`), not the SDK's OTLP exporters, which would add
protobuf and gRPC.

For duplicates the image now carries `onnxruntime` 1.32.0 (MIT) and
`tokenizers` 0.23.3 (Apache-2.0), with what they pull in: `huggingface-hub`,
`hf-xet` and `flatbuffers` (Apache-2.0), `protobuf`, `fsspec`, `httpx2` and
`httpcore2` (BSD-3-Clause), `filelock`, `pyyaml` and `truststore` (MIT), and
`tqdm` (MPL-2.0 and MIT; the MPL is file-level copyleft, flagged for review).
`httpx2-jsfetch` installs only on another platform and its licence was not
read here. ONNX Runtime's own telemetry is switched off. The model,
`sentence-transformers/all-MiniLM-L6-v2` (Apache-2.0, by the
sentence-transformers authors, from Microsoft's MiniLM), is fetched at image
build, checked against recorded hashes, and not committed. For evaluation
only, `snowballstemmer` 3.1.1 (BSD-3-Clause) is in
`robis-ml/requirements-dev.lock`.

## Container base images

The images in `deploy/docker` start from `oven/bun` 1.4.2 (Bun, MIT, on
Debian) and `python` 3.11.16 (the Python Software Foundation License, on
Debian). Debian's packages carry their own licences, listed in each image
under `/usr/share/doc`. The stack also runs the official `postgres` 18.6
image (the PostgreSQL License).

## Used only in CI

**Caddy** (`caddy:2.11.7-alpine`, pinned by digest), Apache License 2.0. The
edge proxy in the container stack: it serves the web app, the API at `/api`
and the gateway at `/ws` from one origin. Used unmodified, as its image.

**Adobe S3Mock** (`adobe/s3mock:5.2.3`), Apache License 2.0. A test double
for S3 that runs as a service container so the storage driver's contract
tests run against a real S3-compatible server. It is never shipped with
Robis. It stands in for MinIO, whose image is no longer published on Docker
Hub.

**Knip** (`knip@6.41.0`, pinned), ISC License. Finds unused files, exports
and dependencies; run by `bun run knip` and in the `test` job. A development
tool only: it is never shipped with Robis.

**Trivy** (`aquasec/trivy:0.74.0`, pinned by digest), Apache License 2.0.
Scans every built image for known vulnerabilities in the `containers` job.
It is never shipped with Robis.


**axe-core** (`axe-core@4.14.1`, pinned), Mozilla Public License 2.0, by
Deque Systems. Checks every page the screenshot script captures for
accessibility problems in the `containers` job's browser journeys (C9). A
development tool only: it is injected into the test browser and never shipped
with Robis. Flagged for review: MPL 2.0 is a file-level copyleft; this
project does not modify or redistribute axe-core's files.

**Playwright** (`playwright@1.66.0`, pinned), Apache License 2.0, by
Microsoft. Drives its build of WebKit, Safari's engine, for the
`containers` job's WebKit smoke test (`bun run smoke:webkit`). The WebKit
build is downloaded in CI by `bunx playwright install --with-deps webkit`
under its own licences (WebKit is LGPL 2.1 and BSD). A development tool
only: neither is shipped with Robis.

## Camera face filters (MediaPipe)

The camera's face filters track a face with Google's MediaPipe Face
Landmarker, on the device.

- `@mediapipe/tasks-vision` 1.2.3, Apache License 2.0. Its WebAssembly
  runtime (`vision_wasm_internal.js` and `.wasm`) is copied from the
  installed package into `frontend/public/vendor/mediapipe/wasm/` when the
  frontend builds (`frontend/scripts/mediapipe-wasm.ts`), so it is served
  from this site.
- The model, `face_landmarker.task` (float16, version 1), from
  `storage.googleapis.com/mediapipe-models`, committed at
  `frontend/public/vendor/mediapipe/face_landmarker.task`, SHA-256
  `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`.
  Google publishes its MediaPipe models under the Apache License 2.0; ports
  of this model say so too. Check Google's Face Mesh V2 model card before
  relying on that.
- The package's privacy notice says it sends usage metrics to Google. The
  site's Content-Security-Policy allows connections only to its own origins,
  so the browser blocks them; the camera's frames are never sent anywhere
  in any case.

The filters' drawings (ears, noses, glasses, crown) are canvas paths of our
own.

