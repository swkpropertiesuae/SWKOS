# Off-plan launch pages

Builds one page, film, reel, brochure, PowerPoint and payment-plan PDF for each project, and publishes them to
https://projects.swk.properties (Cloudflare Pages project `swk-offplan`, separate from swkpropertiesuae.com).

## How the three places work together

1. **SWK OS** holds every off-plan project. The 244 projects with a page of their own get their pictures, film, papers, plan and
   link from `src/shared/uae-catalog/launch-pages.json` at start-up, and again when a page got other pictures or papers. What staff typed or uploaded is kept.
2. **projects.swk.properties** shows those 244 pages, and asks SWK OS (`/api/public/offplan`) for every other open off-plan project.
   A project that staff add shows up by itself within two minutes, at `/new/?p=os-<id>`. One that staff close or delete goes away.
   When such a project gets a page of its own, add its number to `OWN` in `site/_worker.js`: old links then lead to the new page and it is not listed twice.
   **Secondary homes** have their own part, `/secondary/`, and no pages made here: all of them come from SWK OS (`/api/public/secondary`, menu Listings, Secondary).
   A home is there when its status is Available or Under offer, Form A is signed and "Show on projects.swk.properties" is Yes.
   `src/server/domain/secondary.ts` decides what a client may see: never the owner, the third party, the unit number, the papers or any price but the asking price.
3. **swkpropertiesuae.com** shows a project only after somebody presses the publish button in SWK OS.

Every share button (SWK OS, the phone app and this site) sends the same full message with the link of the project page, written by
`src/shared/offplan-message.ts`. Its facts come from `data.json`; a project with its own words has them in `site/extra.json` under `messages`.

A change in SWK OS to one of the 244 (a price, a plan) does not change its page here. Change `data.json` and publish again.

## The site

`site/` turns a copy of the main website into this site, so the header, buttons, cards, carousels and movement are the main website's own code.

- `site/build.sh` builds it (needs `LAUNCH_DIR` and `WEBSITE`, the folder with the main website) and puts the result, over the
  media in `$LAUNCH_DIR/out`, in `$LAUNCH_DIR/pub`.
- `site/data.py` makes the pages' data from `data.json`; `site/os.py` writes the list that SWK OS uses. Run it when projects change.
- `site/media.py` makes the web pictures of the homes, maps, sheets and thumbnails.
- `site/_worker.js` answers `/secondary.json` and `/live/sec/<id>/...` (photos, floor plans, film and share picture of a secondary home), `/live.json`, `/live/<id>/<n>`, `/live/<id>/share.jpg` (the picture WhatsApp shows with a link, always a JPEG), the enquiry form, the chat and films in parts for iPhones.
- `check.py` and `check.cjs <width> <part> <parts>` look at every page: missing files, phone numbers, sideways scroll, script errors.

## The pictures

- `home3d/`: typical homes as a plan and in 3D, drawn by us at the sizes that are sold (`jobs.py`, `plan.py`, then `run.sh`; needs `bpy`, about a minute each).
- `plate/base.py` and `map.cjs`: the night maps with drive times. `plate/homes.py`, `sheet.py`, `sheet.cjs`: the plan-to-3D sheets.

They are our own drawings, not the developer's plans, and every one says so. Keep that line. 140 projects also have the developer's own floor plans
(`plans` in `data.json`); for the others no public ones were found.

Every project shows the developer's own pictures. The Pulse C shows the Arts District it belongs to, and the rooms of Miorah Maison are
those of a sister building. Both say so (`family` in `data.json`).
Use a picture only when its source names the project, and compare it with the developer's other buildings: agencies mix them up.
Where to look, in this order: the developer's fact sheet or brochure (agencies attach the PDFs), then dxboffplan.com, opr.ae (named floor plans)
and topluxuryproperty.com. Two that were hard to find:

- DAMAC City 2 is sold as Safa Gate (Land Department project 3001). Pictures: mayfairproperties.ae, dubai-immo.com, eastproperty.com. Plan and date: damacproperties.com.
- Miorah Maison: the fact sheet and the unit plans are attached at sansavproperties.com and ninetyone-properties.com (`/projects/miora-maison-by-zoya`).

- Garden Living: the developer's brochure, dugasta.com/wp-content/uploads/Garden-living-Digital.pdf. The building is finished, but no source gives the year, so `hand.text` is empty.
  Its 160 registered sales are one block at half the list price; do not show them as prices.

`map-north.json` is the second map, for Sharjah and Ajman (`north` in `data.json`).

## The one-minute films and the posters

`trailer/` makes, for each project, a wide film (`film.mp4`), a tall one for Reels and Status (`reel.mp4`) and a poster (`poster.jpg`).
The method (hook, build-up, reveal, landing, short title cards, sample before batch) follows the cinematic pipeline of OpenMontage; the shots,
the music and the posters are drawn by the files here, from the developer's own pictures.

- `copy/1.txt` to `copy/5.txt`: the words of every project, written by hand: number, hook, four narrator lines, four big words, line on the poster.
  No two projects share a line. Say only what `data.json` can prove, and never mention alcohol. `prep.py` checks them and writes `copy.json` and `looks.json`.
- `build.py <film|reel|poster|all> <slug>`: one project. `run.sh` does everything in `queue.txt` and can be stopped and started again. `AGAIN=1` draws again.
- `score.py` writes the music, `voice.py` records the narrator (Kokoro, free, runs here), `sheet.py` puts posters on one sheet to look at.
- `check.py <OpenMontage folder>` tests every finished film with OpenMontage's `visual_qa` (size, length, sound, loudness, no empty title).
- They run from `$LAUNCH_DIR/hw`, with Kokoro's model files in `hw/models`. A film and its tall version take about five minutes of one processor core.

### Advertising permits

Dubai asks for a permit for every advert, and it must be SWK's own for that project: a developer's or another agency's number may not be used.
`permits.py list` writes `SWK-permits.xlsx` with one line for each project. Fill in the number, the QR link, the end date and the escrow account,
then `permits.py read` checks them and removes the films and posters that need the new number, and `run.sh` draws those again with it.
`permits.py test` checks the rules. A film or poster without a permit number is not ready to be used as an advert.

On 01/01/2027 the user chose to publish the films and posters on projects.swk.properties without permit numbers. SWK's own numbers still have to be added with `permits.py read`; the films and posters then have to be published again.

## Change a price, a plan or a date

1. Make a work folder and set `LAUNCH_DIR` to it. Put this folder's files in `$LAUNCH_DIR/gen`, and `page.css`, `page.js`,
   `public/fonts/*.woff2`, `public/brand/site/swk-logo-horizontal-charcoal.svg` (as `logo.svg`) in `$LAUNCH_DIR/out/_a`.
2. Get the project's pictures from the live page: `out/<slug>/p01.jpg`, `p01s.webp`, `plan1.jpg` and so on.
   They are the developers' images and are not kept in git.
3. Edit `gen/data.json`. Every record says where its plan came from (`planSrc`) and which other plans were seen (`planAlt`).
4. Run from `$LAUNCH_DIR`, with the slugs you changed (no slug means all):
   `gen/film.py`, `gen/brochure.py`, then `gen/pdf.cjs` while `out` is served on port 8099, `gen/deck.py`, `site/media.py thumbs`, `site/build.sh`.
5. Run `check.py` and `check.cjs` (serve `pub` on port 8099). Both must end without a problem.
6. `gen/upload.py` sends the files, `gen/bundle.py` the file list and the rule files. They need a Pages upload token in `$LAUNCH_DIR/gen/jwt`;
   never commit that file. Then make a deployment with that list, first on a preview branch, then on `main`.

`page.py` now only holds shared helpers for the brochure, the PowerPoint and the price list.
`words.py` holds every shared sentence, the check dates and the one client contact.

Needs: python3 with pillow, numpy, opencv, python-pptx, segno, blake3, openpyxl; ffmpeg; poppler; Playwright.
`film.py` and `deck.py` also need Marcellus and Manrope as `.ttf` in `gen/fonts`, and `gen/swk-*.png` logos.
