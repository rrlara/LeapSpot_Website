// Check interactions introduced by the mountain layout on both trips.
const assert = require("node:assert/strict");
const engine = process.env.BROWSER || "chromium";
const base = process.env.TEST_URL || "http://127.0.0.1:8765/";

(async () => {
  const browser = await require("playwright")[engine].launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
      hasTouch: true,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: {
          async writeText(text) {
            if (window.blockCopy) throw new Error("blocked");
            window.copied = text;
          },
        },
      });
    });
    const $ = (s) => page.locator(s);
    const press = (key) => page.keyboard.press(key);
    const cover = (id) => $('.trip-cover[data-moment="' + id + '"]').waitFor();
    const zoom = () => Number(new URL(page.url()).searchParams.get("z"));
    await page.goto(base);
    await cover("sea-75");
    await $("#search").fill("Angkor");
    await $("#date-jump").click();
    await press("End");
    assert(await $("#day-menu button:last-child:focus").isVisible());
    await press("Home");
    await press("ArrowDown");
    await press("Enter");
    assert.equal(await $("#search").inputValue(), "");
    assert.equal(
      await $(".timeline-item:focus .timeline-dot").textContent(),
      "5",
    );
    assert(
      await $(".timeline-item:focus").evaluate((row) => {
        const list = row.parentElement.getBoundingClientRect();
        const item = row.getBoundingClientRect();
        return (
          item.y >= list.y + row.previousElementSibling.offsetHeight - 1 &&
          item.bottom <= list.bottom
        );
      }),
    );
    await $("#date-jump").click();
    await press("Escape");
    assert(await $("#date-jump:focus").isVisible());
    await $("button[data-region=mexico]").click();
    await cover("mexico-112");
    // Let any stale Leaflet max-bounds pan finish after crossing the date line.
    await page.waitForTimeout(400);
    const destination = await page.evaluate(() => TravelMap.map.getCenter());
    assert(
      Math.abs(destination.lng + 103.33) < 0.1,
      JSON.stringify(destination),
    );
    const regionZoom = zoom();
    await $("#map-fit").click();
    assert(zoom() < regionZoom);
    assert.equal(
      await $("#map-fit").getAttribute("aria-label"),
      "Return to destination",
    );
    await $("#map-fit").click();
    assert.equal(zoom(), regionZoom);
    await $("#map-expand").click();
    assert(await $(".journal").isHidden());
    await $("#map-expand").click();
    assert(await $(".journal").isVisible());
    await $("#cover-dots button").nth(2).click();
    await cover("mexico-40");
    await $("#cover-open").press("ArrowLeft");
    await cover("mexico-4");
    await $("#cover-open").click();
    assert.equal(new URL(page.url()).searchParams.get("m"), "mexico-4");
    await $("#share").click();
    await $("#toast").waitFor();
    const link = await page.evaluate(() => window.copied);
    assert.equal(link, page.url());
    await page.evaluate(() => {
      window.blockCopy = true;
    });
    await $("#share").click();
    await $("#share-fallback[open]").waitFor();
    assert.equal(await $("#share-link").inputValue(), link);
    await $("#share-fallback button").click();
    await $("#moment-close").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await $("#map-expand").tap();
    assert(await $(".trip-cover").isHidden());
    await press("Escape");
    assert(await $(".trip-cover").isVisible());
    await $("#map-region").selectOption("sea");
    await cover("sea-75");
    if (engine === "chromium") {
      const client = await page.context().newCDPSession(page);
      const swipe = (type, x) =>
        client.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: x ? [{ x, y: 165 }] : [],
        });
      await swipe("touchStart", 285);
      await swipe("touchMove", 175);
      await swipe("touchMove", 105);
      await swipe("touchEnd");
      await cover("sea-83");
      assert(await $("#moment-card").isHidden());
    }
    await $("#cover-open").tap();
    assert(await $("#moment-card").isVisible());
    assert(await $("#map-expand").isHidden());
    await $("#moment-close").tap();
    await $("#view-journal").tap();
    await $("#date-jump").tap();
    await $("#day-menu button").nth(3).tap();
    assert(await $("#day-menu").isHidden());
    // Simulate a cold load where the UI paints before the module is available.
    await page.setViewportSize({ width: 1280, height: 800 });
    let resume;
    const pending = new Promise((resolve) => {
      resume = resolve;
    });
    await page.route("**/app.js*", async (route) => {
      await pending;
      await route.continue();
    });
    await page.goto(base, { waitUntil: "commit" });
    try {
      await $("button[data-region=mexico]").click();
      assert.equal(await $("#trip-title").textContent(), "Mexico");
      assert(await $("#search").isDisabled());
      for (const control of [
        "#open-album",
        "#open-saved",
        "#share",
        "#date-jump",
        "#map-expand",
      ]) {
        assert(await $(control).isDisabled(), control);
      }
    } finally {
      resume();
    }
    await cover("mexico-112");
    assert.equal(await $(".timeline-item").count(), 144);
    await $("#open-saved").click();
    assert(await $("#album[open]").isVisible());
    assert.deepEqual(errors, []);
    console.log(
      "PASS day picker, destination framing, route toggle, sharing, covers and phone navigation (" +
        engine +
        ")",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
