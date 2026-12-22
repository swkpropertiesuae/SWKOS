# Third-party licences

Generated 22/12/2026 by `tools/legal/licence-report.mjs` from the npm lock files. Re-run it after changing dependencies.

**Shipped** = part of the running software. **Development only** = build, test and lint tools that never reach users. The apps and the web pages are copies given to users, so the notices of the shipped packages go with them.

## Summary

| Project | Packages shipped | Development only | Permissive | Weak copyleft | Strong copyleft | Needs checking |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| SWK OS (server and web app) | 353 | 242 | 352 | 1 | 0 | 0 |
| SWK OS app (native) | 746 | 162 | 734 | 12 | 0 | 0 |
| SWK Inside app (native) | 710 | 149 | 698 | 12 | 0 | 0 |
| SWK OS app (web wrapper) | 11 | 90 | 11 | 0 | 0 | 0 |

Counts in the licence-type columns are for shipped packages.

## Packages that are not simply permissive

**SWK OS (server and web app)**

| Package | Version | Licence | Type | Used in |
| --- | --- | --- | --- | --- |
| lightningcss | 1.32.0 | MPL-2.0 | weak copyleft | development only |
| lightningcss-android-arm64 | 1.32.0 | MPL-2.0 | weak copyleft | development only |
| lightningcss-darwin-arm64 | 1.32.0 | MPL-2.0 | weak copyleft | development only |
| lightningcss-darwin-x64 | 1.32.0 | MPL-2.0 | weak copyleft | development only |
| lightningcss-freebsd-x64 | 1.32.0 | MPL-2.0 | weak copyleft | development only |
| lightningcss-linux-arm-gnueabihf | 1.32.0 | MPL-2.0 | weak copyleft | development only |
| lightningcss-linux-arm64-gnu | 1.32.0 | MPL-2.0 | weak copyleft | development only |
| lightningcss-linux-arm64-musl | 1.32.0 | MPL-2.0 | weak copyleft | development only |
| lightningcss-linux-x64-gnu | 1.32.0 | MPL-2.0 | weak copyleft | development only |
| lightningcss-linux-x64-musl | 1.32.0 | MPL-2.0 | weak copyleft | development only |
| lightningcss-win32-arm64-msvc | 1.32.0 | MPL-2.0 | weak copyleft | development only |
| lightningcss-win32-x64-msvc | 1.32.0 | MPL-2.0 | weak copyleft | development only |
| web-push | 4.0.0 | MPL-2.0 | weak copyleft | shipped |

**SWK OS app (native)**

| Package | Version | Licence | Type | Used in |
| --- | --- | --- | --- | --- |
| jsonify | 0.0.1 | Public Domain | check | development only |
| lightningcss | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-android-arm64 | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-darwin-arm64 | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-darwin-x64 | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-freebsd-x64 | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-linux-arm-gnueabihf | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-linux-arm64-gnu | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-linux-arm64-musl | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-linux-x64-gnu | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-linux-x64-musl | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-win32-arm64-msvc | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-win32-x64-msvc | 1.33.0 | MPL-2.0 | weak copyleft | shipped |

**SWK Inside app (native)**

| Package | Version | Licence | Type | Used in |
| --- | --- | --- | --- | --- |
| lightningcss | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-android-arm64 | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-darwin-arm64 | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-darwin-x64 | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-freebsd-x64 | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-linux-arm-gnueabihf | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-linux-arm64-gnu | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-linux-arm64-musl | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-linux-x64-gnu | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-linux-x64-musl | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-win32-arm64-msvc | 1.33.0 | MPL-2.0 | weak copyleft | shipped |
| lightningcss-win32-x64-msvc | 1.33.0 | MPL-2.0 | weak copyleft | shipped |

## What this means for SWK

- **In-house use (today):** every licence in this file allows it. No licence requires SWK to publish its own code, pay a fee or ask permission.
- **Permissive** (MIT, Apache-2.0, BSD, ISC and similar; more than 95% of the packages): use, change and ship freely, but keep the copyright notice with every copy. The apps and the web pages are copies. The notices are in `src/server/legal/OPEN-SOURCE-NOTICES.txt`, which users open under **Legal**.
- **Weak copyleft** (MPL-2.0, LGPL-3.0): matters only if SWK changes the source files of those packages *and* gives the software to others; then those changes must be shared. SWK has changed none. Shipped: `web-push` (server) and the image library of `sharp` (website). `lightningcss` is listed as shipped for the apps, but it only runs while they are built.
- **Strong copyleft (GPL, AGPL):** none shipped. Packages offered as "MIT or GPL" or "BSD or GPL" are used under MIT or BSD.
- **Server image:** the Docker image also contains Debian programs such as Chromium and Poppler, some under the GPL. Running them on SWK's own server is allowed. Giving the image to others is distribution, so keep the container package private.
- **Code taken from another company** is not an open-source question. See the Betterway point in [COPYRIGHT-AND-OWNERSHIP.md](COPYRIGHT-AND-OWNERSHIP.md).

## Website swkpropertiesuae.com

The website is a separate project and was not part of this check. Last checked on 29/11/2026: 396 packages shipped, 382 permissive, 14 weak copyleft (the `sharp` image library, LGPL-3.0), no strong copyleft. Repeat the check in that project.

## Parts that are not npm packages

| Part | Where | Licence or terms | What to do |
| --- | --- | --- | --- |
| Switzer font | `public/fonts` | ITF Free Font License 2.0: free for commercial use on websites and in apps. The files may not be changed or passed on | Do not offer the files for download and keep the repository private |
| IBM Plex, Plus Jakarta Sans, Instrument Sans, Noto Sans Arabic | `public/fonts`, `mobile-*/assets/fonts`, `@fontsource` | SIL Open Font License 1.1 | Keep the notices |
| Interface patterns: shadcn/ui, Magic UI, components published on 21st.dev | `src/web/components/ui`, `src/web/ui` | MIT. 21st.dev components are MIT unless their page says otherwise; the pages of the two adapted components (animated tabs, profile card) were not checked again | Keep the notices. Note the page and licence when you adapt another one |
| Android libraries: React Native, Hermes, AndroidX, Firebase, LiveKit, WebRTC | Both apps | MIT, Apache-2.0, BSD-3-Clause | Keep the notices |
| Map tiles | `tile.openstreetmap.org` (field visits) | Data © OpenStreetMap contributors (ODbL); the free tile server is for light use | Keep the credit on the map. With heavy use, change to a paid tile service |
| Text recognition data (English, Arabic) | `@tesseract.js-data/*` | Apache-2.0 | Nothing |
| DLD transaction data | DLD Import | Dubai open data terms | Keep the source on imported rows. Do not resell the data |
| Developer logos | `public/media/developers` (81 files) | Trademarks of the developers | Use them only to show whose projects SWK sells. Remove a developer that SWK no longer works with |
| Launch, community and property pictures | `public/media/launches` (156), `communities`, `properties` | Belong to the developers or photographers. **The repository has no record of permission** | Collect the permission or marketing agreement of each developer, or replace the picture |
| SWK logo and crest | Everywhere | SWK Properties LLC | Consider registering the trademark |

## Licence counts

**SWK OS (server and web app)** (shipped): MIT 237 · Apache-2.0 41 · ISC 20 · OFL-1.1 15 · BSD-3-Clause 14 · BSD-2-Clause 11 · BlueOak-1.0.0 6 · (Apache-2.0 AND BSD-3-Clause) 1 · BSD 1 · (MIT OR WTFPL) 1 · (MIT OR GPL-3.0-or-later) 1 · MIT-0 1 · (MIT AND Zlib) 1 · (BSD-2-Clause OR MIT OR Apache-2.0) 1 · 0BSD 1 · MPL-2.0 1

**SWK OS app (native)** (shipped): MIT 667 · ISC 28 · Apache-2.0 13 · MPL-2.0 12 · BSD-3-Clause 7 · BSD-2-Clause 4 · BlueOak-1.0.0 3 · Unlicense 2 · 0BSD 2 · (MIT OR CC0-1.0) 2 · (Apache-2.0 AND BSD-3-Clause) 1 · MIT AND Apache-2.0 1 · Python-2.0 1 · CC-BY-4.0 1 · (MIT OR Apache-2.0) 1 · (BSD-3-Clause OR GPL-2.0) 1

**SWK Inside app (native)** (shipped): MIT 636 · ISC 22 · Apache-2.0 13 · MPL-2.0 12 · BSD-3-Clause 7 · BSD-2-Clause 4 · BlueOak-1.0.0 3 · 0BSD 3 · Unlicense 2 · (MIT OR CC0-1.0) 2 · (Apache-2.0 AND BSD-3-Clause) 1 · MIT AND Apache-2.0 1 · Python-2.0 1 · CC-BY-4.0 1 · (MIT OR Apache-2.0) 1 · (BSD-3-Clause OR GPL-2.0) 1

**SWK OS app (web wrapper)** (shipped): MIT 10 · 0BSD 1

## Full list

### SWK OS (server and web app)

| Package | Version | Licence | Used in |
| --- | --- | --- | --- |
| @aws-sdk/checksums | 3.1001.1 | Apache-2.0 | shipped |
| @aws-sdk/client-s3 | 3.1147.0 | Apache-2.0 | shipped |
| @aws-sdk/core | 3.978.1 | Apache-2.0 | shipped |
| @aws-sdk/credential-provider-env | 3.972.72 | Apache-2.0 | shipped |
| @aws-sdk/credential-provider-http | 3.972.74 | Apache-2.0 | shipped |
| @aws-sdk/credential-provider-ini | 3.973.17 | Apache-2.0 | shipped |
| @aws-sdk/credential-provider-login | 3.972.79 | Apache-2.0 | shipped |
| @aws-sdk/credential-provider-node | 3.972.84 | Apache-2.0 | shipped |
| @aws-sdk/credential-provider-process | 3.972.72 | Apache-2.0 | shipped |
| @aws-sdk/credential-provider-sso | 3.973.16 | Apache-2.0 | shipped |
| @aws-sdk/credential-provider-web-identity | 3.972.78 | Apache-2.0 | shipped |
| @aws-sdk/middleware-sdk-s3 | 3.972.77 | Apache-2.0 | shipped |
| @aws-sdk/nested-clients | 3.997.46 | Apache-2.0 | shipped |
| @aws-sdk/signature-v4-multi-region | 3.996.47 | Apache-2.0 | shipped |
| @aws-sdk/token-providers | 3.1138.0 | Apache-2.0 | shipped |
| @aws-sdk/types | 3.974.6 | Apache-2.0 | shipped |
| @aws-sdk/xml-builder | 3.972.41 | Apache-2.0 | shipped |
| @aws/lambda-invoke-store | 0.3.0 | Apache-2.0 | shipped |
| @babel/code-frame | 7.29.7 | MIT | development only |
| @babel/compat-data | 7.29.7 | MIT | development only |
| @babel/core | 7.29.7 | MIT | development only |
| @babel/generator | 7.29.8 | MIT | development only |
| @babel/helper-compilation-targets | 7.29.7 | MIT | development only |
| @babel/helper-globals | 7.29.7 | MIT | development only |
| @babel/helper-module-imports | 7.29.7 | MIT | development only |
| @babel/helper-module-transforms | 7.29.7 | MIT | development only |
| @babel/helper-plugin-utils | 7.29.7 | MIT | development only |
| @babel/helper-string-parser | 7.29.7 | MIT | development only |
| @babel/helper-validator-identifier | 7.29.7 | MIT | development only |
| @babel/helper-validator-option | 7.29.7 | MIT | development only |
| @babel/helpers | 7.29.7 | MIT | development only |
| @babel/parser | 7.29.9 | MIT | development only |
| @babel/plugin-transform-react-jsx-self | 7.29.7 | MIT | development only |
| @babel/plugin-transform-react-jsx-source | 7.29.7 | MIT | development only |
| @babel/template | 7.29.7 | MIT | development only |
| @babel/traverse | 7.29.8 | MIT | development only |
| @babel/types | 7.29.8 | MIT | development only |
| @bufbuild/protobuf | 1.10.1 | (Apache-2.0 AND BSD-3-Clause) | shipped |
| @emnapi/core | 1.11.1 | MIT | development only |
| @emnapi/runtime | 1.11.1 | MIT | development only |
| @emnapi/wasi-threads | 1.2.2 | MIT | development only |
| @esbuild/aix-ppc64 | 0.25.12 | MIT | development only |
| @esbuild/aix-ppc64 | 0.28.2 | MIT | development only |
| @esbuild/android-arm | 0.25.12 | MIT | development only |
| @esbuild/android-arm | 0.28.2 | MIT | development only |
| @esbuild/android-arm64 | 0.25.12 | MIT | development only |
| @esbuild/android-arm64 | 0.28.2 | MIT | development only |
| @esbuild/android-x64 | 0.25.12 | MIT | development only |
| @esbuild/android-x64 | 0.28.2 | MIT | development only |
| @esbuild/darwin-arm64 | 0.25.12 | MIT | development only |
| @esbuild/darwin-arm64 | 0.28.2 | MIT | development only |
| @esbuild/darwin-x64 | 0.25.12 | MIT | development only |
| @esbuild/darwin-x64 | 0.28.2 | MIT | development only |
| @esbuild/freebsd-arm64 | 0.25.12 | MIT | development only |
| @esbuild/freebsd-arm64 | 0.28.2 | MIT | development only |
| @esbuild/freebsd-x64 | 0.25.12 | MIT | development only |
| @esbuild/freebsd-x64 | 0.28.2 | MIT | development only |
| @esbuild/linux-arm | 0.25.12 | MIT | development only |
| @esbuild/linux-arm | 0.28.2 | MIT | development only |
| @esbuild/linux-arm64 | 0.25.12 | MIT | development only |
| @esbuild/linux-arm64 | 0.28.2 | MIT | development only |
| @esbuild/linux-ia32 | 0.25.12 | MIT | development only |
| @esbuild/linux-ia32 | 0.28.2 | MIT | development only |
| @esbuild/linux-loong64 | 0.25.12 | MIT | development only |
| @esbuild/linux-loong64 | 0.28.2 | MIT | development only |
| @esbuild/linux-mips64el | 0.25.12 | MIT | development only |
| @esbuild/linux-mips64el | 0.28.2 | MIT | development only |
| @esbuild/linux-ppc64 | 0.25.12 | MIT | development only |
| @esbuild/linux-ppc64 | 0.28.2 | MIT | development only |
| @esbuild/linux-riscv64 | 0.25.12 | MIT | development only |
| @esbuild/linux-riscv64 | 0.28.2 | MIT | development only |
| @esbuild/linux-s390x | 0.25.12 | MIT | development only |
| @esbuild/linux-s390x | 0.28.2 | MIT | development only |
| @esbuild/linux-x64 | 0.25.12 | MIT | development only |
| @esbuild/linux-x64 | 0.28.2 | MIT | development only |
| @esbuild/netbsd-arm64 | 0.25.12 | MIT | development only |
| @esbuild/netbsd-arm64 | 0.28.2 | MIT | development only |
| @esbuild/netbsd-x64 | 0.25.12 | MIT | development only |
| @esbuild/netbsd-x64 | 0.28.2 | MIT | development only |
| @esbuild/openbsd-arm64 | 0.25.12 | MIT | development only |
| @esbuild/openbsd-arm64 | 0.28.2 | MIT | development only |
| @esbuild/openbsd-x64 | 0.25.12 | MIT | development only |
| @esbuild/openbsd-x64 | 0.28.2 | MIT | development only |
| @esbuild/openharmony-arm64 | 0.25.12 | MIT | development only |
| @esbuild/openharmony-arm64 | 0.28.2 | MIT | development only |
| @esbuild/sunos-x64 | 0.25.12 | MIT | development only |
| @esbuild/sunos-x64 | 0.28.2 | MIT | development only |
| @esbuild/win32-arm64 | 0.25.12 | MIT | development only |
| @esbuild/win32-arm64 | 0.28.2 | MIT | development only |
| @esbuild/win32-ia32 | 0.25.12 | MIT | development only |
| @esbuild/win32-ia32 | 0.28.2 | MIT | development only |
| @esbuild/win32-x64 | 0.25.12 | MIT | development only |
| @esbuild/win32-x64 | 0.28.2 | MIT | development only |
| @fastify/accept-negotiator | 2.1.0 | MIT | shipped |
| @fastify/ajv-compiler | 4.0.6 | MIT | shipped |
| @fastify/busboy | 3.2.2 | MIT | shipped |
| @fastify/cookie | 11.1.2 | MIT | shipped |
| @fastify/deepmerge | 3.2.2 | MIT | shipped |
| @fastify/error | 4.2.0 | MIT | shipped |
| @fastify/fast-json-stringify-compiler | 5.1.0 | MIT | shipped |
| @fastify/forwarded | 3.0.2 | MIT | shipped |
| @fastify/helmet | 13.1.1 | MIT | shipped |
| @fastify/merge-json-schemas | 0.2.1 | MIT | shipped |
| @fastify/multipart | 9.4.0 | MIT | shipped |
| @fastify/proxy-addr | 5.1.1 | MIT | shipped |
| @fastify/rate-limit | 10.3.0 | MIT | shipped |
| @fastify/send | 4.2.1 | MIT | shipped |
| @fastify/static | 10.1.12 | MIT | shipped |
| @fontsource-variable/bricolage-grotesque | 5.3.0 | OFL-1.1 | shipped |
| @fontsource-variable/geist | 5.3.0 | OFL-1.1 | shipped |
| @fontsource-variable/geist-mono | 5.3.0 | OFL-1.1 | shipped |
| @fontsource-variable/jetbrains-mono | 5.3.0 | OFL-1.1 | shipped |
| @fontsource-variable/manrope | 5.3.0 | OFL-1.1 | shipped |
| @fontsource/bebas-neue | 5.3.1 | OFL-1.1 | shipped |
| @fontsource/bodoni-moda | 5.3.1 | OFL-1.1 | shipped |
| @fontsource/cinzel | 5.3.1 | OFL-1.1 | shipped |
| @fontsource/cormorant-garamond | 5.3.1 | OFL-1.1 | shipped |
| @fontsource/fraunces | 5.3.2 | OFL-1.1 | shipped |
| @fontsource/instrument-sans | 5.3.0 | OFL-1.1 | development only |
| @fontsource/instrument-serif | 5.3.0 | OFL-1.1 | shipped |
| @fontsource/italiana | 5.3.1 | OFL-1.1 | shipped |
| @fontsource/marcellus | 5.3.1 | OFL-1.1 | shipped |
| @fontsource/noto-sans-arabic | 5.3.0 | OFL-1.1 | development only |
| @fontsource/playfair-display | 5.3.1 | OFL-1.1 | shipped |
| @fontsource/plus-jakarta-sans | 5.3.0 | OFL-1.1 | development only |
| @fontsource/syncopate | 5.3.1 | Apache-2.0 | shipped |
| @fontsource/unbounded | 5.3.1 | OFL-1.1 | shipped |
| @google/model-viewer | 4.4.0 | Apache-2.0 | shipped |
| @isaacs/nonrecursive-glob-match | 1.1.0 | BlueOak-1.0.0 | shipped |
| @jridgewell/gen-mapping | 0.3.13 | MIT | development only |
| @jridgewell/remapping | 2.3.5 | MIT | development only |
| @jridgewell/resolve-uri | 3.1.2 | MIT | development only |
| @jridgewell/sourcemap-codec | 1.6.0 | MIT | development only |
| @jridgewell/trace-mapping | 0.3.31 | MIT | development only |
| @lit-labs/ssr-dom-shim | 1.6.0 | BSD-3-Clause | shipped |
| @lit/reactive-element | 2.1.2 | BSD-3-Clause | shipped |
| @livekit/mutex | 1.1.1 | Apache-2.0 | shipped |
| @livekit/protocol | 1.54.2 | Apache-2.0 | shipped |
| @lukeed/ms | 2.0.2 | MIT | shipped |
| @monogrid/gainmap-js | 3.7.5 | MIT | shipped |
| @napi-rs/canvas | 1.2.0 | MIT | shipped |
| @napi-rs/canvas | 0.1.100 | MIT | shipped |
| @napi-rs/canvas-android-arm64 | 1.2.0 | MIT | shipped |
| @napi-rs/canvas-android-arm64 | 0.1.100 | MIT | shipped |
| @napi-rs/canvas-darwin-arm64 | 1.2.0 | MIT | shipped |
| @napi-rs/canvas-darwin-arm64 | 0.1.100 | MIT | shipped |
| @napi-rs/canvas-darwin-x64 | 1.2.0 | MIT | shipped |
| @napi-rs/canvas-darwin-x64 | 0.1.100 | MIT | shipped |
| @napi-rs/canvas-linux-arm-gnueabihf | 1.2.0 | MIT | shipped |
| @napi-rs/canvas-linux-arm-gnueabihf | 0.1.100 | MIT | shipped |
| @napi-rs/canvas-linux-arm64-gnu | 1.2.0 | MIT | shipped |
| @napi-rs/canvas-linux-arm64-gnu | 0.1.100 | MIT | shipped |
| @napi-rs/canvas-linux-arm64-musl | 1.2.0 | MIT | shipped |
| @napi-rs/canvas-linux-arm64-musl | 0.1.100 | MIT | shipped |
| @napi-rs/canvas-linux-riscv64-gnu | 1.2.0 | MIT | shipped |
| @napi-rs/canvas-linux-riscv64-gnu | 0.1.100 | MIT | shipped |
| @napi-rs/canvas-linux-x64-gnu | 1.2.0 | MIT | shipped |
| @napi-rs/canvas-linux-x64-gnu | 0.1.100 | MIT | shipped |
| @napi-rs/canvas-linux-x64-musl | 1.2.0 | MIT | shipped |
| @napi-rs/canvas-linux-x64-musl | 0.1.100 | MIT | shipped |
| @napi-rs/canvas-win32-arm64-msvc | 1.2.0 | MIT | shipped |
| @napi-rs/canvas-win32-arm64-msvc | 0.1.100 | MIT | shipped |
| @napi-rs/canvas-win32-x64-msvc | 1.2.0 | MIT | shipped |
| @napi-rs/canvas-win32-x64-msvc | 0.1.100 | MIT | shipped |
| @napi-rs/lzma-linux-x64-gnu | 1.5.1 | MIT | development only |
| @napi-rs/wasm-runtime | 1.1.4 | MIT | development only |
| @pdf-lib/standard-fonts | 1.0.0 | MIT | shipped |
| @pdf-lib/upng | 1.0.1 | MIT | shipped |
| @pinojs/redact | 0.4.0 | MIT | shipped |
| @radix-ui/react-compose-refs | 1.1.5 | MIT | shipped |
| @radix-ui/react-slot | 1.4.0 | MIT | shipped |
| @reduxjs/toolkit | 2.13.0 | MIT | development only |
| @rolldown/pluginutils | 1.0.0-rc.3 | MIT | development only |
| @rollup/rollup-android-arm-eabi | 4.64.1 | MIT | development only |
| @rollup/rollup-android-arm64 | 4.64.1 | MIT | development only |
| @rollup/rollup-darwin-arm64 | 4.64.1 | MIT | development only |
| @rollup/rollup-darwin-x64 | 4.64.1 | MIT | development only |
| @rollup/rollup-freebsd-arm64 | 4.64.1 | MIT | development only |
| @rollup/rollup-freebsd-x64 | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-arm-gnueabihf | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-arm-musleabihf | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-arm64-gnu | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-arm64-musl | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-loong64-gnu | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-loong64-musl | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-ppc64-gnu | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-ppc64-musl | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-riscv64-gnu | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-riscv64-musl | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-s390x-gnu | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-x64-gnu | 4.64.1 | MIT | development only |
| @rollup/rollup-linux-x64-musl | 4.64.1 | MIT | development only |
| @rollup/rollup-openbsd-x64 | 4.64.1 | MIT | development only |
| @rollup/rollup-openharmony-arm64 | 4.64.1 | MIT | development only |
| @rollup/rollup-win32-arm64-msvc | 4.64.1 | MIT | development only |
| @rollup/rollup-win32-ia32-msvc | 4.64.1 | MIT | development only |
| @rollup/rollup-win32-x64-gnu | 4.64.1 | MIT | development only |
| @rollup/rollup-win32-x64-msvc | 4.64.1 | MIT | development only |
| @smithy/core | 3.35.1 | Apache-2.0 | shipped |
| @smithy/credential-provider-imds | 4.5.2 | Apache-2.0 | shipped |
| @smithy/fetch-http-handler | 5.8.0 | Apache-2.0 | shipped |
| @smithy/node-http-handler | 4.12.1 | Apache-2.0 | shipped |
| @smithy/signature-v4 | 5.7.4 | Apache-2.0 | shipped |
| @smithy/types | 4.19.0 | Apache-2.0 | shipped |
| @standard-schema/spec | 1.1.0 | MIT | development only |
| @standard-schema/utils | 0.3.0 | MIT | development only |
| @tailwindcss/node | 4.3.3 | MIT | development only |
| @tailwindcss/oxide | 4.3.3 | MIT | development only |
| @tailwindcss/oxide-android-arm64 | 4.3.3 | MIT | development only |
| @tailwindcss/oxide-darwin-arm64 | 4.3.3 | MIT | development only |
| @tailwindcss/oxide-darwin-x64 | 4.3.3 | MIT | development only |
| @tailwindcss/oxide-freebsd-x64 | 4.3.3 | MIT | development only |
| @tailwindcss/oxide-linux-arm-gnueabihf | 4.3.3 | MIT | development only |
| @tailwindcss/oxide-linux-arm64-gnu | 4.3.3 | MIT | development only |
| @tailwindcss/oxide-linux-arm64-musl | 4.3.3 | MIT | development only |
| @tailwindcss/oxide-linux-x64-gnu | 4.3.3 | MIT | development only |
| @tailwindcss/oxide-linux-x64-musl | 4.3.3 | MIT | development only |
| @tailwindcss/oxide-wasm32-wasi | 4.3.3 | MIT | development only |
| @tailwindcss/oxide-win32-arm64-msvc | 4.3.3 | MIT | development only |
| @tailwindcss/oxide-win32-x64-msvc | 4.3.3 | MIT | development only |
| @tailwindcss/vite | 4.3.3 | MIT | development only |
| @tanstack/query-core | 5.104.1 | MIT | development only |
| @tanstack/react-query | 5.104.1 | MIT | development only |
| @tesseract.js-data/ara | 1.0.0 | MIT | shipped |
| @tesseract.js-data/eng | 1.0.0 | MIT | shipped |
| @tybys/wasm-util | 0.10.2 | MIT | development only |
| @types/babel__core | 7.20.5 | MIT | development only |
| @types/babel__generator | 7.27.0 | MIT | development only |
| @types/babel__template | 7.4.4 | MIT | development only |
| @types/babel__traverse | 7.28.0 | MIT | development only |
| @types/better-sqlite3 | 7.6.13 | MIT | development only |
| @types/d3-array | 3.2.2 | MIT | development only |
| @types/d3-color | 3.1.3 | MIT | development only |
| @types/d3-ease | 3.0.2 | MIT | development only |
| @types/d3-interpolate | 3.0.4 | MIT | development only |
| @types/d3-path | 3.1.1 | MIT | development only |
| @types/d3-scale | 4.0.9 | MIT | development only |
| @types/d3-shape | 3.2.0 | MIT | development only |
| @types/d3-time | 3.0.4 | MIT | development only |
| @types/d3-timer | 3.0.2 | MIT | development only |
| @types/dom-mediacapture-record | 1.0.22 | MIT | shipped |
| @types/estree | 1.0.9 | MIT | development only |
| @types/geojson | 7946.0.16 | MIT | development only |
| @types/leaflet | 1.9.22 | MIT | development only |
| @types/node | 22.20.5 | MIT | development only |
| @types/node | 26.6.6 | MIT | shipped |
| @types/nodemailer | 7.0.12 | MIT | development only |
| @types/qrcode | 1.5.6 | MIT | development only |
| @types/react | 19.3.0 | MIT | shipped |
| @types/react-dom | 19.3.0 | MIT | development only |
| @types/sanitize-html | 2.16.2 | MIT | development only |
| @types/sdp-transform | 2.15.0 | MIT | shipped |
| @types/trusted-types | 2.0.7 | MIT | shipped |
| @types/use-sync-external-store | 0.0.6 | MIT | development only |
| @types/web-push | 3.6.4 | MIT | development only |
| @vitejs/plugin-react | 5.2.0 | MIT | development only |
| @xmldom/xmldom | 0.8.15 | MIT | shipped |
| abstract-logging | 2.0.1 | MIT | shipped |
| agent-base | 9.0.0 | MIT | shipped |
| ajv | 8.20.0 | MIT | shipped |
| ajv-formats | 3.0.1 | MIT | shipped |
| ansi-regex | 5.0.1 | MIT | shipped |
| ansi-styles | 4.3.0 | MIT | shipped |
| argparse | 1.0.10 | MIT | shipped |
| asn1.js | 5.4.1 | MIT | shipped |
| atomic-sleep | 1.0.0 | MIT | shipped |
| avvio | 9.3.0 | MIT | shipped |
| balanced-match | 4.0.4 | MIT | shipped |
| base64-js | 1.5.1 | MIT | shipped |
| baseline-browser-mapping | 2.11.27 | Apache-2.0 | development only |
| better-sqlite3 | 12.11.1 | MIT | shipped |
| bindings | 1.5.0 | MIT | shipped |
| bl | 4.1.0 | MIT | shipped |
| bmp-js | 0.1.0 | MIT | shipped |
| bn.js | 4.12.5 | MIT | shipped |
| bowser | 2.14.1 | MIT | shipped |
| brace-expansion | 5.1.0 | MIT | shipped |
| browserslist | 4.29.3 | MIT | development only |
| buffer | 5.7.1 | MIT | shipped |
| buffer-equal-constant-time | 1.0.1 | BSD-3-Clause | shipped |
| camelcase | 5.3.1 | MIT | shipped |
| caniuse-lite | 1.0.30001815 | CC-BY-4.0 | development only |
| chalk | 4.1.2 | MIT | development only |
| chownr | 1.1.4 | ISC | shipped |
| cliui | 8.0.1 | ISC | development only |
| cliui | 6.0.0 | ISC | shipped |
| clsx | 2.1.1 | MIT | shipped |
| color-convert | 2.0.1 | MIT | shipped |
| color-name | 1.1.4 | MIT | shipped |
| concurrently | 9.2.5 | MIT | development only |
| content-disposition | 3.0.0 | MIT | shipped |
| convert-source-map | 2.0.0 | MIT | development only |
| cookie | 2.0.1 | MIT | shipped |
| cookie | 1.1.1 | MIT | shipped |
| core-util-is | 1.0.3 | MIT | shipped |
| csstype | 3.2.3 | MIT | shipped |
| d3-array | 3.2.4 | ISC | development only |
| d3-color | 3.1.0 | ISC | development only |
| d3-ease | 3.0.1 | BSD-3-Clause | development only |
| d3-format | 3.1.2 | ISC | development only |
| d3-interpolate | 3.0.1 | ISC | development only |
| d3-path | 3.1.0 | ISC | development only |
| d3-scale | 4.0.2 | ISC | development only |
| d3-shape | 3.2.0 | ISC | development only |
| d3-time | 3.1.0 | ISC | development only |
| d3-time-format | 4.1.0 | ISC | development only |
| d3-timer | 3.0.1 | ISC | development only |
| dayjs | 1.11.23 | MIT | shipped |
| debug | 4.4.3 | MIT | shipped |
| decamelize | 1.2.0 | MIT | shipped |
| decimal.js-light | 2.5.1 | MIT | development only |
| decompress-response | 6.0.0 | MIT | shipped |
| deep-extend | 0.6.0 | MIT | shipped |
| depd | 2.0.0 | MIT | shipped |
| dequal | 2.0.3 | MIT | shipped |
| detect-libc | 2.1.2 | Apache-2.0 | shipped |
| dijkstrajs | 1.0.3 | MIT | shipped |
| dingbat-to-unicode | 1.0.2 | BSD-2-Clause | shipped |
| docx | 9.16.0 | MIT | shipped |
| dom-serializer | 3.2.0 | MIT | shipped |
| domelementtype | 3.0.0 | BSD-2-Clause | shipped |
| domhandler | 6.0.1 | BSD-2-Clause | shipped |
| dompurify | 3.5.2 | (MPL-2.0 OR Apache-2.0) | development only |
| domutils | 4.1.2 | BSD-2-Clause | shipped |
| duck | 0.1.12 | BSD | shipped |
| ecdsa-sig-formatter | 1.0.11 | Apache-2.0 | shipped |
| electron-to-chromium | 1.5.449 | ISC | development only |
| embla-carousel | 8.6.0 | MIT | shipped |
| embla-carousel-react | 8.6.0 | MIT | shipped |
| embla-carousel-reactive-utils | 8.6.0 | MIT | shipped |
| emoji-regex | 8.0.0 | MIT | shipped |
| end-of-stream | 1.4.5 | MIT | shipped |
| enhanced-resolve | 5.26.0 | MIT | development only |
| entities | 9.0.0 | BSD-2-Clause | shipped |
| entities | 8.1.0 | BSD-2-Clause | shipped |
| es-toolkit | 1.54.0 | MIT | development only |
| esbuild | 0.25.12 | MIT | development only |
| esbuild | 0.28.2 | MIT | development only |
| escalade | 3.2.0 | MIT | development only |
| escape-html | 1.0.3 | MIT | shipped |
| escape-string-regexp | 4.0.0 | MIT | shipped |
| eventemitter3 | 5.0.4 | MIT | development only |
| events | 3.3.0 | MIT | shipped |
| expand-template | 2.0.3 | (MIT OR WTFPL) | shipped |
| fast-decode-uri-component | 1.0.1 | MIT | shipped |
| fast-deep-equal | 3.1.3 | MIT | shipped |
| fast-json-stringify | 7.0.1 | MIT | shipped |
| fast-querystring | 1.1.2 | MIT | shipped |
| fast-uri | 3.1.9 | BSD-3-Clause | shipped |
| fast-uri | 4.2.3 | BSD-3-Clause | shipped |
| fastify | 5.12.7 | MIT | shipped |
| fastify-plugin | 5.1.0 | MIT | shipped |
| fastify-plugin | 6.0.0 | MIT | shipped |
| fastq | 1.20.3 | ISC | shipped |
| fdir | 6.5.0 | MIT | development only |
| fflate | 0.8.3 | MIT | shipped |
| file-uri-to-path | 1.0.0 | MIT | shipped |
| find-my-way | 9.9.0 | MIT | shipped |
| find-up | 4.1.0 | MIT | shipped |
| framer-motion | 14.6.0 | MIT | shipped |
| fs-constants | 1.0.0 | MIT | shipped |
| fsevents | 2.3.3 | MIT | development only |
| gensync | 1.0.0-beta.2 | MIT | development only |
| get-caller-file | 2.0.5 | ISC | shipped |
| github-from-package | 0.0.0 | MIT | shipped |
| glob | 14.0.6 | BlueOak-1.0.0 | shipped |
| graceful-fs | 4.2.11 | ISC | shipped |
| has-flag | 4.0.0 | MIT | development only |
| helmet | 8.3.0 | MIT | shipped |
| htmlparser2 | 12.0.0 | MIT | shipped |
| http_ece | 1.2.1 | MIT | shipped |
| http-errors | 2.0.1 | MIT | shipped |
| https-proxy-agent | 9.1.0 | MIT | shipped |
| idb-keyval | 6.3.0 | Apache-2.0 | shipped |
| ieee754 | 1.2.1 | BSD-3-Clause | shipped |
| immediate | 3.0.6 | MIT | shipped |
| immer | 11.1.21 | MIT | development only |
| inherits | 2.0.4 | ISC | shipped |
| ini | 1.3.8 | ISC | shipped |
| internmap | 2.0.3 | ISC | development only |
| ipaddr.js | 2.5.0 | MIT | shipped |
| is-fullwidth-code-point | 3.0.0 | MIT | shipped |
| is-plain-object | 5.1.0 | MIT | shipped |
| is-promise | 2.2.2 | MIT | shipped |
| is-url | 1.2.4 | MIT | shipped |
| isarray | 1.0.0 | MIT | shipped |
| jiti | 2.7.0 | MIT | development only |
| jose | 6.3.0 | MIT | shipped |
| js-tokens | 4.0.0 | MIT | development only |
| jsesc | 3.1.0 | MIT | development only |
| json-schema-ref-resolver | 3.0.0 | MIT | shipped |
| json-schema-traverse | 1.0.0 | MIT | shipped |
| json5 | 2.2.3 | MIT | development only |
| jsqr | 1.4.0 | Apache-2.0 | shipped |
| jszip | 3.10.2 | (MIT OR GPL-3.0-or-later) | shipped |
| jwa | 2.0.1 | MIT | shipped |
| jws | 4.0.1 | MIT | shipped |
| launder | 1.7.3 | MIT | shipped |
| leaflet | 1.9.4 | BSD-2-Clause | shipped |
| lie | 3.3.0 | MIT | shipped |
| light-my-request | 6.6.0 | BSD-3-Clause | shipped |
| lightningcss | 1.32.0 | MPL-2.0 | development only |
| lightningcss-android-arm64 | 1.32.0 | MPL-2.0 | development only |
| lightningcss-darwin-arm64 | 1.32.0 | MPL-2.0 | development only |
| lightningcss-darwin-x64 | 1.32.0 | MPL-2.0 | development only |
| lightningcss-freebsd-x64 | 1.32.0 | MPL-2.0 | development only |
| lightningcss-linux-arm-gnueabihf | 1.32.0 | MPL-2.0 | development only |
| lightningcss-linux-arm64-gnu | 1.32.0 | MPL-2.0 | development only |
| lightningcss-linux-arm64-musl | 1.32.0 | MPL-2.0 | development only |
| lightningcss-linux-x64-gnu | 1.32.0 | MPL-2.0 | development only |
| lightningcss-linux-x64-musl | 1.32.0 | MPL-2.0 | development only |
| lightningcss-win32-arm64-msvc | 1.32.0 | MPL-2.0 | development only |
| lightningcss-win32-x64-msvc | 1.32.0 | MPL-2.0 | development only |
| lit | 3.3.3 | BSD-3-Clause | shipped |
| lit-element | 4.2.2 | BSD-3-Clause | shipped |
| lit-html | 3.3.3 | BSD-3-Clause | shipped |
| livekit-client | 2.26.2 | Apache-2.0 | shipped |
| locate-path | 5.0.0 | MIT | shipped |
| loglevel | 1.9.2 | MIT | shipped |
| lop | 0.4.2 | BSD-2-Clause | shipped |
| lru-cache | 5.1.1 | ISC | development only |
| lru-cache | 11.5.3 | BlueOak-1.0.0 | shipped |
| lucide-react | 0.552.0 | ISC | development only |
| machina | 7.0.1 | MIT | shipped |
| magic-string | 0.30.21 | MIT | development only |
| mammoth | 1.13.0 | BSD-2-Clause | shipped |
| mime | 3.0.0 | MIT | shipped |
| mimic-response | 3.1.0 | MIT | shipped |
| minimalistic-assert | 1.0.1 | ISC | shipped |
| minimatch | 11.0.12 | BlueOak-1.0.0 | shipped |
| minimist | 1.2.8 | MIT | shipped |
| minipass | 7.1.3 | BlueOak-1.0.0 | shipped |
| mkdirp-classic | 0.5.3 | MIT | shipped |
| motion | 14.6.0 | MIT | shipped |
| motion-dom | 14.6.0 | MIT | shipped |
| motion-utils | 14.6.0 | MIT | shipped |
| ms | 2.1.3 | MIT | shipped |
| nanoid | 6.0.2 | MIT | shipped |
| nanoid | 3.3.20 | MIT | shipped |
| napi-build-utils | 2.0.0 | MIT | shipped |
| node-abi | 3.97.0 | MIT | shipped |
| node-fetch | 2.7.0 | MIT | shipped |
| node-int64 | 0.4.0 | MIT | shipped |
| node-releases | 2.0.57 | MIT | development only |
| nodemailer | 10.2.1 | MIT-0 | shipped |
| on-exit-leak-free | 2.1.2 | MIT | shipped |
| once | 1.4.0 | ISC | shipped |
| opencollective-postinstall | 2.0.3 | MIT | shipped |
| option | 0.2.4 | BSD-2-Clause | shipped |
| p-limit | 2.3.0 | MIT | shipped |
| p-locate | 4.1.0 | MIT | shipped |
| p-try | 2.2.0 | MIT | shipped |
| pako | 1.0.11 | (MIT AND Zlib) | shipped |
| path-exists | 4.0.0 | MIT | shipped |
| path-scurry | 3.0.0 | BlueOak-1.0.0 | shipped |
| pdf-lib | 1.17.1 | MIT | shipped |
| pdfjs-dist | 5.4.296 | Apache-2.0 | shipped |
| pg | 8.23.1 | MIT | shipped |
| pg-cloudflare | 1.4.1 | MIT | shipped |
| pg-connection-string | 2.14.1 | MIT | shipped |
| pg-int8 | 1.0.1 | ISC | shipped |
| pg-pool | 3.14.0 | MIT | shipped |
| pg-protocol | 1.16.1 | MIT | shipped |
| pg-types | 2.2.0 | MIT | shipped |
| pgpass | 1.0.5 | MIT | shipped |
| picocolors | 1.1.1 | ISC | shipped |
| picomatch | 4.0.7 | MIT | development only |
| pino | 10.4.0 | MIT | shipped |
| pino-abstract-transport | 3.0.0 | MIT | shipped |
| pino-std-serializers | 7.1.0 | MIT | shipped |
| playwright-core | 1.63.0 | Apache-2.0 | shipped |
| pngjs | 5.0.0 | MIT | shipped |
| postcss | 8.5.29 | MIT | shipped |
| postgres-array | 2.0.0 | MIT | shipped |
| postgres-bytea | 1.0.1 | MIT | shipped |
| postgres-date | 1.0.7 | MIT | shipped |
| postgres-interval | 1.2.0 | MIT | shipped |
| prebuild-install | 7.1.3 | MIT | shipped |
| process-nextick-args | 2.0.1 | MIT | shipped |
| process-warning | 4.0.1 | MIT | shipped |
| process-warning | 5.1.0 | MIT | shipped |
| promise-worker-transferable | 1.0.4 | Apache-2.0 | shipped |
| proxy-agent-negotiate | 1.1.0 | MIT | shipped |
| pump | 3.0.4 | MIT | shipped |
| qrcode | 1.5.4 | MIT | shipped |
| quick-format-unescaped | 4.0.4 | MIT | shipped |
| rc | 1.2.8 | (BSD-2-Clause OR MIT OR Apache-2.0) | shipped |
| react | 19.3.0 | MIT | shipped |
| react-dom | 19.3.0 | MIT | shipped |
| react-is | 19.3.0 | MIT | development only |
| react-redux | 9.3.0 | MIT | development only |
| react-refresh | 0.18.0 | MIT | development only |
| react-router | 7.18.8 | MIT | development only |
| react-router-dom | 7.18.8 | MIT | development only |
| read-excel-file | 9.3.17 | MIT | shipped |
| readable-stream | 2.3.8 | MIT | shipped |
| readable-stream | 3.6.2 | MIT | shipped |
| real-require | 1.0.0 | MIT | shipped |
| recharts | 3.10.1 | MIT | development only |
| redux | 5.0.1 | MIT | development only |
| redux-thunk | 3.1.0 | MIT | development only |
| regenerator-runtime | 0.13.11 | MIT | shipped |
| require-directory | 2.1.1 | MIT | shipped |
| require-from-string | 2.0.2 | MIT | shipped |
| require-main-filename | 2.0.0 | ISC | shipped |
| reselect | 5.2.0 | MIT | development only |
| ret | 0.5.0 | MIT | shipped |
| reusify | 1.1.0 | MIT | shipped |
| rfdc | 1.4.1 | MIT | shipped |
| rollup | 4.64.1 | MIT | development only |
| rxjs | 7.8.2 | Apache-2.0 | shipped |
| safe-buffer | 5.1.2 | MIT | shipped |
| safe-buffer | 5.2.1 | MIT | shipped |
| safe-regex2 | 5.1.1 | MIT | shipped |
| safe-stable-stringify | 2.5.0 | MIT | shipped |
| safer-buffer | 2.1.2 | MIT | shipped |
| sanitize-html | 2.19.0 | MIT | shipped |
| saxen | 11.2.0 | MIT | shipped |
| scheduler | 0.28.0 | MIT | shipped |
| sdp | 3.2.3 | MIT | shipped |
| sdp-transform | 2.15.0 | MIT | shipped |
| secure-json-parse | 4.1.0 | BSD-3-Clause | shipped |
| semver | 7.8.6 | ISC | shipped |
| semver | 6.3.2 | ISC | development only |
| set-blocking | 2.0.0 | ISC | shipped |
| set-cookie-parser | 2.7.2 | MIT | shipped |
| setimmediate | 1.0.5 | MIT | shipped |
| setprototypeof | 1.2.0 | ISC | shipped |
| shell-quote | 1.12.0 | MIT | development only |
| simple-concat | 1.0.1 | MIT | shipped |
| simple-get | 4.0.1 | MIT | shipped |
| sip.js | 0.21.2 | MIT | shipped |
| sonic-boom | 4.2.1 | MIT | shipped |
| source-map-js | 1.2.2 | BSD-3-Clause | shipped |
| split2 | 4.2.0 | ISC | shipped |
| sprintf-js | 1.0.3 | BSD-3-Clause | shipped |
| statuses | 2.0.2 | MIT | shipped |
| string_decoder | 1.1.1 | MIT | shipped |
| string_decoder | 1.3.0 | MIT | shipped |
| string-width | 4.2.3 | MIT | shipped |
| strip-ansi | 6.0.1 | MIT | shipped |
| strip-json-comments | 2.0.1 | MIT | shipped |
| supports-color | 7.2.0 | MIT | development only |
| supports-color | 8.1.1 | MIT | development only |
| tailwind-merge | 3.7.1 | MIT | shipped |
| tailwindcss | 4.3.3 | MIT | development only |
| tapable | 2.3.3 | MIT | development only |
| tar-fs | 2.1.5 | MIT | shipped |
| tar-stream | 2.2.0 | MIT | shipped |
| tesseract.js | 7.0.0 | Apache-2.0 | shipped |
| tesseract.js-core | 7.0.0 | Apache-2.0 | shipped |
| thread-stream | 4.2.0 | MIT | shipped |
| three | 0.183.2 | MIT | shipped |
| tiny-invariant | 1.3.3 | MIT | development only |
| tinyglobby | 0.2.17 | MIT | development only |
| toad-cache | 3.7.4 | MIT | shipped |
| toidentifier | 1.0.1 | MIT | shipped |
| tr46 | 0.0.3 | MIT | shipped |
| tree-kill | 1.2.2 | MIT | development only |
| tslib | 2.8.1 | 0BSD | development only |
| tslib | 1.14.1 | 0BSD | shipped |
| tsx | 4.23.15 | MIT | development only |
| tunnel-agent | 0.6.0 | Apache-2.0 | shipped |
| typed-emitter | 2.1.0 | MIT | shipped |
| typescript | 5.9.3 | Apache-2.0 | development only |
| underscore | 1.13.8 | MIT | shipped |
| undici-types | 8.9.0 | MIT | shipped |
| undici-types | 6.21.0 | MIT | development only |
| unzipper-esm | 0.13.3 | MIT | shipped |
| update-browserslist-db | 1.3.3 | MIT | development only |
| use-sync-external-store | 1.7.0 | MIT | development only |
| util-deprecate | 1.0.2 | MIT | shipped |
| victory-vendor | 37.3.6 | MIT AND ISC | development only |
| vite | 7.3.8 | MIT | development only |
| wasm-feature-detect | 1.10.1 | Apache-2.0 | shipped |
| web-push | 4.0.0 | MPL-2.0 | shipped |
| webidl-conversions | 3.0.1 | BSD-2-Clause | shipped |
| webrtc-adapter | 9.0.6 | BSD-3-Clause | shipped |
| whatwg-url | 5.0.0 | MIT | shipped |
| which-module | 2.0.1 | ISC | shipped |
| worker-f | 0.1.24 | MIT | shipped |
| wrap-ansi | 6.2.0 | MIT | shipped |
| wrap-ansi | 7.0.0 | MIT | development only |
| wrappy | 1.0.2 | ISC | shipped |
| xmlbuilder | 10.1.1 | MIT | shipped |
| xtend | 4.0.2 | MIT | shipped |
| y18n | 4.0.3 | ISC | shipped |
| y18n | 5.0.8 | ISC | development only |
| yallist | 3.1.1 | ISC | development only |
| yargs | 15.4.1 | MIT | shipped |
| yargs | 17.7.2 | MIT | development only |
| yargs-parser | 18.1.3 | ISC | shipped |
| yargs-parser | 21.1.1 | ISC | development only |
| zlibjs | 0.3.1 | MIT | shipped |
| zod | 4.6.7 | MIT | shipped |

### SWK OS app (native)

| Package | Version | Licence | Used in |
| --- | --- | --- | --- |
| @babel/code-frame | 7.29.17 | MIT | shipped |
| @babel/compat-data | 7.29.17 | MIT | shipped |
| @babel/core | 7.29.16 | MIT | shipped |
| @babel/generator | 7.29.17 | MIT | shipped |
| @babel/helper-annotate-as-pure | 7.29.17 | MIT | shipped |
| @babel/helper-compilation-targets | 7.29.17 | MIT | shipped |
| @babel/helper-create-class-features-plugin | 7.29.17 | MIT | shipped |
| @babel/helper-create-regexp-features-plugin | 7.29.14 | MIT | shipped |
| @babel/helper-define-polyfill-provider | 0.6.8 | MIT | shipped |
| @babel/helper-globals | 7.29.17 | MIT | shipped |
| @babel/helper-member-expression-to-functions | 7.29.17 | MIT | shipped |
| @babel/helper-module-imports | 7.29.17 | MIT | shipped |
| @babel/helper-module-transforms | 7.29.16 | MIT | shipped |
| @babel/helper-optimise-call-expression | 7.29.17 | MIT | shipped |
| @babel/helper-plugin-utils | 7.29.17 | MIT | shipped |
| @babel/helper-remap-async-to-generator | 7.29.7 | MIT | shipped |
| @babel/helper-replace-supers | 7.29.17 | MIT | shipped |
| @babel/helper-skip-transparent-expression-wrappers | 7.29.17 | MIT | shipped |
| @babel/helper-string-parser | 7.29.17 | MIT | shipped |
| @babel/helper-validator-identifier | 7.29.17 | MIT | shipped |
| @babel/helper-validator-option | 7.29.17 | MIT | shipped |
| @babel/helper-wrap-function | 7.29.15 | MIT | shipped |
| @babel/helpers | 7.29.16 | MIT | shipped |
| @babel/parser | 7.29.17 | MIT | shipped |
| @babel/plugin-proposal-decorators | 7.29.17 | MIT | shipped |
| @babel/plugin-proposal-export-default-from | 7.29.15 | MIT | shipped |
| @babel/plugin-syntax-decorators | 7.29.17 | MIT | shipped |
| @babel/plugin-syntax-dynamic-import | 7.8.3 | MIT | shipped |
| @babel/plugin-syntax-export-default-from | 7.29.7 | MIT | shipped |
| @babel/plugin-syntax-flow | 7.29.7 | MIT | shipped |
| @babel/plugin-syntax-jsx | 7.29.17 | MIT | shipped |
| @babel/plugin-syntax-nullish-coalescing-operator | 7.8.3 | MIT | shipped |
| @babel/plugin-syntax-optional-chaining | 7.8.3 | MIT | shipped |
| @babel/plugin-syntax-typescript | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-arrow-functions | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-async-generator-functions | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-async-to-generator | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-block-scoping | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-class-properties | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-class-static-block | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-classes | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-destructuring | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-export-namespace-from | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-flow-strip-types | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-for-of | 7.29.15 | MIT | shipped |
| @babel/plugin-transform-logical-assignment-operators | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-modules-commonjs | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-named-capturing-groups-regex | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-nullish-coalescing-operator | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-object-rest-spread | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-optional-catch-binding | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-optional-chaining | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-parameters | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-private-methods | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-private-property-in-object | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-react-display-name | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-react-jsx | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-react-jsx-development | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-react-jsx-self | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-react-jsx-source | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-react-pure-annotations | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-regenerator | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-runtime | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-shorthand-properties | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-template-literals | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-typescript | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-unicode-regex | 7.29.7 | MIT | shipped |
| @babel/preset-typescript | 7.29.16 | MIT | shipped |
| @babel/runtime | 7.29.16 | MIT | shipped |
| @babel/template | 7.29.17 | MIT | shipped |
| @babel/traverse | 7.29.17 | MIT | shipped |
| @babel/types | 7.29.17 | MIT | shipped |
| @bufbuild/protobuf | 1.10.1 | (Apache-2.0 AND BSD-3-Clause) | shipped |
| @config-plugins/react-native-webrtc | 15.0.2 | MIT | shipped |
| @eslint-community/eslint-utils | 4.10.1 | MIT | development only |
| @eslint-community/regexpp | 4.12.4 | MIT | development only |
| @eslint/config-array | 0.21.2 | Apache-2.0 | development only |
| @eslint/config-helpers | 0.4.2 | Apache-2.0 | development only |
| @eslint/core | 0.17.0 | Apache-2.0 | development only |
| @eslint/eslintrc | 3.3.7 | MIT | development only |
| @eslint/js | 9.39.5 | MIT | development only |
| @eslint/object-schema | 2.1.7 | Apache-2.0 | development only |
| @eslint/plugin-kit | 0.4.1 | Apache-2.0 | development only |
| @expo-google-fonts/material-symbols | 0.4.55 | MIT AND Apache-2.0 | shipped |
| @expo/cli | 58.1.23 | MIT | shipped |
| @expo/code-signing-certificates | 0.0.7 | MIT | shipped |
| @expo/config | 58.0.13 | MIT | shipped |
| @expo/config-plugins | 58.0.14 | MIT | shipped |
| @expo/config-types | 58.0.3 | MIT | shipped |
| @expo/devcert | 1.2.2 | MIT | shipped |
| @expo/devtools | 58.0.2 | MIT | shipped |
| @expo/dom-webview | 58.0.2 | MIT | shipped |
| @expo/env | 2.6.0 | MIT | shipped |
| @expo/fingerprint | 0.22.0 | MIT | shipped |
| @expo/image-utils | 0.12.7 | MIT | shipped |
| @expo/inline-modules | 0.2.11 | MIT | shipped |
| @expo/json-file | 11.2.1 | MIT | shipped |
| @expo/local-build-cache-provider | 58.0.13 | MIT | shipped |
| @expo/log-box | 58.0.15 | MIT | shipped |
| @expo/log-box-utils | 58.0.2 | MIT | shipped |
| @expo/metro | 58.1.0 | MIT | shipped |
| @expo/metro-config | 58.0.25 | MIT | shipped |
| @expo/metro-file-map | 58.0.8 | MIT | shipped |
| @expo/metro-runtime | 58.0.18 | MIT | shipped |
| @expo/modules-macros-linux-arm64 | 0.33.0 | MIT | shipped |
| @expo/modules-macros-linux-x64 | 0.33.0 | MIT | shipped |
| @expo/modules-macros-win32-arm64 | 0.33.0 | MIT | shipped |
| @expo/modules-macros-win32-x64 | 0.33.0 | MIT | shipped |
| @expo/osascript | 2.8.1 | MIT | shipped |
| @expo/package-manager | 1.14.2 | MIT | shipped |
| @expo/platforms | 58.0.1 | MIT | shipped |
| @expo/plist | 0.10.2 | MIT | shipped |
| @expo/prebuild-config | 58.0.21 | MIT | shipped |
| @expo/require-utils | 58.0.6 | MIT | shipped |
| @expo/router-server | 58.0.25 | MIT | shipped |
| @expo/schema-utils | 58.0.3 | MIT | shipped |
| @expo/sdk-runtime-versions | 1.0.1 | MIT | shipped |
| @expo/spawn-async | 1.8.0 | MIT | shipped |
| @expo/sudo-prompt | 9.3.2 | MIT | shipped |
| @expo/ui | 58.1.0 | MIT | shipped |
| @expo/ws-tunnel | 2.1.1 | MIT | shipped |
| @expo/xcpretty | 4.4.7 | MIT | shipped |
| @floating-ui/core | 1.8.0 | MIT | shipped |
| @floating-ui/dom | 1.8.0 | MIT | shipped |
| @floating-ui/utils | 0.2.12 | MIT | shipped |
| @humanfs/core | 0.19.2 | Apache-2.0 | development only |
| @humanfs/node | 0.16.8 | Apache-2.0 | development only |
| @humanfs/types | 0.15.0 | Apache-2.0 | development only |
| @humanwhocodes/module-importer | 1.0.1 | Apache-2.0 | development only |
| @humanwhocodes/retry | 0.4.3 | Apache-2.0 | development only |
| @isaacs/nonrecursive-glob-match | 1.1.0 | BlueOak-1.0.0 | development only |
| @isaacs/ttlcache | 1.4.1 | ISC | shipped |
| @jest/schemas | 29.6.3 | MIT | shipped |
| @jest/types | 29.6.3 | MIT | shipped |
| @jridgewell/gen-mapping | 0.3.13 | MIT | shipped |
| @jridgewell/remapping | 2.3.5 | MIT | shipped |
| @jridgewell/resolve-uri | 3.1.3 | MIT | shipped |
| @jridgewell/source-map | 0.3.11 | MIT | shipped |
| @jridgewell/sourcemap-codec | 1.6.0 | MIT | shipped |
| @jridgewell/trace-mapping | 0.3.31 | MIT | shipped |
| @livekit/components-core | 0.12.17 | Apache-2.0 | shipped |
| @livekit/components-react | 2.9.26 | Apache-2.0 | shipped |
| @livekit/mutex | 1.1.1 | Apache-2.0 | shipped |
| @livekit/protocol | 1.54.2 | Apache-2.0 | shipped |
| @livekit/react-native | 3.2.0 | Apache-2.0 | shipped |
| @livekit/react-native-expo-plugin | 1.2.0 | Apache-2.0 | shipped |
| @livekit/react-native-webrtc | 150.2.0 | MIT | shipped |
| @nolyfill/is-core-module | 1.0.39 | MIT | development only |
| @noxcturnal/noxcturnal-darwin-arm64 | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-darwin-x64 | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-linux-arm64-gnu | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-linux-arm64-musl | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-linux-x64-gnu | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-linux-x64-musl | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-win32-arm64-msvc | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-win32-x64-msvc | 0.2.2 | MIT | shipped |
| @oxc-project/types | 0.154.0 | MIT | shipped |
| @radix-ui/primitive | 1.2.0 | MIT | shipped |
| @radix-ui/react-collection | 1.2.0 | MIT | shipped |
| @radix-ui/react-compose-refs | 1.1.5 | MIT | shipped |
| @radix-ui/react-context | 1.3.0 | MIT | shipped |
| @radix-ui/react-direction | 1.2.0 | MIT | shipped |
| @radix-ui/react-id | 1.1.4 | MIT | shipped |
| @radix-ui/react-presence | 1.1.11 | MIT | shipped |
| @radix-ui/react-primitive | 2.2.0 | MIT | shipped |
| @radix-ui/react-roving-focus | 1.2.1 | MIT | shipped |
| @radix-ui/react-slot | 1.5.0 | MIT | shipped |
| @radix-ui/react-tabs | 1.2.1 | MIT | shipped |
| @radix-ui/react-use-callback-ref | 1.1.5 | MIT | shipped |
| @radix-ui/react-use-controllable-state | 1.3.0 | MIT | shipped |
| @radix-ui/react-use-effect-event | 0.0.5 | MIT | shipped |
| @radix-ui/react-use-is-hydrated | 0.1.3 | MIT | shipped |
| @radix-ui/react-use-layout-effect | 1.1.4 | MIT | shipped |
| @react-native/asset-utils | 0.88.1 | MIT | shipped |
| @react-native/babel-plugin-codegen | 0.88.1 | MIT | shipped |
| @react-native/babel-preset | 0.88.1 | MIT | shipped |
| @react-native/codegen | 0.88.1 | MIT | shipped |
| @react-native/community-cli-plugin | 0.88.1 | MIT | shipped |
| @react-native/debugger-frontend | 0.88.1 | BSD-3-Clause | shipped |
| @react-native/debugger-shell | 0.88.1 | MIT | shipped |
| @react-native/dev-middleware | 0.88.1 | MIT | shipped |
| @react-native/gradle-plugin | 0.88.1 | MIT | shipped |
| @react-native/js-polyfills | 0.88.1 | MIT | shipped |
| @react-native/metro-babel-transformer | 0.88.1 | MIT | shipped |
| @react-native/metro-config | 0.88.1 | MIT | shipped |
| @react-native/normalize-colors | 0.88.1 | MIT | shipped |
| @react-native/normalize-colors | 0.74.89 | MIT | shipped |
| @react-native/virtualized-lists | 0.88.1 | MIT | shipped |
| @rtsao/scc | 1.1.0 | MIT | development only |
| @sinclair/typebox | 0.27.12 | MIT | shipped |
| @supabase/phoenix | 0.4.5 | MIT | shipped |
| @supabase/realtime-js | 2.120.0 | MIT | shipped |
| @types/babel__core | 7.20.5 | MIT | shipped |
| @types/babel__generator | 7.27.0 | MIT | shipped |
| @types/babel__template | 7.4.4 | MIT | shipped |
| @types/babel__traverse | 7.28.0 | MIT | shipped |
| @types/connect | 3.4.38 | MIT | shipped |
| @types/dom-mediacapture-record | 1.0.22 | MIT | shipped |
| @types/emscripten | 1.41.6 | MIT | shipped |
| @types/estree | 1.0.11 | MIT | development only |
| @types/istanbul-lib-coverage | 2.0.6 | MIT | shipped |
| @types/istanbul-lib-report | 3.0.3 | MIT | shipped |
| @types/istanbul-reports | 3.0.4 | MIT | shipped |
| @types/json-schema | 7.0.15 | MIT | development only |
| @types/json5 | 0.0.29 | MIT | development only |
| @types/node | 26.6.11 | MIT | shipped |
| @types/qrcode | 1.5.6 | MIT | development only |
| @types/react | 19.3.3 | MIT | shipped |
| @types/react-test-renderer | 19.3.1 | MIT | shipped |
| @types/sdp-transform | 2.15.0 | MIT | shipped |
| @types/source-map | 0.5.2 | MIT | shipped |
| @types/ws | 7.4.7 | MIT | shipped |
| @types/yargs | 17.0.35 | MIT | shipped |
| @types/yargs-parser | 21.0.3 | MIT | shipped |
| @typescript-eslint/eslint-plugin | 8.74.0 | MIT | development only |
| @typescript-eslint/parser | 8.74.0 | MIT | development only |
| @typescript-eslint/project-service | 8.74.0 | MIT | development only |
| @typescript-eslint/scope-manager | 8.74.0 | MIT | development only |
| @typescript-eslint/tsconfig-utils | 8.74.0 | MIT | development only |
| @typescript-eslint/type-utils | 8.74.0 | MIT | development only |
| @typescript-eslint/types | 8.74.0 | MIT | development only |
| @typescript-eslint/typescript-estree | 8.74.0 | MIT | development only |
| @typescript-eslint/utils | 8.74.0 | MIT | development only |
| @typescript-eslint/visitor-keys | 8.74.0 | MIT | development only |
| @ungap/structured-clone | 1.4.0 | ISC | shipped |
| @unrs/resolver-binding-android-arm-eabi | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-android-arm64 | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-darwin-arm64 | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-darwin-x64 | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-freebsd-x64 | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-arm-gnueabihf | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-arm-musleabihf | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-arm64-gnu | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-arm64-musl | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-loong64-gnu | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-loong64-musl | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-ppc64-gnu | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-riscv64-gnu | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-riscv64-musl | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-s390x-gnu | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-x64-gnu | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-x64-musl | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-openharmony-arm64 | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-win32-arm64-msvc | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-win32-ia32-msvc | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-win32-x64-msvc | 1.13.0 | MIT | development only |
| @xmldom/xmldom | 0.8.15 | MIT | shipped |
| @xmldom/xmldom | 0.9.12 | MIT | shipped |
| @yarnpkg/lockfile | 1.1.0 | BSD-2-Clause | development only |
| 2g | 1.0.1 | MIT | shipped |
| abort-controller | 3.0.0 | MIT | shipped |
| accepts | 2.0.0 | MIT | shipped |
| accepts | 1.3.8 | MIT | shipped |
| acorn | 8.19.0 | MIT | shipped |
| acorn-jsx | 5.3.2 | MIT | development only |
| agent-base | 7.1.4 | MIT | shipped |
| agent-cli-detector | 0.1.8 | MIT | shipped |
| ajv | 6.15.0 | MIT | development only |
| anser | 1.4.10 | MIT | shipped |
| ansi-escapes | 4.3.2 | MIT | shipped |
| ansi-regex | 5.0.1 | MIT | shipped |
| ansi-regex | 4.1.1 | MIT | shipped |
| ansi-styles | 4.3.0 | MIT | shipped |
| ansi-styles | 3.2.1 | MIT | shipped |
| ansi-styles | 5.2.0 | MIT | shipped |
| arg | 5.0.2 | MIT | shipped |
| argparse | 2.0.1 | Python-2.0 | shipped |
| array-buffer-byte-length | 1.0.2 | MIT | shipped |
| array-includes | 3.2.0 | MIT | development only |
| array.prototype.at | 1.2.0 | MIT | shipped |
| array.prototype.findlast | 1.2.5 | MIT | development only |
| array.prototype.findlastindex | 1.2.6 | MIT | development only |
| array.prototype.flat | 1.3.3 | MIT | development only |
| array.prototype.flatmap | 1.3.3 | MIT | development only |
| array.prototype.map | 1.0.8 | MIT | shipped |
| array.prototype.tosorted | 1.1.4 | MIT | development only |
| arraybuffer.prototype.slice | 1.0.4 | MIT | shipped |
| asap | 2.0.6 | MIT | shipped |
| async-function | 1.0.0 | MIT | shipped |
| available-typed-arrays | 1.0.7 | MIT | shipped |
| babel-plugin-polyfill-corejs2 | 0.4.17 | MIT | shipped |
| babel-plugin-polyfill-corejs3 | 0.13.0 | MIT | shipped |
| babel-plugin-polyfill-regenerator | 0.6.8 | MIT | shipped |
| babel-plugin-react-compiler | 1.0.0 | MIT | shipped |
| babel-plugin-react-native-web | 0.21.4 | MIT | shipped |
| babel-plugin-syntax-hermes-parser | 0.36.1 | MIT | shipped |
| babel-plugin-transform-flow-enums | 0.0.2 | MIT | shipped |
| babel-preset-expo | 58.0.28 | MIT | shipped |
| badgin | 1.2.3 | MIT | shipped |
| balanced-match | 1.0.2 | MIT | development only |
| balanced-match | 4.0.4 | MIT | shipped |
| barcode-detector | 3.2.5 | MIT | shipped |
| base64-js | 1.5.1 | MIT | shipped |
| baseline-browser-mapping | 2.11.41 | Apache-2.0 | shipped |
| big-integer | 1.6.52 | Unlicense | shipped |
| bplist-creator | 0.1.0 | MIT | shipped |
| bplist-parser | 0.3.1 | MIT | shipped |
| brace-expansion | 1.1.22 | MIT | development only |
| brace-expansion | 5.1.0 | MIT | shipped |
| braces | 3.0.3 | MIT | shipped |
| browserslist | 4.29.6 | MIT | shipped |
| bser | 2.1.2 | MIT | shipped |
| buffer | 5.7.1 | MIT | shipped |
| buffer-from | 1.1.2 | MIT | shipped |
| bytes | 3.1.2 | MIT | shipped |
| call-bind | 1.0.9 | MIT | shipped |
| call-bind-apply-helpers | 1.0.2 | MIT | shipped |
| call-bound | 1.0.4 | MIT | shipped |
| callsites | 3.1.0 | MIT | development only |
| camelcase | 6.3.0 | MIT | shipped |
| camelcase | 5.3.1 | MIT | shipped |
| caniuse-lite | 1.0.30001829 | CC-BY-4.0 | shipped |
| chalk | 4.1.2 | MIT | shipped |
| chalk | 2.4.2 | MIT | shipped |
| ci-info | 3.9.0 | MIT | shipped |
| cli-cursor | 2.1.0 | MIT | shipped |
| cli-spinners | 2.9.2 | MIT | shipped |
| client-only | 0.0.1 | MIT | shipped |
| cliui | 8.0.1 | ISC | shipped |
| cliui | 6.0.0 | ISC | shipped |
| clone | 1.0.4 | MIT | shipped |
| clsx | 2.1.1 | MIT | shipped |
| color-convert | 2.0.1 | MIT | shipped |
| color-convert | 1.9.3 | MIT | shipped |
| color-name | 1.1.4 | MIT | shipped |
| color-name | 1.1.3 | MIT | shipped |
| commander | 12.1.0 | MIT | shipped |
| commander | 7.2.0 | MIT | shipped |
| commander | 2.20.3 | MIT | shipped |
| compressible | 2.0.18 | MIT | shipped |
| compression | 1.8.2 | MIT | shipped |
| concat-map | 0.0.1 | MIT | development only |
| connect | 3.7.0 | MIT | shipped |
| content-type | 2.1.0 | MIT | shipped |
| convert-source-map | 2.0.0 | MIT | shipped |
| core-js-compat | 3.51.0 | MIT | shipped |
| cross-fetch | 3.2.0 | MIT | shipped |
| cross-spawn | 7.1.2 | MIT | shipped |
| css-in-js-utils | 3.1.0 | MIT | shipped |
| csstype | 3.2.4 | MIT | shipped |
| data-view-buffer | 1.0.2 | MIT | shipped |
| data-view-byte-length | 1.0.2 | MIT | shipped |
| data-view-byte-offset | 1.0.1 | MIT | shipped |
| debug | 3.2.7 | MIT | shipped |
| debug | 4.3.4 | MIT | shipped |
| debug | 2.6.9 | MIT | shipped |
| debug | 4.4.3 | MIT | shipped |
| decamelize | 1.2.0 | MIT | shipped |
| deep-is | 0.1.4 | MIT | development only |
| defaults | 1.0.4 | MIT | shipped |
| define-data-property | 1.1.4 | MIT | shipped |
| define-lazy-prop | 2.0.0 | MIT | shipped |
| define-properties | 1.2.1 | MIT | shipped |
| depd | 2.0.0 | MIT | shipped |
| destroy | 1.2.0 | MIT | shipped |
| detect-libc | 2.1.2 | Apache-2.0 | shipped |
| dijkstrajs | 1.0.3 | MIT | shipped |
| dnssd-advertise | 1.1.6 | MIT | shipped |
| doctrine | 2.1.0 | Apache-2.0 | development only |
| dunder-proto | 1.0.1 | MIT | shipped |
| ee-first | 1.1.1 | MIT | shipped |
| electron-to-chromium | 1.5.495 | ISC | shipped |
| emoji-regex | 8.0.0 | MIT | shipped |
| encodeurl | 1.0.4 | MIT | shipped |
| encodeurl | 2.0.3 | MIT | shipped |
| error-stack-parser | 2.1.4 | MIT | shipped |
| es-abstract | 1.24.2 | MIT | shipped |
| es-abstract-get | 1.0.0 | MIT | shipped |
| es-array-method-boxes-properly | 1.0.0 | MIT | shipped |
| es-define-property | 1.0.1 | MIT | shipped |
| es-errors | 1.3.0 | MIT | shipped |
| es-get-iterator | 1.1.3 | MIT | shipped |
| es-iterator-helpers | 1.4.0 | MIT | development only |
| es-object-atoms | 1.1.2 | MIT | shipped |
| es-set-tostringtag | 2.1.0 | MIT | shipped |
| es-shim-unscopables | 1.1.0 | MIT | shipped |
| es-to-primitive | 1.3.4 | MIT | shipped |
| escalade | 3.2.0 | MIT | shipped |
| escape-html | 1.0.3 | MIT | shipped |
| escape-string-regexp | 1.0.5 | MIT | shipped |
| escape-string-regexp | 4.0.0 | MIT | development only |
| eslint | 9.39.5 | MIT | development only |
| eslint-config-expo | 58.0.4 | MIT | development only |
| eslint-import-resolver-node | 0.3.10 | MIT | development only |
| eslint-import-resolver-typescript | 3.10.1 | ISC | development only |
| eslint-module-utils | 2.14.0 | MIT | development only |
| eslint-plugin-expo | 1.2.1 | MIT | development only |
| eslint-plugin-import | 2.32.0 | MIT | development only |
| eslint-plugin-react | 7.37.5 | MIT | development only |
| eslint-plugin-react-hooks | 7.1.1 | MIT | development only |
| eslint-scope | 8.4.0 | BSD-2-Clause | development only |
| eslint-visitor-keys | 3.4.3 | Apache-2.0 | development only |
| eslint-visitor-keys | 5.0.1 | Apache-2.0 | development only |
| eslint-visitor-keys | 4.2.1 | Apache-2.0 | development only |
| espree | 10.4.0 | BSD-2-Clause | development only |
| esquery | 1.7.0 | BSD-3-Clause | development only |
| esrecurse | 4.3.0 | BSD-2-Clause | development only |
| estraverse | 5.3.0 | BSD-2-Clause | development only |
| esutils | 2.0.3 | BSD-2-Clause | development only |
| etag | 1.8.1 | MIT | shipped |
| event-target-shim | 5.0.1 | MIT | shipped |
| events | 3.3.0 | MIT | shipped |
| expo | 58.1.1 | MIT | shipped |
| expo-application | 58.1.2 | MIT | shipped |
| expo-asset | 58.0.21 | MIT | shipped |
| expo-audio | 58.0.12 | MIT | shipped |
| expo-build-properties | 58.0.12 | MIT | shipped |
| expo-callkit-telecom | 1.0.1 | MIT | shipped |
| expo-camera | 58.0.14 | MIT | shipped |
| expo-clipboard | 58.0.4 | MIT | shipped |
| expo-constants | 58.0.16 | MIT | shipped |
| expo-device | 58.0.5 | MIT | shipped |
| expo-document-picker | 58.0.5 | MIT | shipped |
| expo-file-system | 58.0.16 | MIT | shipped |
| expo-font | 58.0.12 | MIT | shipped |
| expo-glass-effect | 58.0.6 | MIT | shipped |
| expo-haptics | 58.0.8 | MIT | shipped |
| expo-image | 58.0.19 | MIT | shipped |
| expo-image-loader | 58.0.3 | MIT | shipped |
| expo-image-manipulator | 58.0.16 | MIT | shipped |
| expo-keep-awake | 58.0.4 | MIT | shipped |
| expo-linear-gradient | 58.0.4 | MIT | shipped |
| expo-linking | 58.0.17 | MIT | shipped |
| expo-local-authentication | 58.0.3 | MIT | shipped |
| expo-location | 58.0.24 | MIT | shipped |
| expo-modules-autolinking | 58.1.0 | MIT | shipped |
| expo-modules-cli | 0.5.0 | MIT | shipped |
| expo-modules-core | 58.2.1 | MIT | shipped |
| expo-modules-jsi | 58.0.24 | MIT | shipped |
| expo-modules-macros | 0.33.0 | MIT | shipped |
| expo-network | 58.0.6 | MIT | shipped |
| expo-notifications | 58.1.11 | MIT | shipped |
| expo-print | 58.0.9 | MIT | shipped |
| expo-router | 58.0.34 | MIT | shipped |
| expo-secure-store | 58.0.3 | MIT | shipped |
| expo-server | 58.1.1 | MIT | shipped |
| expo-sharing | 58.0.24 | MIT | shipped |
| expo-splash-screen | 58.0.15 | MIT | shipped |
| expo-status-bar | 58.0.5 | MIT | shipped |
| expo-symbols | 58.0.5 | MIT | shipped |
| expo-system-ui | 58.0.7 | MIT | shipped |
| expo-task-manager | 58.0.15 | MIT | shipped |
| expo-web-browser | 58.1.0 | MIT | shipped |
| exponential-backoff | 3.1.3 | Apache-2.0 | shipped |
| fast-deep-equal | 3.1.3 | MIT | development only |
| fast-json-stable-stringify | 2.1.0 | MIT | development only |
| fast-levenshtein | 2.0.6 | MIT | development only |
| fb-dotslash | 0.5.8 | (MIT OR Apache-2.0) | shipped |
| fb-watchman | 2.0.4 | MIT | shipped |
| fbjs | 3.0.5 | MIT | shipped |
| fbjs-css-vars | 1.0.2 | MIT | shipped |
| fdir | 6.5.0 | MIT | shipped |
| fetch-nodeshim | 0.4.11 | MIT | shipped |
| file-entry-cache | 8.0.0 | MIT | development only |
| fill-range | 7.1.1 | MIT | shipped |
| finalhandler | 1.1.2 | MIT | shipped |
| find-up | 5.0.0 | MIT | development only |
| find-up | 4.1.0 | MIT | shipped |
| find-yarn-workspace-root | 2.0.0 | Apache-2.0 | development only |
| flat-cache | 4.0.1 | MIT | development only |
| flatted | 3.4.4 | ISC | development only |
| flow-enums-runtime | 0.0.6 | MIT | shipped |
| flow-estree | 0.340.0 | MIT | shipped |
| flow-estree | 0.327.0 | MIT | shipped |
| flow-estree | 0.331.0 | MIT | shipped |
| flow-estree | 0.336.0 | MIT | shipped |
| flow-parser | 0.340.0 | MIT | shipped |
| flow-parser | 0.327.0 | MIT | shipped |
| flow-parser | 0.331.0 | MIT | shipped |
| flow-parser | 0.336.0 | MIT | shipped |
| for-each | 0.3.5 | MIT | shipped |
| fresh | 0.5.2 | MIT | shipped |
| fs-extra | 10.1.0 | MIT | development only |
| function-bind | 1.1.2 | MIT | shipped |
| function.prototype.name | 1.2.0 | MIT | shipped |
| functions-have-names | 1.2.3 | MIT | shipped |
| generator-function | 2.0.1 | MIT | shipped |
| gensync | 1.0.0-beta.2 | MIT | shipped |
| get-caller-file | 2.0.5 | ISC | shipped |
| get-intrinsic | 1.3.0 | MIT | shipped |
| get-proto | 1.0.1 | MIT | shipped |
| get-symbol-description | 1.1.0 | MIT | shipped |
| get-tsconfig | 4.14.3 | MIT | development only |
| glob-parent | 6.0.2 | ISC | development only |
| globals | 16.5.0 | MIT | development only |
| globals | 14.0.0 | MIT | development only |
| globalthis | 1.0.4 | MIT | shipped |
| gopd | 1.2.0 | MIT | shipped |
| graceful-fs | 4.2.12 | BlueOak-1.0.0 | shipped |
| has-bigints | 1.1.0 | MIT | shipped |
| has-flag | 4.0.0 | MIT | shipped |
| has-flag | 3.0.0 | MIT | shipped |
| has-property-descriptors | 1.0.2 | MIT | shipped |
| has-proto | 1.2.0 | MIT | shipped |
| has-symbols | 1.1.0 | MIT | shipped |
| has-tostringtag | 1.0.2 | MIT | shipped |
| hasown | 2.0.4 | MIT | shipped |
| hermes-compiler | 260318099.0.5 | MIT | shipped |
| hermes-estree | 0.25.1 | MIT | development only |
| hermes-estree | 0.36.1 | MIT | shipped |
| hermes-parser | 0.25.1 | MIT | development only |
| hermes-parser | 0.36.1 | MIT | shipped |
| hosted-git-info | 7.0.2 | ISC | shipped |
| http-errors | 2.0.1 | MIT | shipped |
| https-proxy-agent | 7.0.6 | MIT | shipped |
| hyphenate-style-name | 1.1.0 | BSD-3-Clause | shipped |
| ieee754 | 1.2.1 | BSD-3-Clause | shipped |
| ignore | 7.0.17 | MIT | development only |
| ignore | 5.3.2 | MIT | shipped |
| import-fresh | 3.3.1 | MIT | development only |
| imurmurhash | 0.1.4 | MIT | development only |
| inherits | 2.0.4 | ISC | shipped |
| inline-style-prefixer | 7.0.1 | MIT | shipped |
| internal-slot | 1.1.0 | MIT | shipped |
| invariant | 2.2.4 | MIT | shipped |
| is-arguments | 1.2.0 | MIT | shipped |
| is-array-buffer | 3.0.5 | MIT | shipped |
| is-async-function | 2.1.1 | MIT | shipped |
| is-bigint | 1.1.0 | MIT | shipped |
| is-boolean-object | 1.2.2 | MIT | shipped |
| is-bun-module | 2.0.0 | MIT | development only |
| is-callable | 1.2.7 | MIT | shipped |
| is-core-module | 2.18.0 | MIT | shipped |
| is-data-view | 1.0.2 | MIT | shipped |
| is-date-object | 1.1.0 | MIT | shipped |
| is-docker | 2.2.1 | MIT | shipped |
| is-document.all | 1.0.0 | MIT | shipped |
| is-extglob | 2.1.1 | MIT | development only |
| is-finalizationregistry | 1.1.1 | MIT | shipped |
| is-fullwidth-code-point | 3.0.0 | MIT | shipped |
| is-generator-function | 1.1.2 | MIT | shipped |
| is-glob | 4.0.3 | MIT | development only |
| is-map | 2.0.3 | MIT | shipped |
| is-negative-zero | 2.0.3 | MIT | shipped |
| is-number | 7.0.0 | MIT | shipped |
| is-number-object | 1.1.1 | MIT | shipped |
| is-regex | 1.2.1 | MIT | shipped |
| is-set | 2.0.3 | MIT | shipped |
| is-shared-array-buffer | 1.0.4 | MIT | shipped |
| is-string | 1.1.1 | MIT | shipped |
| is-symbol | 1.1.1 | MIT | shipped |
| is-typed-array | 1.1.15 | MIT | shipped |
| is-weakmap | 2.0.2 | MIT | shipped |
| is-weakref | 1.1.1 | MIT | shipped |
| is-weakset | 2.0.4 | MIT | shipped |
| is-wsl | 2.2.0 | MIT | shipped |
| isarray | 2.0.5 | MIT | shipped |
| isexe | 2.0.0 | ISC | shipped |
| iterate-iterator | 1.0.2 | MIT | shipped |
| iterate-value | 1.0.2 | MIT | shipped |
| iterator.prototype | 1.1.5 | MIT | development only |
| jest-get-type | 29.6.3 | MIT | shipped |
| jest-util | 29.7.0 | MIT | shipped |
| jest-validate | 29.7.0 | MIT | shipped |
| jest-worker | 29.7.0 | MIT | shipped |
| jimp-compact | 0.16.1 | MIT | shipped |
| jose | 6.3.0 | MIT | shipped |
| js-tokens | 4.0.0 | MIT | shipped |
| js-yaml | 4.3.2 | MIT | shipped |
| jsc-safe-url | 0.2.4 | 0BSD | shipped |
| jsesc | 3.1.0 | MIT | shipped |
| json-buffer | 3.0.1 | MIT | development only |
| json-schema-traverse | 0.4.1 | MIT | development only |
| json-stable-stringify | 1.3.0 | MIT | development only |
| json-stable-stringify-without-jsonify | 1.0.1 | MIT | development only |
| json5 | 2.2.3 | MIT | shipped |
| json5 | 1.0.2 | MIT | development only |
| jsonfile | 6.2.1 | MIT | development only |
| jsonify | 0.0.1 | Public Domain | development only |
| jsx-ast-utils | 3.3.5 | MIT | development only |
| keyv | 4.5.4 | MIT | development only |
| klaw-sync | 6.0.0 | MIT | development only |
| kleur | 3.0.3 | MIT | shipped |
| lan-network | 0.2.1 | MIT | shipped |
| leven | 3.1.0 | MIT | shipped |
| levn | 0.4.1 | MIT | development only |
| lightningcss | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-android-arm64 | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-darwin-arm64 | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-darwin-x64 | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-freebsd-x64 | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-linux-arm-gnueabihf | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-linux-arm64-gnu | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-linux-arm64-musl | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-linux-x64-gnu | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-linux-x64-musl | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-win32-arm64-msvc | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-win32-x64-msvc | 1.33.0 | MPL-2.0 | shipped |
| livekit-client | 2.26.2 | Apache-2.0 | shipped |
| locate-path | 6.0.0 | MIT | development only |
| locate-path | 5.0.0 | MIT | shipped |
| lodash.debounce | 4.0.8 | MIT | shipped |
| lodash.merge | 4.6.2 | MIT | development only |
| lodash.throttle | 4.1.1 | MIT | shipped |
| log-symbols | 2.2.0 | MIT | shipped |
| loglevel | 1.9.2 | MIT | shipped |
| loose-envify | 1.4.0 | MIT | shipped |
| lru-cache | 10.4.3 | ISC | shipped |
| lru-cache | 5.1.1 | ISC | shipped |
| machina | 7.0.1 | MIT | shipped |
| math-intrinsics | 1.1.0 | MIT | shipped |
| memoize-one | 5.2.1 | MIT | shipped |
| memoize-one | 6.0.0 | MIT | shipped |
| merge-stream | 2.0.0 | MIT | shipped |
| metro | 0.88.1 | MIT | shipped |
| metro | 0.87.1 | MIT | shipped |
| metro | 0.87.3 | MIT | shipped |
| metro-babel-transformer | 0.88.1 | MIT | shipped |
| metro-babel-transformer | 0.87.1 | MIT | shipped |
| metro-babel-transformer | 0.87.3 | MIT | shipped |
| metro-cache | 0.88.1 | MIT | shipped |
| metro-cache | 0.87.1 | MIT | shipped |
| metro-cache | 0.87.3 | MIT | shipped |
| metro-cache-key | 0.88.1 | MIT | shipped |
| metro-cache-key | 0.87.1 | MIT | shipped |
| metro-cache-key | 0.87.3 | MIT | shipped |
| metro-config | 0.88.1 | MIT | shipped |
| metro-config | 0.87.3 | MIT | shipped |
| metro-config | 0.87.1 | MIT | shipped |
| metro-core | 0.88.1 | MIT | shipped |
| metro-core | 0.87.3 | MIT | shipped |
| metro-core | 0.87.1 | MIT | shipped |
| metro-file-map | 0.88.1 | MIT | shipped |
| metro-file-map | 0.87.3 | MIT | shipped |
| metro-file-map | 0.87.1 | MIT | shipped |
| metro-minify-terser | 0.88.1 | MIT | shipped |
| metro-minify-terser | 0.87.3 | MIT | shipped |
| metro-minify-terser | 0.87.1 | MIT | shipped |
| metro-resolver | 0.88.1 | MIT | shipped |
| metro-resolver | 0.87.3 | MIT | shipped |
| metro-resolver | 0.87.1 | MIT | shipped |
| metro-runtime | 0.88.1 | MIT | shipped |
| metro-runtime | 0.87.3 | MIT | shipped |
| metro-runtime | 0.87.1 | MIT | shipped |
| metro-source-map | 0.88.1 | MIT | shipped |
| metro-source-map | 0.87.3 | MIT | shipped |
| metro-source-map | 0.87.1 | MIT | shipped |
| metro-symbolicate | 0.88.1 | MIT | shipped |
| metro-symbolicate | 0.87.3 | MIT | shipped |
| metro-symbolicate | 0.87.1 | MIT | shipped |
| metro-transform-plugins | 0.88.1 | MIT | shipped |
| metro-transform-plugins | 0.87.3 | MIT | shipped |
| metro-transform-plugins | 0.87.1 | MIT | shipped |
| metro-transform-worker | 0.88.1 | MIT | shipped |
| metro-transform-worker | 0.87.3 | MIT | shipped |
| metro-transform-worker | 0.87.1 | MIT | shipped |
| micromatch | 4.0.8 | MIT | shipped |
| mime | 1.6.0 | MIT | shipped |
| mime-db | 1.52.0 | MIT | shipped |
| mime-db | 1.54.0 | MIT | shipped |
| mime-types | 2.1.35 | MIT | shipped |
| mime-types | 3.0.2 | MIT | shipped |
| mimic-fn | 1.2.0 | MIT | shipped |
| minimatch | 3.1.5 | ISC | development only |
| minimatch | 11.0.9 | BlueOak-1.0.0 | development only |
| minimatch | 10.2.6 | BlueOak-1.0.0 | shipped |
| minimist | 1.2.8 | MIT | development only |
| ms | 2.1.2 | MIT | shipped |
| ms | 2.0.0 | MIT | shipped |
| ms | 2.1.3 | MIT | shipped |
| multitars | 1.0.3 | MIT | shipped |
| nanoid | 3.3.20 | MIT | shipped |
| napi-postinstall | 0.3.8 | MIT | development only |
| natural-compare | 1.4.0 | MIT | development only |
| negotiator | 0.6.4 | MIT | shipped |
| negotiator | 0.6.3 | MIT | shipped |
| negotiator | 1.1.0 | MIT | shipped |
| node-exports-info | 1.6.2 | MIT | development only |
| node-fetch | 2.7.0 | MIT | shipped |
| node-forge | 1.4.4 | (BSD-3-Clause OR GPL-2.0) | shipped |
| node-int64 | 0.4.0 | MIT | shipped |
| node-releases | 2.0.66 | MIT | shipped |
| noxcturnal | 0.2.2 | MIT | shipped |
| npm-package-arg | 11.0.3 | ISC | shipped |
| nullthrows | 1.1.1 | MIT | shipped |
| ob1 | 0.88.1 | MIT | shipped |
| ob1 | 0.87.3 | MIT | shipped |
| ob1 | 0.87.1 | MIT | shipped |
| object-assign | 4.1.1 | MIT | shipped |
| object-inspect | 1.14.0 | MIT | shipped |
| object-keys | 1.1.1 | MIT | shipped |
| object.assign | 4.1.7 | MIT | shipped |
| object.entries | 1.1.9 | MIT | development only |
| object.fromentries | 2.0.8 | MIT | development only |
| object.groupby | 1.0.3 | MIT | development only |
| object.values | 1.2.1 | MIT | development only |
| on-finished | 2.3.0 | MIT | shipped |
| on-finished | 2.4.2 | MIT | shipped |
| on-headers | 1.1.0 | MIT | shipped |
| onetime | 2.0.1 | MIT | shipped |
| open | 8.4.2 | MIT | shipped |
| open | 7.4.2 | MIT | development only |
| optionator | 0.9.4 | MIT | development only |
| ora | 3.4.0 | MIT | shipped |
| own-keys | 1.0.2 | MIT | shipped |
| p-limit | 3.1.0 | MIT | development only |
| p-limit | 2.3.0 | MIT | shipped |
| p-locate | 5.0.0 | MIT | development only |
| p-locate | 4.1.0 | MIT | shipped |
| p-try | 2.2.0 | MIT | shipped |
| parent-module | 1.0.1 | MIT | development only |
| parse-png | 2.1.0 | MIT | shipped |
| parseurl | 1.3.3 | MIT | shipped |
| patch-package | 8.0.1 | MIT | development only |
| path-exists | 4.0.0 | MIT | shipped |
| path-key | 3.1.1 | MIT | shipped |
| path-parse | 1.0.7 | MIT | shipped |
| picocolors | 1.1.1 | ISC | shipped |
| picomatch | 2.3.2 | MIT | shipped |
| picomatch | 4.0.7 | MIT | shipped |
| plist | 3.1.1 | MIT | shipped |
| pngjs | 3.4.0 | MIT | shipped |
| pngjs | 5.0.0 | MIT | shipped |
| possible-typed-array-names | 1.1.0 | MIT | shipped |
| postcss | 8.5.34 | MIT | shipped |
| postcss-value-parser | 4.2.0 | MIT | shipped |
| prelude-ls | 1.2.1 | MIT | development only |
| pretty-format | 29.7.0 | MIT | shipped |
| proc-log | 4.2.0 | ISC | shipped |
| progress | 2.0.3 | MIT | shipped |
| promise | 7.3.1 | MIT | shipped |
| promise | 8.3.0 | MIT | shipped |
| promise.allsettled | 1.0.7 | MIT | shipped |
| prompts | 2.4.2 | MIT | shipped |
| prop-types | 15.8.1 | MIT | development only |
| punycode | 2.3.1 | MIT | shipped |
| qrcode | 1.5.4 | MIT | shipped |
| range-parser | 1.2.1 | MIT | shipped |
| react | 19.3.0 | MIT | shipped |
| react-devtools-core | 6.1.5 | MIT | shipped |
| react-dom | 19.3.0 | MIT | shipped |
| react-fast-compare | 3.2.4 | MIT | shipped |
| react-freeze | 1.0.4 | MIT | shipped |
| react-is | 18.3.1 | MIT | shipped |
| react-is | 16.13.1 | MIT | development only |
| react-is | 19.3.1 | MIT | shipped |
| react-native | 0.88.1 | MIT | shipped |
| react-native-drawer-layout | 4.2.13 | MIT | shipped |
| react-native-gesture-handler | 3.3.0 | MIT | shipped |
| react-native-is-edge-to-edge | 1.3.1 | MIT | shipped |
| react-native-keyboard-controller | 1.22.7 | MIT | shipped |
| react-native-reanimated | 4.7.1 | MIT | shipped |
| react-native-safe-area-context | 5.11.1 | MIT | shipped |
| react-native-screens | 4.30.1 | MIT | shipped |
| react-native-url-polyfill | 3.0.0 | MIT | shipped |
| react-native-web | 0.21.4 | MIT | shipped |
| react-native-worklets | 0.13.0 | MIT | shipped |
| react-refresh | 0.14.2 | MIT | shipped |
| reflect.getprototypeof | 1.0.10 | MIT | shipped |
| regenerate | 1.5.0 | MIT | shipped |
| regenerate-unicode-properties | 10.3.0 | MIT | shipped |
| regenerator-runtime | 0.13.11 | MIT | shipped |
| regexp.prototype.flags | 1.5.4 | MIT | shipped |
| regexpu-core | 6.5.5 | MIT | shipped |
| regjsgen | 0.8.0 | MIT | shipped |
| regjsparser | 1.0.1 | BSD-2-Clause | shipped |
| require-directory | 2.1.1 | MIT | shipped |
| require-main-filename | 2.0.0 | ISC | shipped |
| resolve | 2.0.0-next.7 | MIT | development only |
| resolve | 1.22.14 | MIT | shipped |
| resolve-from | 4.0.0 | MIT | development only |
| resolve-from | 5.0.0 | MIT | shipped |
| resolve-pkg-maps | 1.0.0 | MIT | development only |
| resolve-workspace-root | 2.0.1 | MIT | shipped |
| restore-cursor | 2.0.0 | MIT | shipped |
| rxjs | 7.8.2 | Apache-2.0 | shipped |
| safe-array-concat | 1.1.4 | MIT | shipped |
| safe-buffer | 5.2.1 | MIT | shipped |
| safe-push-apply | 1.0.0 | MIT | shipped |
| safe-regex-test | 1.1.0 | MIT | shipped |
| sandbox-cli-detector | 0.2.0 | MIT | shipped |
| sax | 1.6.1 | BlueOak-1.0.0 | shipped |
| scheduler | 0.28.0 | MIT | shipped |
| sdp | 3.2.3 | MIT | shipped |
| sdp-transform | 2.15.0 | MIT | shipped |
| semver | 7.8.6 | ISC | shipped |
| semver | 6.3.2 | ISC | shipped |
| send | 0.19.2 | MIT | shipped |
| serialize-error | 2.1.0 | MIT | shipped |
| serve-static | 1.16.3 | MIT | shipped |
| server-only | 0.0.1 | MIT | shipped |
| set-blocking | 2.0.0 | ISC | shipped |
| set-function-length | 1.2.2 | MIT | shipped |
| set-function-name | 2.0.2 | MIT | shipped |
| set-proto | 1.0.0 | MIT | shipped |
| setimmediate | 1.0.5 | MIT | shipped |
| setprototypeof | 1.2.0 | ISC | shipped |
| sf-symbols-typescript | 2.2.0 | MIT | shipped |
| shebang-command | 2.0.0 | MIT | shipped |
| shebang-regex | 3.0.0 | MIT | shipped |
| shell-quote | 1.12.0 | MIT | shipped |
| side-channel | 1.1.1 | MIT | shipped |
| side-channel-list | 1.0.1 | MIT | shipped |
| side-channel-map | 1.0.1 | MIT | shipped |
| side-channel-weakmap | 1.0.2 | MIT | shipped |
| signal-exit | 3.0.7 | ISC | shipped |
| simple-plist | 1.3.1 | MIT | shipped |
| sisteransi | 1.0.5 | MIT | shipped |
| slash | 2.0.0 | MIT | development only |
| slugify | 1.6.9 | MIT | shipped |
| source-map | 0.5.7 | BSD-3-Clause | shipped |
| source-map | 0.6.1 | BSD-3-Clause | shipped |
| source-map-js | 1.3.0 | BSD-3-Clause | shipped |
| source-map-support | 0.5.21 | MIT | shipped |
| stable-hash | 0.0.5 | MIT | development only |
| stackframe | 1.3.4 | MIT | shipped |
| stacktrace-parser | 0.1.11 | MIT | shipped |
| standard-navigation | 0.0.5 | MIT | shipped |
| statuses | 2.0.2 | MIT | shipped |
| statuses | 1.5.0 | MIT | shipped |
| stop-iteration-iterator | 1.1.0 | MIT | shipped |
| stream-buffers | 2.2.0 | Unlicense | shipped |
| string-width | 4.2.3 | MIT | shipped |
| string.prototype.matchall | 4.1.0 | MIT | development only |
| string.prototype.repeat | 1.0.0 | MIT | development only |
| string.prototype.trim | 1.2.11 | MIT | shipped |
| string.prototype.trimend | 1.0.10 | MIT | shipped |
| string.prototype.trimstart | 1.0.8 | MIT | shipped |
| strip-ansi | 5.2.0 | MIT | shipped |
| strip-ansi | 6.0.1 | MIT | shipped |
| strip-bom | 3.0.0 | MIT | development only |
| strip-json-comments | 3.1.1 | MIT | development only |
| structured-headers | 0.4.1 | MIT | shipped |
| styleq | 0.1.3 | MIT | shipped |
| supports-color | 8.1.1 | MIT | shipped |
| supports-color | 5.5.0 | MIT | shipped |
| supports-color | 7.2.0 | MIT | shipped |
| supports-hyperlinks | 2.3.0 | MIT | shipped |
| supports-preserve-symlinks-flag | 1.0.0 | MIT | shipped |
| terminal-link | 2.1.1 | MIT | shipped |
| terser | 5.51.4 | BSD-2-Clause | shipped |
| throat | 5.0.0 | MIT | shipped |
| tinyglobby | 0.2.17 | MIT | shipped |
| tmp | 0.2.7 | MIT | development only |
| to-regex-range | 5.0.1 | MIT | shipped |
| toidentifier | 1.0.1 | MIT | shipped |
| toqr | 0.1.1 | MIT | shipped |
| tr46 | 0.0.3 | MIT | shipped |
| ts-api-utils | 2.5.0 | MIT | development only |
| tsconfig-paths | 3.15.0 | MIT | development only |
| tslib | 2.8.1 | 0BSD | shipped |
| type-check | 0.4.0 | MIT | development only |
| type-fest | 0.21.3 | (MIT OR CC0-1.0) | shipped |
| type-fest | 0.7.1 | (MIT OR CC0-1.0) | shipped |
| typed-array-buffer | 1.0.3 | MIT | shipped |
| typed-array-byte-length | 1.0.3 | MIT | shipped |
| typed-array-byte-offset | 1.0.5 | MIT | shipped |
| typed-array-length | 1.0.8 | MIT | shipped |
| typed-emitter | 2.1.0 | MIT | shipped |
| typescript | 6.0.3 | Apache-2.0 | shipped |
| ua-parser-js | 1.0.41 | MIT | shipped |
| ua-parser-js | 0.7.41 | MIT | shipped |
| unbox-primitive | 1.1.0 | MIT | shipped |
| undici-types | 8.9.0 | MIT | shipped |
| unicode-canonical-property-names-ecmascript | 2.0.1 | MIT | shipped |
| unicode-match-property-ecmascript | 2.0.0 | MIT | shipped |
| unicode-match-property-value-ecmascript | 2.2.1 | MIT | shipped |
| unicode-property-aliases-ecmascript | 2.2.0 | MIT | shipped |
| unimodules-app-loader | 58.0.2 | MIT | shipped |
| universalify | 2.0.1 | MIT | development only |
| unpipe | 1.0.0 | MIT | shipped |
| unrs-resolver | 1.13.0 | MIT | development only |
| update-browserslist-db | 1.4.0 | MIT | shipped |
| uri-js | 4.4.1 | BSD-2-Clause | development only |
| use-latest-callback | 0.2.6 | MIT | shipped |
| usehooks-ts | 3.1.1 | MIT | shipped |
| utils-merge | 1.0.1 | MIT | shipped |
| validate-npm-package-name | 5.0.1 | ISC | shipped |
| vary | 1.1.2 | MIT | shipped |
| vlq | 1.0.1 | MIT | shipped |
| warn-once | 0.1.1 | MIT | shipped |
| wcwidth | 1.0.1 | MIT | shipped |
| web-streams-polyfill | 4.5.1 | MIT | shipped |
| webidl-conversions | 3.0.1 | BSD-2-Clause | shipped |
| webidl-conversions | 5.0.0 | BSD-2-Clause | shipped |
| webrtc-adapter | 9.0.6 | BSD-3-Clause | shipped |
| well-known-symbols | 4.1.0 | MIT | shipped |
| whatwg-fetch | 3.6.20 | MIT | shipped |
| whatwg-url | 5.0.0 | MIT | shipped |
| whatwg-url-minimum | 0.2.0 | MIT | shipped |
| whatwg-url-without-unicode | 8.0.0-3 | MIT | shipped |
| which | 2.0.2 | ISC | shipped |
| which-boxed-primitive | 1.1.1 | MIT | shipped |
| which-builtin-type | 1.2.1 | MIT | shipped |
| which-collection | 1.0.2 | MIT | shipped |
| which-module | 2.0.1 | ISC | shipped |
| which-typed-array | 1.1.24 | MIT | shipped |
| word-wrap | 1.2.5 | MIT | development only |
| wrap-ansi | 6.2.0 | MIT | shipped |
| wrap-ansi | 7.0.0 | MIT | shipped |
| ws | 8.23.1 | MIT | shipped |
| ws | 7.5.14 | MIT | shipped |
| xcode | 4.0.0 | Apache-2.0 | shipped |
| xml2js | 0.6.0 | MIT | shipped |
| xmlbuilder | 11.0.1 | MIT | shipped |
| xmlbuilder | 15.1.1 | MIT | shipped |
| y18n | 4.0.3 | ISC | shipped |
| y18n | 5.0.8 | ISC | shipped |
| yallist | 3.1.1 | ISC | shipped |
| yaml | 2.9.1 | ISC | development only |
| yargs | 15.4.1 | MIT | shipped |
| yargs | 17.7.3 | MIT | shipped |
| yargs-parser | 18.1.3 | ISC | shipped |
| yargs-parser | 21.1.1 | ISC | shipped |
| yocto-queue | 0.1.0 | MIT | development only |
| zod | 4.6.7 | MIT | development only |
| zod-validation-error | 4.0.2 | MIT | development only |
| zxing-wasm | 3.1.8 | MIT | shipped |

### SWK Inside app (native)

| Package | Version | Licence | Used in |
| --- | --- | --- | --- |
| @babel/code-frame | 7.29.17 | MIT | shipped |
| @babel/compat-data | 7.29.17 | MIT | shipped |
| @babel/core | 7.29.16 | MIT | shipped |
| @babel/generator | 7.29.17 | MIT | shipped |
| @babel/helper-annotate-as-pure | 7.29.17 | MIT | shipped |
| @babel/helper-compilation-targets | 7.29.17 | MIT | shipped |
| @babel/helper-create-class-features-plugin | 7.29.17 | MIT | shipped |
| @babel/helper-create-regexp-features-plugin | 7.29.14 | MIT | shipped |
| @babel/helper-define-polyfill-provider | 0.6.8 | MIT | shipped |
| @babel/helper-globals | 7.29.17 | MIT | shipped |
| @babel/helper-member-expression-to-functions | 7.29.17 | MIT | shipped |
| @babel/helper-module-imports | 7.29.17 | MIT | shipped |
| @babel/helper-module-transforms | 7.29.16 | MIT | shipped |
| @babel/helper-optimise-call-expression | 7.29.17 | MIT | shipped |
| @babel/helper-plugin-utils | 7.29.17 | MIT | shipped |
| @babel/helper-remap-async-to-generator | 7.29.7 | MIT | shipped |
| @babel/helper-replace-supers | 7.29.17 | MIT | shipped |
| @babel/helper-skip-transparent-expression-wrappers | 7.29.17 | MIT | shipped |
| @babel/helper-string-parser | 7.29.17 | MIT | shipped |
| @babel/helper-validator-identifier | 7.29.17 | MIT | shipped |
| @babel/helper-validator-option | 7.29.17 | MIT | shipped |
| @babel/helper-wrap-function | 7.29.15 | MIT | shipped |
| @babel/helpers | 7.29.16 | MIT | shipped |
| @babel/parser | 7.29.17 | MIT | shipped |
| @babel/plugin-proposal-decorators | 7.29.17 | MIT | shipped |
| @babel/plugin-proposal-export-default-from | 7.29.15 | MIT | shipped |
| @babel/plugin-syntax-decorators | 7.29.17 | MIT | shipped |
| @babel/plugin-syntax-dynamic-import | 7.8.3 | MIT | shipped |
| @babel/plugin-syntax-export-default-from | 7.29.7 | MIT | shipped |
| @babel/plugin-syntax-flow | 7.29.7 | MIT | shipped |
| @babel/plugin-syntax-jsx | 7.29.17 | MIT | shipped |
| @babel/plugin-syntax-nullish-coalescing-operator | 7.8.3 | MIT | shipped |
| @babel/plugin-syntax-optional-chaining | 7.8.3 | MIT | shipped |
| @babel/plugin-syntax-typescript | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-arrow-functions | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-async-generator-functions | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-async-to-generator | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-block-scoping | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-class-properties | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-class-static-block | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-classes | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-destructuring | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-export-namespace-from | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-flow-strip-types | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-for-of | 7.29.15 | MIT | shipped |
| @babel/plugin-transform-logical-assignment-operators | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-modules-commonjs | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-named-capturing-groups-regex | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-nullish-coalescing-operator | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-object-rest-spread | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-optional-catch-binding | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-optional-chaining | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-parameters | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-private-methods | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-private-property-in-object | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-react-display-name | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-react-jsx | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-react-jsx-development | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-react-jsx-self | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-react-jsx-source | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-react-pure-annotations | 7.29.17 | MIT | shipped |
| @babel/plugin-transform-regenerator | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-runtime | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-shorthand-properties | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-template-literals | 7.29.7 | MIT | shipped |
| @babel/plugin-transform-typescript | 7.29.16 | MIT | shipped |
| @babel/plugin-transform-unicode-regex | 7.29.7 | MIT | shipped |
| @babel/preset-typescript | 7.29.16 | MIT | shipped |
| @babel/runtime | 7.29.16 | MIT | shipped |
| @babel/template | 7.29.17 | MIT | shipped |
| @babel/traverse | 7.29.17 | MIT | shipped |
| @babel/types | 7.29.17 | MIT | shipped |
| @bufbuild/protobuf | 1.10.1 | (Apache-2.0 AND BSD-3-Clause) | shipped |
| @config-plugins/react-native-webrtc | 15.0.2 | MIT | shipped |
| @eslint-community/eslint-utils | 4.10.1 | MIT | development only |
| @eslint-community/regexpp | 4.12.4 | MIT | development only |
| @eslint/config-array | 0.21.2 | Apache-2.0 | development only |
| @eslint/config-helpers | 0.4.2 | Apache-2.0 | development only |
| @eslint/core | 0.17.0 | Apache-2.0 | development only |
| @eslint/eslintrc | 3.3.7 | MIT | development only |
| @eslint/js | 9.39.5 | MIT | development only |
| @eslint/object-schema | 2.1.7 | Apache-2.0 | development only |
| @eslint/plugin-kit | 0.4.1 | Apache-2.0 | development only |
| @expo-google-fonts/material-symbols | 0.4.55 | MIT AND Apache-2.0 | shipped |
| @expo/cli | 58.1.23 | MIT | shipped |
| @expo/code-signing-certificates | 0.0.7 | MIT | shipped |
| @expo/config | 58.0.13 | MIT | shipped |
| @expo/config-plugins | 58.0.14 | MIT | shipped |
| @expo/config-types | 58.0.3 | MIT | shipped |
| @expo/devcert | 1.2.2 | MIT | shipped |
| @expo/devtools | 58.0.2 | MIT | shipped |
| @expo/dom-webview | 58.0.2 | MIT | shipped |
| @expo/env | 2.6.0 | MIT | shipped |
| @expo/fingerprint | 0.22.0 | MIT | shipped |
| @expo/image-utils | 0.12.7 | MIT | shipped |
| @expo/inline-modules | 0.2.11 | MIT | shipped |
| @expo/json-file | 11.2.1 | MIT | shipped |
| @expo/local-build-cache-provider | 58.0.13 | MIT | shipped |
| @expo/log-box | 58.0.15 | MIT | shipped |
| @expo/log-box-utils | 58.0.2 | MIT | shipped |
| @expo/metro | 58.1.0 | MIT | shipped |
| @expo/metro-config | 58.0.25 | MIT | shipped |
| @expo/metro-file-map | 58.0.8 | MIT | shipped |
| @expo/metro-runtime | 58.0.18 | MIT | shipped |
| @expo/modules-macros-linux-arm64 | 0.33.0 | MIT | shipped |
| @expo/modules-macros-linux-x64 | 0.33.0 | MIT | shipped |
| @expo/modules-macros-win32-arm64 | 0.33.0 | MIT | shipped |
| @expo/modules-macros-win32-x64 | 0.33.0 | MIT | shipped |
| @expo/osascript | 2.8.1 | MIT | shipped |
| @expo/package-manager | 1.14.2 | MIT | shipped |
| @expo/platforms | 58.0.1 | MIT | shipped |
| @expo/plist | 0.10.2 | MIT | shipped |
| @expo/prebuild-config | 58.0.21 | MIT | shipped |
| @expo/require-utils | 58.0.6 | MIT | shipped |
| @expo/router-server | 58.0.25 | MIT | shipped |
| @expo/schema-utils | 58.0.3 | MIT | shipped |
| @expo/sdk-runtime-versions | 1.0.1 | MIT | shipped |
| @expo/spawn-async | 1.8.0 | MIT | shipped |
| @expo/sudo-prompt | 9.3.2 | MIT | shipped |
| @expo/ws-tunnel | 2.1.1 | MIT | shipped |
| @expo/xcpretty | 4.4.7 | MIT | shipped |
| @floating-ui/core | 1.8.0 | MIT | shipped |
| @floating-ui/dom | 1.8.0 | MIT | shipped |
| @floating-ui/utils | 0.2.12 | MIT | shipped |
| @humanfs/core | 0.19.2 | Apache-2.0 | development only |
| @humanfs/node | 0.16.8 | Apache-2.0 | development only |
| @humanfs/types | 0.15.0 | Apache-2.0 | development only |
| @humanwhocodes/module-importer | 1.0.1 | Apache-2.0 | development only |
| @humanwhocodes/retry | 0.4.3 | Apache-2.0 | development only |
| @isaacs/nonrecursive-glob-match | 1.1.0 | BlueOak-1.0.0 | development only |
| @isaacs/ttlcache | 1.4.1 | ISC | shipped |
| @jest/schemas | 29.6.3 | MIT | shipped |
| @jest/types | 29.6.3 | MIT | shipped |
| @jridgewell/gen-mapping | 0.3.13 | MIT | shipped |
| @jridgewell/remapping | 2.3.5 | MIT | shipped |
| @jridgewell/resolve-uri | 3.1.3 | MIT | shipped |
| @jridgewell/source-map | 0.3.11 | MIT | shipped |
| @jridgewell/sourcemap-codec | 1.6.0 | MIT | shipped |
| @jridgewell/trace-mapping | 0.3.31 | MIT | shipped |
| @livekit/components-core | 0.12.17 | Apache-2.0 | shipped |
| @livekit/components-react | 2.9.26 | Apache-2.0 | shipped |
| @livekit/mutex | 1.1.1 | Apache-2.0 | shipped |
| @livekit/protocol | 1.56.0 | Apache-2.0 | shipped |
| @livekit/react-native | 3.2.0 | Apache-2.0 | shipped |
| @livekit/react-native-expo-plugin | 1.2.0 | Apache-2.0 | shipped |
| @livekit/react-native-webrtc | 150.2.0 | MIT | shipped |
| @nolyfill/is-core-module | 1.0.39 | MIT | development only |
| @noxcturnal/noxcturnal-darwin-arm64 | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-darwin-x64 | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-linux-arm64-gnu | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-linux-arm64-musl | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-linux-x64-gnu | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-linux-x64-musl | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-win32-arm64-msvc | 0.2.2 | MIT | shipped |
| @noxcturnal/noxcturnal-win32-x64-msvc | 0.2.2 | MIT | shipped |
| @oxc-project/types | 0.154.0 | MIT | shipped |
| @radix-ui/primitive | 1.2.0 | MIT | shipped |
| @radix-ui/react-collection | 1.2.0 | MIT | shipped |
| @radix-ui/react-compose-refs | 1.1.5 | MIT | shipped |
| @radix-ui/react-context | 1.3.0 | MIT | shipped |
| @radix-ui/react-direction | 1.2.0 | MIT | shipped |
| @radix-ui/react-id | 1.1.4 | MIT | shipped |
| @radix-ui/react-presence | 1.1.11 | MIT | shipped |
| @radix-ui/react-primitive | 2.2.0 | MIT | shipped |
| @radix-ui/react-roving-focus | 1.2.1 | MIT | shipped |
| @radix-ui/react-slot | 1.5.0 | MIT | shipped |
| @radix-ui/react-tabs | 1.2.1 | MIT | shipped |
| @radix-ui/react-use-callback-ref | 1.1.5 | MIT | shipped |
| @radix-ui/react-use-controllable-state | 1.3.0 | MIT | shipped |
| @radix-ui/react-use-effect-event | 0.0.5 | MIT | shipped |
| @radix-ui/react-use-is-hydrated | 0.1.3 | MIT | shipped |
| @radix-ui/react-use-layout-effect | 1.1.4 | MIT | shipped |
| @react-native/asset-utils | 0.88.1 | MIT | shipped |
| @react-native/babel-plugin-codegen | 0.88.1 | MIT | shipped |
| @react-native/babel-preset | 0.88.1 | MIT | shipped |
| @react-native/codegen | 0.88.1 | MIT | shipped |
| @react-native/community-cli-plugin | 0.88.1 | MIT | shipped |
| @react-native/debugger-frontend | 0.88.1 | BSD-3-Clause | shipped |
| @react-native/debugger-shell | 0.88.1 | MIT | shipped |
| @react-native/dev-middleware | 0.88.1 | MIT | shipped |
| @react-native/gradle-plugin | 0.88.1 | MIT | shipped |
| @react-native/js-polyfills | 0.88.1 | MIT | shipped |
| @react-native/metro-babel-transformer | 0.88.1 | MIT | shipped |
| @react-native/metro-config | 0.88.1 | MIT | shipped |
| @react-native/normalize-colors | 0.88.1 | MIT | shipped |
| @react-native/normalize-colors | 0.74.89 | MIT | shipped |
| @react-native/virtualized-lists | 0.88.1 | MIT | shipped |
| @rtsao/scc | 1.1.0 | MIT | development only |
| @sinclair/typebox | 0.27.12 | MIT | shipped |
| @types/babel__core | 7.20.5 | MIT | shipped |
| @types/babel__generator | 7.27.0 | MIT | shipped |
| @types/babel__template | 7.4.4 | MIT | shipped |
| @types/babel__traverse | 7.28.0 | MIT | shipped |
| @types/connect | 3.4.38 | MIT | shipped |
| @types/dom-mediacapture-record | 1.0.22 | MIT | shipped |
| @types/estree | 1.0.11 | MIT | development only |
| @types/istanbul-lib-coverage | 2.0.6 | MIT | shipped |
| @types/istanbul-lib-report | 3.0.3 | MIT | shipped |
| @types/istanbul-reports | 3.0.4 | MIT | shipped |
| @types/json-schema | 7.0.15 | MIT | development only |
| @types/json5 | 0.0.29 | MIT | development only |
| @types/node | 26.6.11 | MIT | shipped |
| @types/react | 19.3.3 | MIT | shipped |
| @types/react-test-renderer | 19.3.1 | MIT | shipped |
| @types/sdp-transform | 2.15.0 | MIT | shipped |
| @types/source-map | 0.5.2 | MIT | shipped |
| @types/ws | 7.4.7 | MIT | shipped |
| @types/yargs | 17.0.35 | MIT | shipped |
| @types/yargs-parser | 21.0.3 | MIT | shipped |
| @typescript-eslint/eslint-plugin | 8.74.0 | MIT | development only |
| @typescript-eslint/parser | 8.74.0 | MIT | development only |
| @typescript-eslint/project-service | 8.74.0 | MIT | development only |
| @typescript-eslint/scope-manager | 8.74.0 | MIT | development only |
| @typescript-eslint/tsconfig-utils | 8.74.0 | MIT | development only |
| @typescript-eslint/type-utils | 8.74.0 | MIT | development only |
| @typescript-eslint/types | 8.74.0 | MIT | development only |
| @typescript-eslint/typescript-estree | 8.74.0 | MIT | development only |
| @typescript-eslint/utils | 8.74.0 | MIT | development only |
| @typescript-eslint/visitor-keys | 8.74.0 | MIT | development only |
| @ungap/structured-clone | 1.4.0 | ISC | shipped |
| @unrs/resolver-binding-android-arm-eabi | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-android-arm64 | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-darwin-arm64 | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-darwin-x64 | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-freebsd-x64 | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-arm-gnueabihf | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-arm-musleabihf | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-arm64-gnu | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-arm64-musl | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-loong64-gnu | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-loong64-musl | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-ppc64-gnu | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-riscv64-gnu | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-riscv64-musl | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-s390x-gnu | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-x64-gnu | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-linux-x64-musl | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-openharmony-arm64 | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-win32-arm64-msvc | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-win32-ia32-msvc | 1.13.0 | MIT | development only |
| @unrs/resolver-binding-win32-x64-msvc | 1.13.0 | MIT | development only |
| @xmldom/xmldom | 0.8.15 | MIT | shipped |
| @xmldom/xmldom | 0.9.12 | MIT | shipped |
| 2g | 1.0.1 | MIT | shipped |
| abort-controller | 3.0.0 | MIT | shipped |
| accepts | 2.0.0 | MIT | shipped |
| accepts | 1.3.8 | MIT | shipped |
| acorn | 8.19.0 | MIT | shipped |
| acorn-jsx | 5.3.2 | MIT | development only |
| agent-base | 7.1.4 | MIT | shipped |
| agent-cli-detector | 0.1.8 | MIT | shipped |
| ajv | 6.15.0 | MIT | development only |
| anser | 1.4.10 | MIT | shipped |
| ansi-escapes | 4.3.2 | MIT | shipped |
| ansi-regex | 5.0.1 | MIT | shipped |
| ansi-regex | 4.1.1 | MIT | shipped |
| ansi-styles | 4.3.0 | MIT | shipped |
| ansi-styles | 3.2.1 | MIT | shipped |
| ansi-styles | 5.2.0 | MIT | shipped |
| arg | 5.0.2 | MIT | shipped |
| argparse | 2.0.1 | Python-2.0 | shipped |
| array-buffer-byte-length | 1.0.2 | MIT | shipped |
| array-includes | 3.2.0 | MIT | development only |
| array.prototype.at | 1.2.0 | MIT | shipped |
| array.prototype.findlast | 1.2.5 | MIT | development only |
| array.prototype.findlastindex | 1.2.6 | MIT | development only |
| array.prototype.flat | 1.3.3 | MIT | development only |
| array.prototype.flatmap | 1.3.3 | MIT | development only |
| array.prototype.map | 1.0.8 | MIT | shipped |
| array.prototype.tosorted | 1.1.4 | MIT | development only |
| arraybuffer.prototype.slice | 1.0.4 | MIT | shipped |
| asap | 2.0.6 | MIT | shipped |
| async-function | 1.0.0 | MIT | shipped |
| available-typed-arrays | 1.0.7 | MIT | shipped |
| babel-plugin-polyfill-corejs2 | 0.4.17 | MIT | shipped |
| babel-plugin-polyfill-corejs3 | 0.13.0 | MIT | shipped |
| babel-plugin-polyfill-regenerator | 0.6.8 | MIT | shipped |
| babel-plugin-react-compiler | 1.0.0 | MIT | shipped |
| babel-plugin-react-native-web | 0.21.4 | MIT | shipped |
| babel-plugin-syntax-hermes-parser | 0.36.1 | MIT | shipped |
| babel-plugin-transform-flow-enums | 0.0.2 | MIT | shipped |
| babel-preset-expo | 58.0.28 | MIT | shipped |
| badgin | 1.2.3 | MIT | shipped |
| balanced-match | 1.0.2 | MIT | development only |
| balanced-match | 4.0.4 | MIT | shipped |
| base64-js | 1.5.1 | MIT | shipped |
| baseline-browser-mapping | 2.11.41 | Apache-2.0 | shipped |
| big-integer | 1.6.52 | Unlicense | shipped |
| bplist-creator | 0.1.0 | MIT | shipped |
| bplist-parser | 0.3.1 | MIT | shipped |
| brace-expansion | 1.1.22 | MIT | development only |
| brace-expansion | 5.1.0 | MIT | shipped |
| braces | 3.0.3 | MIT | shipped |
| browserslist | 4.29.6 | MIT | shipped |
| bser | 2.1.2 | MIT | shipped |
| buffer | 5.7.1 | MIT | shipped |
| buffer-from | 1.1.2 | MIT | shipped |
| bytes | 3.1.2 | MIT | shipped |
| call-bind | 1.0.9 | MIT | shipped |
| call-bind-apply-helpers | 1.0.2 | MIT | shipped |
| call-bound | 1.0.4 | MIT | shipped |
| callsites | 3.1.0 | MIT | development only |
| camelcase | 6.3.0 | MIT | shipped |
| caniuse-lite | 1.0.30001829 | CC-BY-4.0 | shipped |
| chalk | 4.1.2 | MIT | shipped |
| chalk | 2.4.2 | MIT | shipped |
| ci-info | 3.9.0 | MIT | shipped |
| cli-cursor | 2.1.0 | MIT | shipped |
| cli-spinners | 2.9.2 | MIT | shipped |
| client-only | 0.0.1 | MIT | shipped |
| cliui | 8.0.1 | ISC | shipped |
| clone | 1.0.4 | MIT | shipped |
| clsx | 2.1.1 | MIT | shipped |
| color-convert | 2.0.1 | MIT | shipped |
| color-convert | 1.9.3 | MIT | shipped |
| color-name | 1.1.4 | MIT | shipped |
| color-name | 1.1.3 | MIT | shipped |
| commander | 12.1.0 | MIT | shipped |
| commander | 7.2.0 | MIT | shipped |
| commander | 2.20.3 | MIT | shipped |
| compressible | 2.0.18 | MIT | shipped |
| compression | 1.8.2 | MIT | shipped |
| concat-map | 0.0.1 | MIT | development only |
| connect | 3.7.0 | MIT | shipped |
| content-type | 2.1.0 | MIT | shipped |
| convert-source-map | 2.0.0 | MIT | shipped |
| core-js-compat | 3.51.0 | MIT | shipped |
| cross-fetch | 3.2.0 | MIT | shipped |
| cross-spawn | 7.1.2 | MIT | shipped |
| css-in-js-utils | 3.1.0 | MIT | shipped |
| csstype | 3.2.4 | MIT | shipped |
| data-view-buffer | 1.0.2 | MIT | shipped |
| data-view-byte-length | 1.0.2 | MIT | shipped |
| data-view-byte-offset | 1.0.1 | MIT | shipped |
| debug | 3.2.7 | MIT | shipped |
| debug | 4.3.4 | MIT | shipped |
| debug | 2.6.9 | MIT | shipped |
| debug | 4.4.3 | MIT | shipped |
| deep-is | 0.1.4 | MIT | development only |
| defaults | 1.0.4 | MIT | shipped |
| define-data-property | 1.1.4 | MIT | shipped |
| define-lazy-prop | 2.0.0 | MIT | shipped |
| define-properties | 1.2.1 | MIT | shipped |
| depd | 2.0.0 | MIT | shipped |
| destroy | 1.2.0 | MIT | shipped |
| detect-libc | 2.1.2 | Apache-2.0 | shipped |
| dnssd-advertise | 1.1.6 | MIT | shipped |
| doctrine | 2.1.0 | Apache-2.0 | development only |
| dunder-proto | 1.0.1 | MIT | shipped |
| ee-first | 1.1.1 | MIT | shipped |
| electron-to-chromium | 1.5.495 | ISC | shipped |
| emoji-regex | 8.0.0 | MIT | shipped |
| encodeurl | 1.0.4 | MIT | shipped |
| encodeurl | 2.0.3 | MIT | shipped |
| error-stack-parser | 2.1.4 | MIT | shipped |
| es-abstract | 1.24.2 | MIT | shipped |
| es-abstract-get | 1.0.0 | MIT | shipped |
| es-array-method-boxes-properly | 1.0.0 | MIT | shipped |
| es-define-property | 1.0.1 | MIT | shipped |
| es-errors | 1.3.0 | MIT | shipped |
| es-get-iterator | 1.1.3 | MIT | shipped |
| es-iterator-helpers | 1.4.0 | MIT | development only |
| es-object-atoms | 1.1.2 | MIT | shipped |
| es-set-tostringtag | 2.1.0 | MIT | shipped |
| es-shim-unscopables | 1.1.0 | MIT | shipped |
| es-to-primitive | 1.3.4 | MIT | shipped |
| escalade | 3.2.0 | MIT | shipped |
| escape-html | 1.0.3 | MIT | shipped |
| escape-string-regexp | 1.0.5 | MIT | shipped |
| escape-string-regexp | 4.0.0 | MIT | development only |
| eslint | 9.39.5 | MIT | development only |
| eslint-config-expo | 58.0.4 | MIT | development only |
| eslint-import-resolver-node | 0.3.10 | MIT | development only |
| eslint-import-resolver-typescript | 3.10.1 | ISC | development only |
| eslint-module-utils | 2.14.0 | MIT | development only |
| eslint-plugin-expo | 1.2.1 | MIT | development only |
| eslint-plugin-import | 2.32.0 | MIT | development only |
| eslint-plugin-react | 7.37.5 | MIT | development only |
| eslint-plugin-react-hooks | 7.1.1 | MIT | development only |
| eslint-scope | 8.4.0 | BSD-2-Clause | development only |
| eslint-visitor-keys | 3.4.3 | Apache-2.0 | development only |
| eslint-visitor-keys | 5.0.1 | Apache-2.0 | development only |
| eslint-visitor-keys | 4.2.1 | Apache-2.0 | development only |
| espree | 10.4.0 | BSD-2-Clause | development only |
| esquery | 1.7.0 | BSD-3-Clause | development only |
| esrecurse | 4.3.0 | BSD-2-Clause | development only |
| estraverse | 5.3.0 | BSD-2-Clause | development only |
| esutils | 2.0.3 | BSD-2-Clause | development only |
| etag | 1.8.1 | MIT | shipped |
| event-target-shim | 5.0.1 | MIT | shipped |
| events | 3.3.0 | MIT | shipped |
| expo | 58.1.1 | MIT | shipped |
| expo-application | 58.1.2 | MIT | shipped |
| expo-asset | 58.0.21 | MIT | shipped |
| expo-audio | 58.0.12 | MIT | shipped |
| expo-build-properties | 58.0.12 | MIT | shipped |
| expo-clipboard | 58.0.4 | MIT | shipped |
| expo-constants | 58.0.16 | MIT | shipped |
| expo-device | 58.0.5 | MIT | shipped |
| expo-file-system | 58.0.18 | MIT | shipped |
| expo-font | 58.0.12 | MIT | shipped |
| expo-glass-effect | 58.0.6 | MIT | shipped |
| expo-haptics | 58.0.8 | MIT | shipped |
| expo-image | 58.0.19 | MIT | shipped |
| expo-keep-awake | 58.0.4 | MIT | shipped |
| expo-linear-gradient | 58.0.4 | MIT | shipped |
| expo-linking | 58.0.17 | MIT | shipped |
| expo-local-authentication | 58.0.3 | MIT | shipped |
| expo-modules-autolinking | 58.1.0 | MIT | shipped |
| expo-modules-cli | 0.5.0 | MIT | shipped |
| expo-modules-core | 58.2.1 | MIT | shipped |
| expo-modules-jsi | 58.0.24 | MIT | shipped |
| expo-modules-macros | 0.33.0 | MIT | shipped |
| expo-notifications | 58.1.11 | MIT | shipped |
| expo-router | 58.0.34 | MIT | shipped |
| expo-secure-store | 58.0.3 | MIT | shipped |
| expo-server | 58.1.1 | MIT | shipped |
| expo-sharing | 58.0.24 | MIT | shipped |
| expo-splash-screen | 58.0.15 | MIT | shipped |
| expo-status-bar | 58.0.5 | MIT | shipped |
| expo-symbols | 58.0.5 | MIT | shipped |
| expo-system-ui | 58.0.7 | MIT | shipped |
| exponential-backoff | 3.1.3 | Apache-2.0 | shipped |
| fast-deep-equal | 3.1.3 | MIT | development only |
| fast-json-stable-stringify | 2.1.0 | MIT | development only |
| fast-levenshtein | 2.0.6 | MIT | development only |
| fb-dotslash | 0.5.8 | (MIT OR Apache-2.0) | shipped |
| fb-watchman | 2.0.4 | MIT | shipped |
| fbjs | 3.0.5 | MIT | shipped |
| fbjs-css-vars | 1.0.2 | MIT | shipped |
| fdir | 6.5.0 | MIT | shipped |
| fetch-nodeshim | 0.4.11 | MIT | shipped |
| file-entry-cache | 8.0.0 | MIT | development only |
| fill-range | 7.1.1 | MIT | shipped |
| finalhandler | 1.1.2 | MIT | shipped |
| find-up | 5.0.0 | MIT | development only |
| flat-cache | 4.0.1 | MIT | development only |
| flatted | 3.4.4 | ISC | development only |
| flow-enums-runtime | 0.0.6 | MIT | shipped |
| flow-estree | 0.340.0 | MIT | shipped |
| flow-estree | 0.327.0 | MIT | shipped |
| flow-estree | 0.331.0 | MIT | shipped |
| flow-estree | 0.336.0 | MIT | shipped |
| flow-parser | 0.340.0 | MIT | shipped |
| flow-parser | 0.327.0 | MIT | shipped |
| flow-parser | 0.331.0 | MIT | shipped |
| flow-parser | 0.336.0 | MIT | shipped |
| for-each | 0.3.5 | MIT | shipped |
| fresh | 0.5.2 | MIT | shipped |
| function-bind | 1.1.2 | MIT | shipped |
| function.prototype.name | 1.2.0 | MIT | shipped |
| functions-have-names | 1.2.3 | MIT | shipped |
| generator-function | 2.0.1 | MIT | shipped |
| gensync | 1.0.0-beta.2 | MIT | shipped |
| get-caller-file | 2.0.5 | ISC | shipped |
| get-intrinsic | 1.3.0 | MIT | shipped |
| get-proto | 1.0.1 | MIT | shipped |
| get-symbol-description | 1.1.0 | MIT | shipped |
| get-tsconfig | 4.14.3 | MIT | development only |
| glob-parent | 6.0.2 | ISC | development only |
| globals | 16.5.0 | MIT | development only |
| globals | 14.0.0 | MIT | development only |
| globalthis | 1.0.4 | MIT | shipped |
| gopd | 1.2.0 | MIT | shipped |
| graceful-fs | 4.2.12 | BlueOak-1.0.0 | shipped |
| has-bigints | 1.1.0 | MIT | shipped |
| has-flag | 4.0.0 | MIT | shipped |
| has-flag | 3.0.0 | MIT | shipped |
| has-property-descriptors | 1.0.2 | MIT | shipped |
| has-proto | 1.2.0 | MIT | shipped |
| has-symbols | 1.1.0 | MIT | shipped |
| has-tostringtag | 1.0.2 | MIT | shipped |
| hasown | 2.0.4 | MIT | shipped |
| hermes-compiler | 260318099.0.5 | MIT | shipped |
| hermes-estree | 0.25.1 | MIT | development only |
| hermes-estree | 0.36.1 | MIT | shipped |
| hermes-parser | 0.25.1 | MIT | development only |
| hermes-parser | 0.36.1 | MIT | shipped |
| hosted-git-info | 7.0.2 | ISC | shipped |
| http-errors | 2.0.1 | MIT | shipped |
| https-proxy-agent | 7.0.6 | MIT | shipped |
| hyphenate-style-name | 1.1.0 | BSD-3-Clause | shipped |
| ieee754 | 1.2.1 | BSD-3-Clause | shipped |
| ignore | 7.0.17 | MIT | development only |
| ignore | 5.3.2 | MIT | shipped |
| import-fresh | 3.3.1 | MIT | development only |
| imurmurhash | 0.1.4 | MIT | development only |
| inherits | 2.0.4 | ISC | shipped |
| inline-style-prefixer | 7.0.1 | MIT | shipped |
| internal-slot | 1.1.0 | MIT | shipped |
| invariant | 2.2.4 | MIT | shipped |
| is-arguments | 1.2.0 | MIT | shipped |
| is-array-buffer | 3.0.5 | MIT | shipped |
| is-async-function | 2.1.1 | MIT | shipped |
| is-bigint | 1.1.0 | MIT | shipped |
| is-boolean-object | 1.2.2 | MIT | shipped |
| is-bun-module | 2.0.0 | MIT | development only |
| is-callable | 1.2.7 | MIT | shipped |
| is-core-module | 2.18.0 | MIT | shipped |
| is-data-view | 1.0.2 | MIT | shipped |
| is-date-object | 1.1.0 | MIT | shipped |
| is-docker | 2.2.1 | MIT | shipped |
| is-document.all | 1.0.0 | MIT | shipped |
| is-extglob | 2.1.1 | MIT | development only |
| is-finalizationregistry | 1.1.1 | MIT | shipped |
| is-fullwidth-code-point | 3.0.0 | MIT | shipped |
| is-generator-function | 1.1.2 | MIT | shipped |
| is-glob | 4.0.3 | MIT | development only |
| is-map | 2.0.3 | MIT | shipped |
| is-negative-zero | 2.0.3 | MIT | shipped |
| is-number | 7.0.0 | MIT | shipped |
| is-number-object | 1.1.1 | MIT | shipped |
| is-regex | 1.2.1 | MIT | shipped |
| is-set | 2.0.3 | MIT | shipped |
| is-shared-array-buffer | 1.0.4 | MIT | shipped |
| is-string | 1.1.1 | MIT | shipped |
| is-symbol | 1.1.1 | MIT | shipped |
| is-typed-array | 1.1.15 | MIT | shipped |
| is-weakmap | 2.0.2 | MIT | shipped |
| is-weakref | 1.1.1 | MIT | shipped |
| is-weakset | 2.0.4 | MIT | shipped |
| is-wsl | 2.2.0 | MIT | shipped |
| isarray | 2.0.5 | MIT | shipped |
| isexe | 2.0.0 | ISC | shipped |
| iterate-iterator | 1.0.2 | MIT | shipped |
| iterate-value | 1.0.2 | MIT | shipped |
| iterator.prototype | 1.1.5 | MIT | development only |
| jest-get-type | 29.6.3 | MIT | shipped |
| jest-util | 29.7.0 | MIT | shipped |
| jest-validate | 29.7.0 | MIT | shipped |
| jest-worker | 29.7.0 | MIT | shipped |
| jimp-compact | 0.16.1 | MIT | shipped |
| jose | 6.3.1 | MIT | shipped |
| js-tokens | 4.0.0 | MIT | shipped |
| js-yaml | 4.3.2 | MIT | shipped |
| jsc-safe-url | 0.2.4 | 0BSD | shipped |
| jsesc | 3.1.0 | MIT | shipped |
| json-buffer | 3.0.1 | MIT | development only |
| json-schema-traverse | 0.4.1 | MIT | development only |
| json-stable-stringify-without-jsonify | 1.0.1 | MIT | development only |
| json5 | 2.2.3 | MIT | shipped |
| json5 | 1.0.2 | MIT | development only |
| jsx-ast-utils | 3.3.5 | MIT | development only |
| keyv | 4.5.4 | MIT | development only |
| kleur | 3.0.3 | MIT | shipped |
| lan-network | 0.2.1 | MIT | shipped |
| leven | 3.1.0 | MIT | shipped |
| levn | 0.4.1 | MIT | development only |
| lightningcss | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-android-arm64 | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-darwin-arm64 | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-darwin-x64 | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-freebsd-x64 | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-linux-arm-gnueabihf | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-linux-arm64-gnu | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-linux-arm64-musl | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-linux-x64-gnu | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-linux-x64-musl | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-win32-arm64-msvc | 1.33.0 | MPL-2.0 | shipped |
| lightningcss-win32-x64-msvc | 1.33.0 | MPL-2.0 | shipped |
| livekit-client | 2.26.3 | Apache-2.0 | shipped |
| locate-path | 6.0.0 | MIT | development only |
| lodash.debounce | 4.0.8 | MIT | shipped |
| lodash.merge | 4.6.2 | MIT | development only |
| lodash.throttle | 4.1.1 | MIT | shipped |
| log-symbols | 2.2.0 | MIT | shipped |
| loglevel | 1.9.2 | MIT | shipped |
| loose-envify | 1.4.0 | MIT | shipped |
| lru-cache | 10.4.3 | ISC | shipped |
| lru-cache | 5.1.1 | ISC | shipped |
| machina | 7.0.1 | MIT | shipped |
| math-intrinsics | 1.1.0 | MIT | shipped |
| memoize-one | 5.2.1 | MIT | shipped |
| memoize-one | 6.0.0 | MIT | shipped |
| merge-stream | 2.0.0 | MIT | shipped |
| metro | 0.88.1 | MIT | shipped |
| metro | 0.87.1 | MIT | shipped |
| metro | 0.87.3 | MIT | shipped |
| metro-babel-transformer | 0.88.1 | MIT | shipped |
| metro-babel-transformer | 0.87.1 | MIT | shipped |
| metro-babel-transformer | 0.87.3 | MIT | shipped |
| metro-cache | 0.88.1 | MIT | shipped |
| metro-cache | 0.87.1 | MIT | shipped |
| metro-cache | 0.87.3 | MIT | shipped |
| metro-cache-key | 0.88.1 | MIT | shipped |
| metro-cache-key | 0.87.1 | MIT | shipped |
| metro-cache-key | 0.87.3 | MIT | shipped |
| metro-config | 0.88.1 | MIT | shipped |
| metro-config | 0.87.3 | MIT | shipped |
| metro-config | 0.87.1 | MIT | shipped |
| metro-core | 0.88.1 | MIT | shipped |
| metro-core | 0.87.3 | MIT | shipped |
| metro-core | 0.87.1 | MIT | shipped |
| metro-file-map | 0.88.1 | MIT | shipped |
| metro-file-map | 0.87.3 | MIT | shipped |
| metro-file-map | 0.87.1 | MIT | shipped |
| metro-minify-terser | 0.88.1 | MIT | shipped |
| metro-minify-terser | 0.87.3 | MIT | shipped |
| metro-minify-terser | 0.87.1 | MIT | shipped |
| metro-resolver | 0.88.1 | MIT | shipped |
| metro-resolver | 0.87.3 | MIT | shipped |
| metro-resolver | 0.87.1 | MIT | shipped |
| metro-runtime | 0.88.1 | MIT | shipped |
| metro-runtime | 0.87.3 | MIT | shipped |
| metro-runtime | 0.87.1 | MIT | shipped |
| metro-source-map | 0.88.1 | MIT | shipped |
| metro-source-map | 0.87.3 | MIT | shipped |
| metro-source-map | 0.87.1 | MIT | shipped |
| metro-symbolicate | 0.88.1 | MIT | shipped |
| metro-symbolicate | 0.87.3 | MIT | shipped |
| metro-symbolicate | 0.87.1 | MIT | shipped |
| metro-transform-plugins | 0.88.1 | MIT | shipped |
| metro-transform-plugins | 0.87.3 | MIT | shipped |
| metro-transform-plugins | 0.87.1 | MIT | shipped |
| metro-transform-worker | 0.88.1 | MIT | shipped |
| metro-transform-worker | 0.87.3 | MIT | shipped |
| metro-transform-worker | 0.87.1 | MIT | shipped |
| micromatch | 4.0.8 | MIT | shipped |
| mime | 1.6.0 | MIT | shipped |
| mime-db | 1.52.0 | MIT | shipped |
| mime-db | 1.54.0 | MIT | shipped |
| mime-types | 2.1.35 | MIT | shipped |
| mime-types | 3.0.2 | MIT | shipped |
| mimic-fn | 1.2.0 | MIT | shipped |
| minimatch | 3.1.5 | ISC | development only |
| minimatch | 11.0.9 | BlueOak-1.0.0 | development only |
| minimatch | 10.2.6 | BlueOak-1.0.0 | shipped |
| minimist | 1.2.8 | MIT | development only |
| ms | 2.1.2 | MIT | shipped |
| ms | 2.0.0 | MIT | shipped |
| ms | 2.1.3 | MIT | shipped |
| multitars | 1.0.3 | MIT | shipped |
| nanoid | 3.3.20 | MIT | shipped |
| napi-postinstall | 0.3.8 | MIT | development only |
| natural-compare | 1.4.0 | MIT | development only |
| negotiator | 0.6.4 | MIT | shipped |
| negotiator | 0.6.3 | MIT | shipped |
| negotiator | 1.1.0 | MIT | shipped |
| node-exports-info | 1.6.2 | MIT | development only |
| node-fetch | 2.7.0 | MIT | shipped |
| node-forge | 1.4.4 | (BSD-3-Clause OR GPL-2.0) | shipped |
| node-int64 | 0.4.0 | MIT | shipped |
| node-releases | 2.0.66 | MIT | shipped |
| noxcturnal | 0.2.2 | MIT | shipped |
| npm-package-arg | 11.0.3 | ISC | shipped |
| nullthrows | 1.1.1 | MIT | shipped |
| ob1 | 0.88.1 | MIT | shipped |
| ob1 | 0.87.3 | MIT | shipped |
| ob1 | 0.87.1 | MIT | shipped |
| object-assign | 4.1.1 | MIT | shipped |
| object-inspect | 1.14.0 | MIT | shipped |
| object-keys | 1.1.1 | MIT | shipped |
| object.assign | 4.1.7 | MIT | shipped |
| object.entries | 1.1.9 | MIT | development only |
| object.fromentries | 2.0.8 | MIT | development only |
| object.groupby | 1.0.3 | MIT | development only |
| object.values | 1.2.1 | MIT | development only |
| on-finished | 2.3.0 | MIT | shipped |
| on-finished | 2.4.2 | MIT | shipped |
| on-headers | 1.1.0 | MIT | shipped |
| onetime | 2.0.1 | MIT | shipped |
| open | 8.4.2 | MIT | shipped |
| optionator | 0.9.4 | MIT | development only |
| ora | 3.4.0 | MIT | shipped |
| own-keys | 1.0.2 | MIT | shipped |
| p-limit | 3.1.0 | MIT | development only |
| p-locate | 5.0.0 | MIT | development only |
| parent-module | 1.0.1 | MIT | development only |
| parse-png | 2.1.0 | MIT | shipped |
| parseurl | 1.3.3 | MIT | shipped |
| path-exists | 4.0.0 | MIT | development only |
| path-key | 3.1.1 | MIT | shipped |
| path-parse | 1.0.7 | MIT | shipped |
| picocolors | 1.1.1 | ISC | shipped |
| picomatch | 2.3.2 | MIT | shipped |
| picomatch | 4.0.7 | MIT | shipped |
| plist | 3.1.1 | MIT | shipped |
| pngjs | 3.4.0 | MIT | shipped |
| possible-typed-array-names | 1.1.0 | MIT | shipped |
| postcss | 8.5.34 | MIT | shipped |
| postcss-value-parser | 4.2.0 | MIT | shipped |
| prelude-ls | 1.2.1 | MIT | development only |
| pretty-format | 29.7.0 | MIT | shipped |
| proc-log | 4.2.0 | ISC | shipped |
| progress | 2.0.3 | MIT | shipped |
| promise | 7.3.1 | MIT | shipped |
| promise | 8.3.0 | MIT | shipped |
| promise.allsettled | 1.0.7 | MIT | shipped |
| prompts | 2.4.2 | MIT | shipped |
| prop-types | 15.8.1 | MIT | development only |
| punycode | 2.3.1 | MIT | shipped |
| range-parser | 1.2.1 | MIT | shipped |
| react | 19.3.0 | MIT | shipped |
| react-devtools-core | 6.1.5 | MIT | shipped |
| react-dom | 19.3.0 | MIT | shipped |
| react-fast-compare | 3.2.4 | MIT | shipped |
| react-freeze | 1.0.4 | MIT | shipped |
| react-is | 18.3.1 | MIT | shipped |
| react-is | 16.13.1 | MIT | development only |
| react-is | 19.3.1 | MIT | shipped |
| react-native | 0.88.1 | MIT | shipped |
| react-native-drawer-layout | 4.2.13 | MIT | shipped |
| react-native-gesture-handler | 3.3.0 | MIT | shipped |
| react-native-is-edge-to-edge | 1.3.1 | MIT | shipped |
| react-native-reanimated | 4.7.1 | MIT | shipped |
| react-native-safe-area-context | 5.11.1 | MIT | shipped |
| react-native-screens | 4.30.1 | MIT | shipped |
| react-native-url-polyfill | 3.0.0 | MIT | shipped |
| react-native-web | 0.21.4 | MIT | shipped |
| react-native-worklets | 0.13.0 | MIT | shipped |
| react-refresh | 0.14.2 | MIT | shipped |
| reflect.getprototypeof | 1.0.10 | MIT | shipped |
| regenerate | 1.5.0 | MIT | shipped |
| regenerate-unicode-properties | 10.3.0 | MIT | shipped |
| regenerator-runtime | 0.13.11 | MIT | shipped |
| regexp.prototype.flags | 1.5.4 | MIT | shipped |
| regexpu-core | 6.5.5 | MIT | shipped |
| regjsgen | 0.8.0 | MIT | shipped |
| regjsparser | 1.0.1 | BSD-2-Clause | shipped |
| require-directory | 2.1.1 | MIT | shipped |
| resolve | 2.0.0-next.7 | MIT | development only |
| resolve | 1.22.14 | MIT | shipped |
| resolve-from | 4.0.0 | MIT | development only |
| resolve-from | 5.0.0 | MIT | shipped |
| resolve-pkg-maps | 1.0.0 | MIT | development only |
| resolve-workspace-root | 2.0.1 | MIT | shipped |
| restore-cursor | 2.0.0 | MIT | shipped |
| rxjs | 7.8.2 | Apache-2.0 | shipped |
| safe-array-concat | 1.1.4 | MIT | shipped |
| safe-buffer | 5.2.1 | MIT | shipped |
| safe-push-apply | 1.0.0 | MIT | shipped |
| safe-regex-test | 1.1.0 | MIT | shipped |
| sandbox-cli-detector | 0.2.0 | MIT | shipped |
| sax | 1.6.1 | BlueOak-1.0.0 | shipped |
| scheduler | 0.28.0 | MIT | shipped |
| sdp | 3.2.3 | MIT | shipped |
| sdp-transform | 2.15.0 | MIT | shipped |
| semver | 7.8.6 | ISC | shipped |
| semver | 6.3.2 | ISC | shipped |
| send | 0.19.2 | MIT | shipped |
| serialize-error | 2.1.0 | MIT | shipped |
| serve-static | 1.16.3 | MIT | shipped |
| server-only | 0.0.1 | MIT | shipped |
| set-function-length | 1.2.2 | MIT | shipped |
| set-function-name | 2.0.2 | MIT | shipped |
| set-proto | 1.0.0 | MIT | shipped |
| setimmediate | 1.0.5 | MIT | shipped |
| setprototypeof | 1.2.0 | ISC | shipped |
| sf-symbols-typescript | 2.2.0 | MIT | shipped |
| shebang-command | 2.0.0 | MIT | shipped |
| shebang-regex | 3.0.0 | MIT | shipped |
| shell-quote | 1.12.0 | MIT | shipped |
| side-channel | 1.1.1 | MIT | shipped |
| side-channel-list | 1.0.1 | MIT | shipped |
| side-channel-map | 1.0.1 | MIT | shipped |
| side-channel-weakmap | 1.0.2 | MIT | shipped |
| signal-exit | 3.0.7 | ISC | shipped |
| simple-plist | 1.3.1 | MIT | shipped |
| sisteransi | 1.0.5 | MIT | shipped |
| slugify | 1.6.9 | MIT | shipped |
| source-map | 0.5.7 | BSD-3-Clause | shipped |
| source-map | 0.6.1 | BSD-3-Clause | shipped |
| source-map-js | 1.3.0 | BSD-3-Clause | shipped |
| source-map-support | 0.5.21 | MIT | shipped |
| stable-hash | 0.0.5 | MIT | development only |
| stackframe | 1.3.4 | MIT | shipped |
| stacktrace-parser | 0.1.11 | MIT | shipped |
| standard-navigation | 0.0.5 | MIT | shipped |
| statuses | 2.0.2 | MIT | shipped |
| statuses | 1.5.0 | MIT | shipped |
| stop-iteration-iterator | 1.1.0 | MIT | shipped |
| stream-buffers | 2.2.0 | Unlicense | shipped |
| string-width | 4.2.3 | MIT | shipped |
| string.prototype.matchall | 4.1.0 | MIT | development only |
| string.prototype.repeat | 1.0.0 | MIT | development only |
| string.prototype.trim | 1.2.11 | MIT | shipped |
| string.prototype.trimend | 1.0.10 | MIT | shipped |
| string.prototype.trimstart | 1.0.8 | MIT | shipped |
| strip-ansi | 5.2.0 | MIT | shipped |
| strip-ansi | 6.0.1 | MIT | shipped |
| strip-bom | 3.0.0 | MIT | development only |
| strip-json-comments | 3.1.1 | MIT | development only |
| structured-headers | 0.4.1 | MIT | shipped |
| styleq | 0.1.3 | MIT | shipped |
| supports-color | 8.1.1 | MIT | shipped |
| supports-color | 5.5.0 | MIT | shipped |
| supports-color | 7.2.0 | MIT | shipped |
| supports-hyperlinks | 2.3.0 | MIT | shipped |
| supports-preserve-symlinks-flag | 1.0.0 | MIT | shipped |
| terminal-link | 2.1.1 | MIT | shipped |
| terser | 5.51.4 | BSD-2-Clause | shipped |
| throat | 5.0.0 | MIT | shipped |
| tinyglobby | 0.2.17 | MIT | shipped |
| to-regex-range | 5.0.1 | MIT | shipped |
| toidentifier | 1.0.1 | MIT | shipped |
| toqr | 0.1.1 | MIT | shipped |
| tr46 | 0.0.3 | MIT | shipped |
| ts-api-utils | 2.5.0 | MIT | development only |
| tsconfig-paths | 3.15.0 | MIT | development only |
| tslib | 2.8.1 | 0BSD | shipped |
| tslib | 2.9.1 | 0BSD | shipped |
| type-check | 0.4.0 | MIT | development only |
| type-fest | 0.21.3 | (MIT OR CC0-1.0) | shipped |
| type-fest | 0.7.1 | (MIT OR CC0-1.0) | shipped |
| typed-array-buffer | 1.0.3 | MIT | shipped |
| typed-array-byte-length | 1.0.3 | MIT | shipped |
| typed-array-byte-offset | 1.0.5 | MIT | shipped |
| typed-array-length | 1.0.8 | MIT | shipped |
| typed-emitter | 2.1.0 | MIT | shipped |
| typescript | 6.0.3 | Apache-2.0 | shipped |
| ua-parser-js | 1.0.41 | MIT | shipped |
| ua-parser-js | 0.7.41 | MIT | shipped |
| unbox-primitive | 1.1.0 | MIT | shipped |
| undici-types | 8.9.0 | MIT | shipped |
| unicode-canonical-property-names-ecmascript | 2.0.1 | MIT | shipped |
| unicode-match-property-ecmascript | 2.0.0 | MIT | shipped |
| unicode-match-property-value-ecmascript | 2.2.1 | MIT | shipped |
| unicode-property-aliases-ecmascript | 2.2.0 | MIT | shipped |
| unpipe | 1.0.0 | MIT | shipped |
| unrs-resolver | 1.13.0 | MIT | development only |
| update-browserslist-db | 1.4.0 | MIT | shipped |
| uri-js | 4.4.1 | BSD-2-Clause | development only |
| use-latest-callback | 0.2.6 | MIT | shipped |
| usehooks-ts | 3.1.1 | MIT | shipped |
| utils-merge | 1.0.1 | MIT | shipped |
| validate-npm-package-name | 5.0.1 | ISC | shipped |
| vary | 1.1.2 | MIT | shipped |
| vlq | 1.0.1 | MIT | shipped |
| warn-once | 0.1.1 | MIT | shipped |
| wcwidth | 1.0.1 | MIT | shipped |
| web-streams-polyfill | 4.5.1 | MIT | shipped |
| webidl-conversions | 3.0.1 | BSD-2-Clause | shipped |
| webidl-conversions | 5.0.0 | BSD-2-Clause | shipped |
| webrtc-adapter | 9.0.6 | BSD-3-Clause | shipped |
| well-known-symbols | 4.1.0 | MIT | shipped |
| whatwg-fetch | 3.6.20 | MIT | shipped |
| whatwg-url | 5.0.0 | MIT | shipped |
| whatwg-url-minimum | 0.2.0 | MIT | shipped |
| whatwg-url-without-unicode | 8.0.0-3 | MIT | shipped |
| which | 2.0.2 | ISC | shipped |
| which-boxed-primitive | 1.1.1 | MIT | shipped |
| which-builtin-type | 1.2.1 | MIT | shipped |
| which-collection | 1.0.2 | MIT | shipped |
| which-typed-array | 1.1.24 | MIT | shipped |
| word-wrap | 1.2.5 | MIT | development only |
| wrap-ansi | 7.0.0 | MIT | shipped |
| ws | 8.23.1 | MIT | shipped |
| ws | 7.5.14 | MIT | shipped |
| xcode | 4.0.0 | Apache-2.0 | shipped |
| xml2js | 0.6.0 | MIT | shipped |
| xmlbuilder | 11.0.1 | MIT | shipped |
| xmlbuilder | 15.1.1 | MIT | shipped |
| y18n | 5.0.8 | ISC | shipped |
| yallist | 3.1.1 | ISC | shipped |
| yargs | 17.7.3 | MIT | shipped |
| yargs-parser | 21.1.1 | ISC | shipped |
| yocto-queue | 0.1.0 | MIT | development only |
| zod | 4.6.7 | MIT | development only |
| zod-validation-error | 4.0.2 | MIT | development only |

### SWK OS app (web wrapper)

| Package | Version | Licence | Used in |
| --- | --- | --- | --- |
| @capacitor/android | 8.6.3 | MIT | shipped |
| @capacitor/app | 8.1.2 | MIT | shipped |
| @capacitor/browser | 8.0.5 | MIT | shipped |
| @capacitor/camera | 8.2.7 | MIT | shipped |
| @capacitor/cli | 8.7.2 | MIT | development only |
| @capacitor/core | 8.6.3 | MIT | shipped |
| @capacitor/haptics | 8.0.2 | MIT | shipped |
| @capacitor/keyboard | 8.0.6 | MIT | shipped |
| @capacitor/network | 8.0.1 | MIT | shipped |
| @capacitor/push-notifications | 8.1.3 | MIT | shipped |
| @capacitor/splash-screen | 8.0.2 | MIT | shipped |
| @ionic/cli-framework-output | 2.2.8 | MIT | development only |
| @ionic/utils-array | 2.1.6 | MIT | development only |
| @ionic/utils-fs | 3.1.7 | MIT | development only |
| @ionic/utils-object | 2.1.6 | MIT | development only |
| @ionic/utils-process | 2.1.12 | MIT | development only |
| @ionic/utils-stream | 3.1.7 | MIT | development only |
| @ionic/utils-subprocess | 3.0.1 | MIT | development only |
| @ionic/utils-terminal | 2.3.5 | MIT | development only |
| @isaacs/nonrecursive-glob-match | 1.1.10 | BlueOak-1.0.0 | development only |
| @types/fs-extra | 8.1.5 | MIT | development only |
| @types/node | 26.6.6 | MIT | development only |
| @types/slice-ansi | 4.0.0 | MIT | development only |
| @xmldom/xmldom | 0.9.12 | MIT | development only |
| ansi-regex | 5.0.1 | MIT | development only |
| ansi-styles | 4.3.0 | MIT | development only |
| astral-regex | 2.0.0 | MIT | development only |
| at-least-node | 1.0.0 | ISC | development only |
| balanced-match | 4.0.4 | MIT | development only |
| base64-js | 1.5.1 | MIT | development only |
| big-integer | 1.6.52 | Unlicense | development only |
| bplist-creator | 0.1.1 | MIT | development only |
| bplist-parser | 0.3.2 | MIT | development only |
| brace-expansion | 5.1.6 | MIT | development only |
| buffer-crc32 | 0.2.13 | MIT | development only |
| color-convert | 2.0.1 | MIT | development only |
| color-name | 1.1.4 | MIT | development only |
| commander | 12.1.0 | MIT | development only |
| cross-spawn | 7.1.2 | MIT | development only |
| debug | 4.4.3 | MIT | development only |
| define-lazy-prop | 2.0.0 | MIT | development only |
| elementtree | 0.1.7 | Apache-2.0 | development only |
| emoji-regex | 8.0.0 | MIT | development only |
| env-paths | 2.2.1 | MIT | development only |
| fd-slicer | 1.1.0 | MIT | development only |
| fs-extra | 9.1.0 | MIT | development only |
| fs-extra | 11.4.1 | MIT | development only |
| glob | 14.0.6 | BlueOak-1.0.0 | development only |
| graceful-fs | 4.2.12 | BlueOak-1.0.0 | development only |
| inherits | 2.0.4 | ISC | development only |
| ini | 4.1.3 | ISC | development only |
| is-docker | 2.2.1 | MIT | development only |
| is-fullwidth-code-point | 3.0.0 | MIT | development only |
| is-wsl | 2.2.0 | MIT | development only |
| isexe | 2.0.0 | ISC | development only |
| jsonfile | 6.2.1 | MIT | development only |
| kleur | 4.1.5 | MIT | development only |
| kleur | 3.0.3 | MIT | development only |
| lru-cache | 11.5.3 | BlueOak-1.0.0 | development only |
| minimatch | 11.0.22 | BlueOak-1.0.0 | development only |
| minipass | 7.1.3 | BlueOak-1.0.0 | development only |
| ms | 2.1.3 | MIT | development only |
| native-run | 2.1.0 | MIT | development only |
| open | 8.4.2 | MIT | development only |
| package-json-from-dist | 1.0.1 | BlueOak-1.0.0 | development only |
| path-key | 3.1.1 | MIT | development only |
| path-scurry | 3.0.0 | BlueOak-1.0.0 | development only |
| pend | 1.2.0 | MIT | development only |
| plist | 3.1.1 | MIT | development only |
| prompts | 2.4.2 | MIT | development only |
| readable-stream | 3.6.2 | MIT | development only |
| rimraf | 6.1.4 | BlueOak-1.0.0 | development only |
| safe-buffer | 5.2.1 | MIT | development only |
| sax | 1.1.4 | ISC | development only |
| semver | 7.8.6 | ISC | development only |
| shebang-command | 2.0.0 | MIT | development only |
| shebang-regex | 3.0.0 | MIT | development only |
| signal-exit | 3.0.7 | ISC | development only |
| simple-plist | 1.4.0 | MIT | development only |
| sisteransi | 1.0.5 | MIT | development only |
| slice-ansi | 4.0.0 | MIT | development only |
| split2 | 4.2.0 | ISC | development only |
| stream-buffers | 2.2.0 | Unlicense | development only |
| string_decoder | 1.3.0 | MIT | development only |
| string-width | 4.2.3 | MIT | development only |
| strip-ansi | 6.0.1 | MIT | development only |
| tar | 8.1.12 | BlueOak-1.0.0 | development only |
| through2 | 4.0.2 | MIT | development only |
| tree-kill | 1.2.2 | MIT | development only |
| tslib | 2.9.1 | 0BSD | shipped |
| undici-types | 8.9.0 | MIT | development only |
| universalify | 2.0.1 | MIT | development only |
| untildify | 4.0.0 | MIT | development only |
| util-deprecate | 1.0.2 | MIT | development only |
| which | 2.0.2 | ISC | development only |
| wrap-ansi | 7.0.0 | MIT | development only |
| xcode | 4.0.0 | Apache-2.0 | development only |
| xml2js | 0.6.2 | MIT | development only |
| xmlbuilder | 11.0.1 | MIT | development only |
| xmlbuilder | 15.1.1 | MIT | development only |
| yauzl | 2.10.0 | MIT | development only |
