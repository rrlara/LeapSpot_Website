# First-visit regression checklist

The IDs refer to the December 2026 audit of `astra-ui` at `690b37a`. Run the scripts from the [repository root](../README.md#local-preview-and-regression-tests). The browser and interactive suites also exercise both trips, the slideshow, focus views, reduced motion and shared links. The moments suite traverses every entry and verifies its caption and navigation boundaries.

For Blue Hour, `tests/album.cjs` checks photo browsing, keyboard navigation, favorites, storage failures and trip isolation. `tests/blue-hour.cjs` covers the day picker, clipboard fallback, switching destinations, returning from the full route, expanding the map and interacting with cover photos. Chromium also runs a touch swipe.

| Finding | Expected behavior | Check |
| --- | --- | --- |
| LS-01 | Public HTML, loaded scripts, styles, data and optional photos match the release checkout byte for byte | release |
| LS-02 | Short windows and phone landscape retain a scrollable timeline | layout |
| LS-03 | Moments focus shows the selection and controls at 844×390 and 1024×600 | layout |
| LS-04 | Long stories retain a reachable Close button | layout |
| LS-05 | Slow or superseded previews cannot open an empty or stale viewer | photos |
| LS-06 | Enter and Space open map dots directly | map |
| LS-07 | Tab enters one timeline row, arrow keys browse and Enter moves to the story | journal |
| LS-08 | Blocking Leaflet, clustering or map code leaves the journal usable with a map retry | journal |
| LS-09 | First paint loads a cover and nearby small thumbnails, with no S3 originals | photos |
| LS-10 | Secondary labels use darker, larger type | layout and visual review |
| LS-11 | A complete result with its date fits at 320×568 | layout |
| LS-12 | Cards, controls and the selected location remain accessible across rotations | layout, map |
| LS-13 | Dates, cover labels and slideshow controls have separate space | layout |
| LS-14 | Clicking a sticky date never selects a row underneath | layout |
| LS-15 | Switching from Moments focus to Split view reveals the selected row | journal |
| LS-16 | Returning to the phone journal reveals the moment reached with Next | journal |
| LS-17 | Filtered Next skips from Angkor 86 to 94 and stops at the last result | journal |
| LS-18 | A new search starts at its first result | journal |
| LS-19 | Clearing search restores the current row in chronological context | journal |
| LS-20 | Choosing the active trip preserves the filter and selection | journal |
| LS-21 | Play resumes the cover while the control retains focus | photos |
| LS-22 | Browser Back dismisses the photo first. Forward reopens it | journal |
| LS-23 | Shared links retain their saved center, zoom and selection | map |
| LS-24 | An unsupported style falls back to Light | map |
| LS-25 | The full route connects Seattle across the Pacific and fits all stops | map |
| LS-26 | Hover captions fit near the map edges | map |
| LS-27 | Dragging cannot leave the map blank beyond the poles | map |
| LS-28 | Style changes preserve the selected location | map |
| LS-29 | Closing a moment returns keyboard focus to its source | journal |
| LS-30 | Escape clears a populated search without dismissing another layer | journal |
| LS-31 | Map keyboard focus has a visible ring | map |
| LS-32 | Clusters announce a distinct location, count and zoom action | map |
| LS-33 | Unavailable photos have explicit fallback or retry states | photos |
| LS-34 | Failed trips offer retry inside the mobile journal and on the map | journal, browser |
| LS-35 | Search stays disabled until usable data arrives | journal |
| LS-36 | Empty trip data is retried over the network | journal |
| LS-37 | Failed switches retain the intended trip and clear the old location and selection | journal |
| LS-38 | Missing tiles offer recovery and style switching | map |
| LS-39 | Trips can be changed with the header tabs in Map focus and the menu on phone maps | journal |
| LS-40 | Controls and counts consistently refer to moments | journal and visual review |
| LS-41 | The selected reading mode survives the tablet breakpoint | journal |
| LS-42 | Avatar badges clear the traveler label | layout |
| LS-43 | Jan 1 excludes Jan 10 through Jan 19 | journal |
| LS-44 | Search accepts visible times, moment labels and numbers prefixed with # | journal |
| LS-45 | One result reads “1 match” | journal |
| LS-46 | Rows and stories identify the recorded time as PST | journal |
| LS-47 | Long captions fit without a hidden internal scroll area | layout |
| LS-48 | The full-screen caption and Close button stay within the viewer | layout |
| LS-49 | Minimum zoom fills the map, disables further zooming out and survives reload | map |
| LS-50 | Opposite directions on the Korea and Thailand legs both have arrows | map, interactive |
| LS-51 | The map style strip sits outside the area occupied by clusters | map |
