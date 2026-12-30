# Off-plan launch pages

Builds one page, film, reel, brochure, PowerPoint and payment-plan PDF for each project, and publishes them to
https://projects.swk.properties (Cloudflare Pages project `swk-offplan`, also at swk-offplan.pages.dev, separate from swkpropertiesuae.com).

## Change a price, a plan or a date

1. Make a work folder and set `LAUNCH_DIR` to it. Put this folder's files in `$LAUNCH_DIR/gen`, and `page.css`, `page.js`,
   `public/fonts/*.woff2`, `public/brand/site/swk-logo-horizontal-charcoal.svg` (as `logo.svg`) in `$LAUNCH_DIR/out/_a`.
2. Get the project's pictures from the live page: `out/<slug>/p01.jpg`, `p01s.webp`, `plan1.jpg` and so on.
   They are the developers' images and are not kept in git.
3. Edit `gen/data.json`. Every record says where its plan came from (`planSrc`) and which other plans were seen (`planAlt`).
4. Run from `$LAUNCH_DIR`, with the slugs you changed (no slug means all):
   `gen/film.py`, `gen/brochure.py`, then `gen/pdf.cjs` while `out` is served on port 8099, `gen/deck.py`, `gen/thumbs.sh`, `gen/page.py`, `gen/index.py`.
   Set `VER` to a new number when `page.css` or `page.js` changes.
5. `gen/check.cjs` must print `bad 0`: it opens every page on a phone and a desktop size and fails on a wrong phone number.
6. `gen/upload.py` sends the files. It needs a Pages upload token in `$LAUNCH_DIR/gen/jwt`; never commit that file.

`words.py` holds every shared sentence, the check dates and the one client contact.

Needs: python3 with pillow, numpy, opencv, python-pptx, segno, blake3, openpyxl; ffmpeg; poppler; Playwright.
`film.py` and `deck.py` also need Marcellus and Manrope as `.ttf` in `gen/fonts`, and `gen/swk-*.png` logos.
