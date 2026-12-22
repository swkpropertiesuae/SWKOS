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
