# LeapSpot · Astra UI

[Open the journal](https://rrlara.github.io/LeapSpot_Website/) to explore Rene & Rebecca’s trips to Southeast Asia and Mexico. This is a static site. There is no build step or API key.

## Using the journal

- Desktop starts in Split view. Choose Map focus or Moments focus to expand either side. Phones use Explore map and Trip journal. Narrowing the window preserves the desktop view for when you return.
- Choose a trip from the journal tabs or the menu on the map. The first view frames the destination. Explore route shows the whole trip, including the Pacific crossing. Dotted lines connect recorded points in chronological order. Arrows show the direction of travel.
- Select a row, map dot or cover photo to open its moment. The cover changes every five seconds and has previous, next and pause controls. Reduced motion turns off autoplay initially.
- Search by note, date, time or moment number. Try `Angkor`, `Jan 15`, `19:24` or `#85`. Previous and Next stay within the matches. Clearing the filter returns to the current moment.
- Press `/` to search, then Tab to the results. Up and Down move between rows. Home and End jump to the first and last result. Enter or Space opens a row or map dot. Escape dismisses the active layer.
- Copy the address to share the trip, selected moment, map style, center and zoom. Search text stays in browser history on the current device. Back closes the photo viewer before leaving the moment or trip.

## Local preview and regression tests

Serve the repository root with Python 3.

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open http://127.0.0.1:8765/. For browser checks, use Node 22+ with Playwright and its Chromium browser installed. Set `NODE_PATH` if Playwright lives outside the project.

```sh
export TEST_URL=http://127.0.0.1:8765/
for suite in browser interactive journal moments layout map photos release
do
  node "tests/$suite.cjs" || exit 1
done
```

The journal, layout and map suites also support `BROWSER=firefox` and `BROWSER=webkit` with the corresponding Playwright browser installed. The map suite substitutes known tiles for deterministic outage and retry checks. The photos suite checks a real full-size image after a simulated failure. See the [audit checklist](tests/audit.md) for coverage.

## Data and media

- `data/sea.json` and `data/mexico.json` contain 169 and 144 moments respectively. IDs use the original GeoJSON feature indexes even though display order follows the recorded timestamps. Times retain the archive’s PST labels.
- The site serves 192-pixel square thumbnails and previews up to 720 pixels from `photos/`. The viewer requests originals from the travels2013 S3 archive. Mexico moment 40, El río del Carrizo, retains its caption and location. Its source image is empty.
- Run `node scripts/photos.cjs` with Sharp installed to generate missing image sizes, or add `--force` to regenerate them. The page itself does not require Sharp.
- Leaflet 1.9.4 and Leaflet.markercluster 1.5.3 are bundled with their licenses under `vendor/`. OpenStreetMap, Esri and OpenTopoMap supply live tiles. Google Fonts have local fallbacks. The journal can still be used if the map fails.

## Publishing and verification

The audit fixes branch is `fix/astra-audit`, based on `astra-ui`. GitHub Pages serves the root of `gh-pages`. Publish by fast-forwarding that branch. The empty `.nojekyll` file keeps static assets unchanged.

After the Pages run succeeds, check the normal public URL against the release checkout. The release check compares SHA-256 hashes of the HTML, referenced scripts and styles, and both trips. The optional photo check adds all thumbnails and previews.

```sh
export TEST_URL=https://rrlara.github.io/LeapSpot_Website/
node tests/release.cjs --photos
```

Run the browser checks with the same public `TEST_URL` to exercise the deployed subpath.
