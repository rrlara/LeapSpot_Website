// Exercise the trip gallery using a fresh browser profile.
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
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);
    const $ = (selector) => page.locator(selector);
    const album = $("#album");
    const open = async (group) => {
      await $('button[data-album="' + group + '"]:visible')
        .first()
        .click();
      await $("#album[open]").waitFor();
      assert.equal(
        await $('[data-collection="' + group + '"]').getAttribute(
          "aria-pressed",
        ),
        "true",
      );
    };
    const key = (k) => page.keyboard.press(k);
    const count = async (n) => assert.equal(await $(".album-item").count(), n);
    const id = () => new URL(page.url()).searchParams.get("m");
    const liked = async (selector) =>
      (await $(selector).first().getAttribute("aria-pressed")) === "true";
    await page.goto(base);
    await open("saved");
    await count(0);
    assert(await $(".album-empty").isVisible());
    await $(".album-browse").click();
    await count(169);
    await page.waitForFunction(
      () => document.querySelector(".album-image img")?.naturalWidth === 192,
    );
    assert(
      (await $(".album-image img[src]").count()) < 100,
      "only nearby images should load",
    );
    await key("End");
    assert.equal(
      await $(".album-open:focus").getAttribute("data-moment"),
      "sea-0",
    );
    await key("Home");
    await key("ArrowRight");
    assert.equal(
      await $(".album-open:focus").getAttribute("data-moment"),
      "sea-167",
    );
    await key("Tab");
    assert.equal(
      await $(".save-moment:focus").getAttribute("data-save"),
      "sea-167",
    );
    await key("Space");
    assert(await liked(".save-moment:focus"));
    await key("Escape");
    assert(await album.isHidden());
    assert.equal(
      await page.evaluate(() => document.activeElement.dataset.album),
      "saved",
    );
    await page.reload();
    await open("saved");
    await count(1);
    await $(".album-open").click();
    assert.equal(id(), "sea-167");
    assert(await $("#moment-card").isVisible());
    assert(await liked("#moment-card .save-moment"));
    await open("photos");
    assert.equal(
      await $(".album-open[aria-current]").getAttribute("data-moment"),
      "sea-167",
    );
    await $(".album-grid").evaluate((el) => (el.scrollTop = 1400));
    await $('[data-collection="saved"]').click();
    await $('[data-collection="photos"]').click();
    assert.equal(await $(".album-grid").evaluate((el) => el.scrollTop), 1400);
    await key("/");
    assert(await album.isVisible());
    await key("Escape");
    assert.equal(id(), "sea-167");
    assert(await $("#moment-card").isVisible());
    await $("#moment-card .save-moment").click();
    assert(!(await liked("#moment-card .save-moment")));
    await open("saved");
    await count(0);
    await page.mouse.click(1, 1);
    assert(await album.isHidden());

    await $("#moment-close").click();
    await open("photos");
    await $("#album .save-moment").first().click();
    await $("#album-close").click();
    await $('button[data-region="mexico"]').click();
    await page.waitForFunction(
      () => document.querySelectorAll(".timeline-item").length === 144,
    );
    await open("saved");
    await count(0);
    await $('[data-collection="photos"]').click();
    await count(143);
    assert.equal(await $(".album-open[data-moment='mexico-104']").count(), 0);
    await $("#album .save-moment").first().click();
    await $('[data-collection="saved"]').click();
    await count(1);
    await $("#album .save-moment").click();
    await count(0);
    assert(await $(".album-browse:focus").isVisible());
    await $("#album-close").click();

    await open("photos");
    await page.setViewportSize({ width: 390, height: 844 });
    await $("#album-close").click();
    assert.equal(
      await page.evaluate(() => document.activeElement.dataset.album),
      "photos",
    );

    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [568, 320],
    ]) {
      await page.setViewportSize({ width, height });
      await open("photos");
      await count(143);
      assert(await album.evaluate((el) => el.scrollWidth <= el.clientWidth));
      assert(
        await $(".album-grid").evaluate(
          (el) => el.clientHeight > 100 && el.scrollWidth <= el.clientWidth,
        ),
      );
      await $("#album-close").click();
      await open("saved");
      await count(0);
      await $(".album-browse").click();
      await $(".album-open").first().click();
      assert.equal(id(), "mexico-143");
      await $("#moment-close").click();
    }

    // Block storage, retaining favorites in this tab and reporting the limit.
    await page.addInitScript(() =>
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("blocked", "SecurityError");
        },
      }),
    );
    await page.goto(base);
    await open("photos");
    await $("#album .save-moment").first().click();
    await $('[data-collection="saved"]').click();
    await count(1);
    assert.match(await $(".album-note").textContent(), /this visit/);
    assert.deepEqual(errors, []);
    console.log(
      "PASS album navigation, photo grid, saved moments, reload, trip isolation, mobile and blocked storage (" +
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
