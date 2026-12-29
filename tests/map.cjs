const assert = require("node:assert/strict");
const engine = process.env.BROWSER || "chromium";
const base = process.env.TEST_URL || "http://localhost:8765/";
(async () => {
  const browser = await require("playwright")[engine].launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 900 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.setDefaultTimeout(10000);
    // Use a small, valid local tile for predictable network conditions.
    let failSatellite = false,
      satelliteRequests = 0;
    const tile = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    );
    await page.route(
      /tile\.openstreetmap\.org|tile\.opentopomap\.org|server\.arcgisonline\.com/,
      (route) => {
        if (route.request().url().includes("arcgisonline")) {
          satelliteRequests++;
          if (failSatellite) return route.abort();
        }
        return route.fulfill({ contentType: "image/png", body: tile });
      },
    );
    const $ = (selector) => page.locator(selector);
    const click = (selector) => $(selector).first().click();
    const param = (key) => new URL(page.url()).searchParams.get(key);
    const open = async (query = "") => {
      await page.goto(base + query);
      await $(".marker-cluster").first().waitFor();
    };
    const checkArrows = async (pairs) => {
      for (const [from, to] of pairs)
        assert(
          await $(
            '.route-direction span[data-from="sea-' +
              from +
              '"][data-to="sea-' +
              to +
              '"]',
          ).isVisible(),
          from + " → " + to,
        );
    };
    await open("?b=constructor");
    assert.equal(param("b"), "streets");
    assert.equal(
      await page.evaluate(() => TravelMap.changeBasemap("__proto__")),
      false,
    );
    await checkArrows([
      [164, 163],
      [9, 8],
    ]);
    await click("#zoom-in");
    assert(
      await page.evaluate(
        () =>
          document.querySelector("#map").getBoundingClientRect().bottom <=
          document.querySelector(".map-styles").getBoundingClientRect().top,
      ),
    );
    await click("#map-fit");
    await checkArrows([
      [165, 164],
      [1, 0],
    ]);
    const allVisible = () =>
      page.evaluate(() => {
        const map = TravelMap.map;
        let route;
        map.eachLayer((l) => {
          if (l instanceof L.Polyline && l.options.dashArray) route = l;
        });
        const points = route.getLatLngs();
        return (
          points.length === 169 &&
          points.every((p) => map.getBounds().contains(p))
        );
      });
    assert(await allVisible(), "Pacific crossing and all stops fit the map");
    // A world copy must fill the viewport even at the minimum zoom.
    for (let n = 0; n < 5 && (await $("#zoom-out").isEnabled()); n++)
      await click("#zoom-out");
    assert(await $("#zoom-out").isDisabled());
    const min = param("z");
    assert(Number(min) >= 1);
    await page.reload();
    // Loading also disables the button. Check its state after camera restoration.
    await $('.map-stage[data-trip-state="ready"]').waitFor();
    assert(await $("#zoom-out").isDisabled());
    assert.equal(param("z"), min);
    assert(
      await page.evaluate(() => {
        const map = TravelMap.map;
        const world = map.getPixelWorldBounds().getSize();
        const size = map.getSize();
        return world.x >= size.x && world.y >= size.y;
      }),
    );
    await click("#map-fit");
    const bounds = await $("#map").boundingBox();
    for (let i = 0; i < 5; i++) {
      const x = bounds.x + bounds.width / 2,
        y = bounds.y + bounds.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y - 240, { steps: 8 });
      await page.mouse.up();
    }
    assert(
      await page.evaluate(() => TravelMap.map.getBounds().getSouth() >= -85.06),
    );
    console.log(
      "PASS route bearings, Pacific crossing, zoom limits, bounded drag, styles and invalid links",
    );

    await open();
    const mokpo = '.moment-dot[aria-label*="Mokpo"]';
    const checkTip = async () => {
      await $(mokpo).hover();
      const tooltip = await $(".leaflet-tooltip").boundingBox();
      const box = await $("#map").boundingBox();
      assert(
        tooltip.width >= 150 &&
          tooltip.x >= box.x &&
          tooltip.x + tooltip.width <= box.x + box.width &&
          tooltip.y >= box.y &&
          tooltip.y + tooltip.height <= box.y + box.height,
      );
    };
    await checkTip();
    await page.mouse.move(100, 90);
    // Keep the pin just inside the top edge at any responsive overview zoom.
    await $(mokpo).evaluate((pin) => {
      const map = TravelMap.map;
      const top = map.getContainer().getBoundingClientRect().top;
      map.panBy([0, pin.getBoundingClientRect().top - top - 12], {
        animate: false,
      });
    });
    await checkTip();
    for (const key of ["Enter", "Space"]) {
      await open();
      await click('button[data-view="map"]');
      await $("#open-saved").focus();
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.id), "map");
      await page.keyboard.press("ArrowRight");
      assert(
        await $("#map").evaluate((el) =>
          getComputedStyle(el, "::after").boxShadow.includes("inset"),
        ),
      );
      await $(mokpo).press(key);
      await $("#moment-card").waitFor();
      assert.equal(param("m"), "sea-8");
      assert.equal(await $("body").getAttribute("data-view"), "map");
    }
    await click('button[data-view="journal"]');
    await click('button[data-region="mexico"]');
    await page.waitForFunction(
      () => document.querySelectorAll(".timeline-item").length === 144,
    );
    await click('button[data-view="split"]');
    const labels = await $(".marker-cluster").evaluateAll((nodes) =>
      nodes.map((el) => el.getAttribute("aria-label")),
    );
    assert(
      labels.length >= 2 &&
        labels.every((label) => /^Zoom to \d+ moments near/.test(label)),
    );
    assert.equal(new Set(labels).size, labels.length);
    console.log(
      "PASS keyboard selection, focus ring, tooltip bounds and cluster labels",
    );

    await open("?r=sea&b=streets&lat=47.60170&lng=-122.31167&z=17&m=sea-168");
    await $("#moment-card").waitFor();
    assert.deepEqual(["lat", "lng", "z", "m"].map(param), [
      "47.60170",
      "-122.31167",
      "17",
      "sea-168",
    ]);
    assert(await $(".marker-cluster.has-selection").isVisible());
    await open();
    await click(".timeline-item");
    const selected = ".moment-dot.is-selected";
    await $(selected).waitFor();
    assert(await $("#zoom-in").isDisabled());
    failSatellite = true;
    await click('button[data-basemap="aerial"]');
    await $(".tile-error").waitFor();
    assert.match(await $(".tile-error").textContent(), /Satellite/);
    failSatellite = false;
    const requests = satelliteRequests;
    await click(".tile-error button");
    await $("#map .leaflet-tile-loaded").first().waitFor();
    assert(satelliteRequests > requests && (await $(".tile-error").isHidden()));
    for (const key of ["aerial", "terrain", "darkCanvas", "streets"]) {
      await click('button[data-basemap="' + key + '"]');
      await click("#moment-next");
      assert.equal(await $(selected).getAttribute("data-moment"), param("m"));
    }
    await click("#moment-close");
    await click(".timeline-item");
    for (const [width, height] of [
      [390, 844],
      [667, 375],
      [320, 568],
      [568, 320],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction((selector) => {
        const dot = document.querySelector(selector);
        if (!dot) return false;
        const box = dot.getBoundingClientRect();
        return (
          document.elementFromPoint(
            box.x + box.width / 2,
            box.y + box.height / 2,
          ) === dot
        );
      }, selected);
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS shared selection, imagery outage and retry, pin visibility after style changes and rotation",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
