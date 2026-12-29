const assert = require("node:assert/strict");
const { chromium, firefox, webkit } = require("playwright");

(async () => {
  const engine = { chromium, firefox, webkit }[
    process.env.BROWSER || "chromium"
  ];
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(10000);
    // Layout checks are independent of map tile and full-resolution image hosts.
    await page.route(/tile\.openstreetmap\.org|amazonaws\.com/, (r) =>
      r.abort(),
    );
    await page.goto(process.env.TEST_URL || "http://127.0.0.1:8765/");
    await page.waitForSelector(".timeline-item");
    await page.evaluate(() => document.fonts.ready);
    const resize = (width, height) => page.setViewportSize({ width, height });
    const box = async (selector) => {
      const rect = await page.locator(selector).first().boundingBox();
      assert(rect && rect.width && rect.height, selector + " must be visible");
      return { ...rect, end: rect.y + rect.height, right: rect.x + rect.width };
    };
    const within = async (selector, container) => {
      const outer = await box(container);
      const inner = await box(selector);
      assert(
        inner.y >= outer.y - 1 &&
          inner.end <= outer.end + 1 &&
          inner.x >= outer.x - 1 &&
          inner.right <= outer.right + 1,
        JSON.stringify({
          viewport: page.viewportSize(),
          selector,
          inner,
          container,
          outer,
        }),
      );
    };
    const separate = async (first, second) => {
      const a = await box(first);
      const b = await box(second);
      assert(
        a.end <= b.y || b.end <= a.y || a.right <= b.x || b.right <= a.x,
        JSON.stringify({ viewport: page.viewportSize(), first, a, second, b }),
      );
    };
    const cover = async () => {
      await separate(".cover-controls", "#trip-dates");
      if (await page.isVisible(".cover-label"))
        await separate(".cover-label", "#trip-dates");
    };
    const result = async (query) => {
      await page.fill("#search", query);
      await within(".timeline-item", "#timeline-list");
      await within(".timeline-item", ".journal");
      await separate(".day-heading", ".timeline-item");
      if (await page.isVisible(".trip-cover")) await cover();
    };
    const story = async (container) => {
      await within("#moment-card", container);
      for (const selector of [
        "#moment-photo",
        "#moment-date",
        "#moment-close",
        "#moment-comment",
        "#moment-next",
      ])
        await within(selector, "#moment-card");
      assert(
        await page
          .locator("#moment-comment")
          .evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
      );
      if (container === ".map-stage") {
        await separate("#moment-card", ".map-tools");
        await separate("#moment-card", ".map-heading");
        await separate("#moment-card", ".map-styles");
        await separate("#moment-card", ".leaflet-control-attribution");
      }
    };
    for (const [w, h] of [
      [320, 568],
      [375, 667],
      [375, 750],
      [390, 844],
      [667, 375],
      [568, 320],
    ]) {
      await resize(w, h);
      await separate(".avatar span", ".travelers > span:last-child");
      await page.click("#view-journal");
      await result("camelbak");
      await result("Sad faces");
      await page.click(".timeline-item");
      await story(".map-stage");
      if (w === 390) {
        await resize(667, 375);
        await story(".map-stage");
        await resize(w, h);
        await page.click("#moment-photo");
        await resize(667, 375);
        await within("#photo-close", "#photo-viewer");
        await within("#photo-caption", "#photo-viewer");
        await page.click("#photo-close");
      }
      await page.click("#moment-close");
    }
    for (const [w, h] of [
      [844, 390],
      [1024, 600],
      [1320, 920],
    ]) {
      await resize(w, h);
      await page.click('button[data-view="split"]');
      await result("angkor");
      await page.fill("#search", "");
      await page.click('button[data-view="journal"]');
      await cover();
      await page.locator(".timeline-item").first().click();
      await story("#journal-detail");
      await page.click("#moment-close");
      await page.locator("#timeline-list").evaluate((el) => {
        el.scrollTop = 82;
      });
      const date = await box(".day-heading");
      await page.mouse.click(date.x + 24, date.y + date.height / 2);
      assert(
        await page.isHidden("#moment-card"),
        "Date activated a row beneath it",
      );
      await page.fill("#search", "Sad faces");
      await page.click(".timeline-item");
      await story("#journal-detail");
      await page.click("#moment-close");
    }
    for (const selector of [
      ".timeline-time",
      ".day-heading",
      "#timeline-count",
      ".timeline-comment",
    ]) {
      const size = await page
        .locator(selector)
        .first()
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      assert(size >= 11, selector + " too small");
    }
    console.log("Responsive timeline, story, rotation and photo checks passed");
  } finally {
    await browser.close();
  }
})();
