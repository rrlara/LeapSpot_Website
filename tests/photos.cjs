// Run against a static server with Playwright. TEST_URL may include a Pages subpath.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const base = process.env.TEST_URL || "http://localhost:8765/";

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const errors = [],
      originals = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (req) => {
      if (req.url().includes("/travels2013/")) originals.push(req.url());
    });
    page.setDefaultTimeout(12000);
    await page.goto(base, { waitUntil: "domcontentloaded" });

    // LS-09. First paint should only need the cover and nearby thumbnails.
    await page.waitForSelector(".trip-cover[data-moment]");
    await page.waitForFunction(
      () => document.querySelector(".timeline-thumb")?.naturalWidth,
    );
    const resources = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .filter(
          (r) =>
            r.name.includes("/photos/") || r.name.includes("/assets/covers/"),
        )
        .map((r) => ({ url: r.name, bytes: r.encodedBodySize })),
    );
    const bytes = resources.reduce((sum, r) => sum + r.bytes, 0);
    assert(resources.length >= 2 && resources.length < 12);
    assert(bytes > 0 && bytes < 500000);
    assert.equal(
      await page
        .locator(".timeline-thumb")
        .first()
        .evaluate((img) => img.naturalWidth),
      192,
    );
    assert.equal(originals.length, 0);
    console.log(
      "First paint",
      resources.length,
      "local images,",
      bytes,
      "bytes.",
    );

    // LS-21. No blur() or click elsewhere to restart rotation.
    const first = await page.locator(".trip-cover").getAttribute("data-moment");
    await page.locator("#cover-pause").click();
    await page.locator("#cover-pause").click();
    await page.mouse.move(1, 1);
    await page.waitForFunction(
      (id) => document.querySelector(".trip-cover").dataset.moment !== id,
      first,
    );
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "cover-pause",
    );
    await page.locator("#cover-pause").click();

    // LS-05. Hold back a preview and change selection before it resolves.
    let release;
    const delayed = new Promise((resolve) => {
      release = resolve;
    });
    await page.route(
      "**/photos/preview/sea-168.webp",
      async (route) => {
        await delayed;
        await route.continue();
      },
      { times: 1 },
    );
    const pending = page.waitForRequest("**/photos/preview/sea-168.webp");
    await page.locator('[data-id="sea-168"].timeline-item').click();
    await pending;
    assert(await page.locator("#moment-photo").isDisabled());
    await page.locator("#moment-photo").evaluate((b) => b.click());
    assert(!(await page.locator("#photo-viewer").isVisible()));
    await page.locator("#moment-next").click();
    await page.waitForSelector("#moment-photo:enabled");
    release();
    assert.equal(originals.length, 0);

    // LS-33. A failed original leaves a valid preview and working recovery.
    const s3 = "**/travels2013/**";
    await page.route(s3, (route) => route.abort());
    await page.locator("#moment-photo").click();
    await page.waitForSelector("#photo-status button");
    assert(
      await page
        .locator("#full-photo")
        .evaluate(
          (img) =>
            img.naturalWidth > 0 &&
            img.src.endsWith("sea-167.webp") &&
            img.alt === document.querySelector("#moment-comment").textContent,
        ),
    );
    await page.unroute(s3);
    await page.locator("#photo-status button").click();
    await page.waitForFunction(() => {
      const img = document.querySelector("#full-photo");
      return img.src.includes("/travels2013/") && img.naturalWidth > 720;
    });
    await page.keyboard.press("Escape");
    await page.waitForFunction(
      () =>
        !document.querySelector("#photo-viewer").open && !history.state.photo,
    );

    // If both local sources fail, replace the action with an explicit retry.
    const fail = "**/photos/*/sea-166.webp";
    await page.route(fail, (route) => route.abort());
    await page.locator("#moment-next").click();
    await page.waitForSelector("#photo-retry");
    assert(await page.locator("#moment-photo").isHidden());
    await page.unroute(fail);
    await page.locator("#photo-retry").click();
    await page.waitForSelector("#moment-photo:enabled");
    assert.match(
      await page.locator("#moment-image").getAttribute("src"),
      /sea-166\.webp$/,
    );

    // An archived zero-byte file has no usable photo to offer.
    await page.goto(new URL("?r=mexico&m=mexico-104", base).href, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#moment-card");
    assert(await page.locator("#moment-photo").isDisabled());
    assert.match(
      await page.locator("#moment-photo").textContent(),
      /unavailable/i,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS: photo weight, slideshow focus, selection race, original fallback, retry and missing archive image.",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
