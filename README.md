# LeapSpot · Blue Hour

[Open the journal](https://rrlara.github.io/LeapSpot_Website/) to explore Rene & Rebecca’s trips to Southeast Asia and Mexico. This is a static site. There is no build step or API key.

## Using the journal

- Desktop starts in Split view. The left rail switches between Split, Map and Moments. On phones, use the bottom bar. The expand button gives the map the space normally used by the cover.
- Choose a trip from the tabs or the menu on the phone map. Full route includes all stops, even the Pacific crossing. Use the same control again to return to the destination. Arrows follow the timestamps along the dotted route.
- Select a row, map dot or cover photo to open its moment. Each trip has six covers that rotate every five seconds. Swipe, use the controls or focus the image and press Left or Right. Reduced motion turns off autoplay initially.
- Open Photos to browse all available images for the trip. Use the heart on a photo or moment to add it to Saved. Favorites stay in this browser, grouped by trip. If browser storage is blocked, they last only for this visit.
- Use the calendar to jump to the first moment of a day. Search by note, date, time or moment number. Try `Angkor`, `Jan 15`, `19:24` or `#85`. Previous and Next stay within the matches. Clearing the filter returns to the current moment.
- Press `/` to search, then Tab to the results. Up and Down move between rows. Home and End jump to the first and last result. Enter or Space opens a row or map dot. Escape dismisses the active layer.
- The share button copies a link to the trip, selected moment, map style, center and zoom. If the clipboard is unavailable, copy the link from the dialog. Search text stays in browser history on the current device. Back closes the photo viewer before leaving the moment or trip.

## Local preview and regression tests

Serve the repository root with Python 3.

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open http://127.0.0.1:8765/. For browser checks, use Node 22+ with Playwright and its Chromium browser installed. Set `NODE_PATH` if Playwright lives outside the project.

```sh
export TEST_URL=http://127.0.0.1:8765/
for suite in browser interactive journal moments layout map photos album blue-hour release
do
  node "tests/$suite.cjs" || exit 1
done
```

The journal, layout, map, album and blue-hour suites also support `BROWSER=firefox` and `BROWSER=webkit` with the corresponding Playwright browser installed. The map suite substitutes known tiles for deterministic outage and retry checks. The photos suite checks a real full-size image after a simulated failure. See the [audit checklist](tests/audit.md) for coverage.

## Data and media

- `data/sea.json` and `data/mexico.json` contain 169 and 144 moments respectively. IDs use the original GeoJSON feature indexes even though display order follows the recorded timestamps. Times retain the archive’s PST labels.
- The site serves 192-pixel square thumbnails and previews up to 720 pixels from `photos/`. The viewer requests originals from the travels2013 S3 archive. Mexico moment 40, El río del Carrizo, retains its caption and location. Its source image is empty.
- Run `node scripts/photos.cjs` with Sharp installed to generate missing image sizes, or add `--force` to regenerate them. Run `node scripts/covers.cjs` to rebuild the wide images in `assets/covers/` from the archive using the selections and focal points in `photos.js`. The page itself does not require Sharp.
- Leaflet 1.9.4 and Leaflet.markercluster 1.5.3 are bundled with their licenses under `vendor/`. DM Sans and the Lucide icons are served locally with licenses in `assets/`. OpenStreetMap, Esri and OpenTopoMap supply live tiles. The journal can still be used if the map fails.

## Publishing and verification

The redesign branch is `feature/blue-hour`, based on the published Astra audit fixes at `0fa913d`. GitHub Pages serves the root of `gh-pages`. Publish by fast-forwarding that branch. The empty `.nojekyll` file keeps static assets unchanged.

After the Pages run succeeds, check the normal public URL against the release checkout. The release check compares SHA-256 hashes of the HTML, referenced scripts and styles, font, artwork, icons and both trips. The optional photo check adds all thumbnails, previews and covers.

```sh
export TEST_URL=https://rrlara.github.io/LeapSpot_Website/
node tests/release.cjs --photos
```

Run the browser checks with the same public `TEST_URL` to exercise the deployed subpath.
