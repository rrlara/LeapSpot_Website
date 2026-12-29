const assert = require("node:assert/strict");
const engine = process.env.BROWSER || "chromium";
const base = process.env.TEST_URL || "http://localhost:8765/";

(async () => {
  const browser = await require("playwright")[engine].launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1320, height: 920 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);
    const $ = (selector) => page.locator(selector);
    const count = (n) =>
      page.waitForFunction(
        (n) => document.querySelectorAll(".timeline-item").length === n,
        n,
      );
    const view = (name) => $('button[data-view="' + name + '"]').click();
    const trip = (name) => $('button[data-region="' + name + '"]').click();
    const fill = (query) => $("#search").fill(query);
    const focused = () => page.evaluate(() => document.activeElement.id);
    const param = (name) => new URL(page.url()).searchParams.get(name);
    const key = (k) => page.keyboard.press(k);
    const size = (width, height) => page.setViewportSize({ width, height });
    async function visibleRow(number) {
      await page.waitForFunction((number) => {
        const active = document.querySelector(".timeline-item.active");
        const list = document
          .getElementById("timeline-list")
          .getBoundingClientRect();
        if (
          !active ||
          Number(active.querySelector(".timeline-dot").textContent) !== number
        )
          return false;
        const box = active.getBoundingClientRect();
        const header = document.querySelector(".day-heading").offsetHeight;
        return (
          box.top >= list.top + header - 1 && box.bottom <= list.bottom + 1
        );
      }, number);
    }
    await page.goto(base);
    await count(169);
    // LS-07, 29, 30. A single tab stop, then direct keyboard access to the story.
    await key("/");
    await key("Tab");
    assert.equal(
      await $(".timeline-item:focus .timeline-dot").textContent(),
      "1",
    );
    await key("ArrowDown");
    assert.equal(
      await $(".timeline-item:focus .timeline-dot").textContent(),
      "2",
    );
    await key("End");
    assert.equal(
      await $(".timeline-item:focus .timeline-dot").textContent(),
      "169",
    );
    await key("Home");
    await key("Enter");
    assert.equal(await focused(), "moment-card");
    await $("#moment-photo:enabled").waitFor();
    await key("Tab");
    assert.equal(await focused(), "moment-photo");
    await key("Tab");
    assert.equal(await focused(), "moment-close");
    await key("Enter");
    assert.equal(
      await $(".timeline-item:focus .timeline-dot").textContent(),
      "1",
    );
    assert.equal(await $('.timeline-item[tabindex="0"]').count(), 1);
    await view("journal");
    await fill("Angkor Wat center");
    await key("Tab");
    await key("Enter");
    await key("/");
    await key("Escape");
    assert.equal(await $("#search").inputValue(), "");
    assert(await $("#moment-card").isVisible());
    await visibleRow(85);
    await key("Escape");
    assert(await $("#moment-card").isHidden());
    assert.equal(await $("body").getAttribute("data-view"), "journal");
    await fill("CamelBak");
    await key("Escape");
    assert.equal(await $("body").getAttribute("data-view"), "journal");
    await key("Escape");
    assert.equal(await $("body").getAttribute("data-view"), "split");
    console.log("PASS keyboard navigation, focus return and Escape");

    // LS-15, 17–20, 40, 43–46. Match the journal's visible labels.
    await view("journal");
    await $("#cover-open:enabled").click();
    await visibleRow(94);
    await view("split");
    await visibleRow(94);
    await view("journal");
    await $("#moment-close").click();
    await $("#timeline-list").evaluate(
      (el) => (el.scrollTop = el.scrollHeight),
    );
    await fill("Angkor");
    await count(7);
    assert.equal(await $("#timeline-list").evaluate((el) => el.scrollTop), 0);
    await $(".timeline-item").filter({ hasText: "Angkor Thom" }).click();
    await visibleRow(86);
    await $("#moment-next").click();
    await visibleRow(94);
    await trip("sea");
    assert.equal(await $("#search").inputValue(), "Angkor");
    await visibleRow(94);
    await $("#moment-prev").click();
    await visibleRow(86);
    await fill("Angkor Wat center");
    assert.equal(await $("#timeline-count").textContent(), "1 match");
    await $(".timeline-item").click();
    for (const direction of ["prev", "next"])
      assert(await $("#moment-" + direction).isDisabled());
    assert.match(await $("#moment-date").textContent(), /19:24 PST/);
    await fill("");
    await visibleRow(85);
    assert.equal(await $("#timeline-count").textContent(), "169 moments");
    assert.doesNotMatch(await $("body").innerText(), /\bmemor(y|ies)\b/i);
    await fill("JAN 1");
    await count(0);
    await fill("Jan 15, 2014");
    assert.deepEqual(await $(".day-heading").allTextContents(), [
      "JAN 15, 2014",
    ]);
    for (const term of ["#85", "Moment 85", "19:24"]) {
      await fill(term);
      assert.equal(
        await $(".timeline-item")
          .filter({ hasText: "Angkor Wat center" })
          .count(),
        1,
      );
    }
    await fill("");
    console.log(
      "PASS exact dates, times, numbers, labels, filter boundaries, preserving selection and scroll",
    );

    // LS-16, 39, 41. Resize across both sides of the breakpoint.
    await size(768, 1024);
    await $(".timeline-item").first().click();
    await size(750, 1024);
    await $("body.journal-open").waitFor();
    await visibleRow(1);
    await size(768, 1024);
    await $('body[data-view="journal"]').waitFor();
    assert(await $("#journal-detail #moment-card").isVisible());
    await view("split");
    await size(390, 844);
    await $("#view-map").click();
    for (let i = 0; i < 6; i++) await $("#moment-next").click();
    await $("#view-journal").click();
    await visibleRow(7);
    await $("#view-map").click();
    await $("#map-region").selectOption("mexico");
    await count(144);
    assert(await $(".journal").isHidden());
    await size(1320, 920);
    await view("map");
    assert(
      await $("#map-region").isHidden(),
      "only one trip picker in map focus",
    );
    await trip("sea");
    await count(169);
    assert.equal(await $("body").getAttribute("data-view"), "map");
    assert.equal(param("r"), "sea");
    console.log(
      "PASS mobile journal selection, tablet mode and changing trips from the map",
    );

    // LS-22. Move through the viewer, selected moment and trip separately.
    await view("split");
    await trip("mexico");
    await count(144);
    await fill("snow");
    await $(".timeline-item").first().click();
    const id = param("m");
    await $("#moment-photo:enabled").click();
    await $("#photo-viewer[open]").waitFor();
    await page.goBack();
    await $("#photo-viewer").waitFor({ state: "hidden" });
    assert.equal(param("m"), id);
    assert.equal(param("r"), "mexico");
    assert.equal(await $("#search").inputValue(), "snow");
    await page.goForward();
    await $("#photo-viewer[open]").waitFor();
    await $("#photo-close").click();
    await page.waitForFunction(() => history.state?.photo === false);
    await page.goBack();
    await $("#moment-card").waitFor({ state: "hidden" });
    assert.equal(param("r"), "mexico");
    await page.goBack();
    await count(169);
    assert.equal(param("r"), "sea");
    console.log("PASS photo Back and Forward, close, trip Back");

    // LS-34–37. Fail via the mobile journal, then return an empty collection.
    await $(".timeline-item").first().click();
    await size(390, 844);
    await $("#view-journal").click();
    let requests = 0;
    await page.route("**/data/mexico.json", (route) => {
      requests++;
      if (requests === 1)
        return route.fulfill({ status: 503, body: "Unavailable" });
      if (requests === 2) return route.fulfill({ json: { features: [] } });
      return route.continue();
    });
    // Reload the deep link so the previous Mexico trip isn't already cached.
    await page.reload();
    await count(169);
    await $("#view-journal").click();
    await trip("mexico");
    await $("#journal-retry").waitFor();
    assert(await $("#search").isDisabled());
    assert.equal(await $("#timeline-count").textContent(), "Unavailable");
    assert(!/loading/i.test(await $("#trip-dates").textContent()));
    assert.equal(param("r"), "mexico");
    for (const name of ["m", "lat", "lng", "z"])
      assert.equal(param(name), null);
    await $("#journal-retry").click();
    await page.waitForFunction(
      () => !document.getElementById("journal-error").hidden,
    );
    assert.equal(requests, 2);
    await $("#journal-retry").click();
    await count(144);
    assert.equal(requests, 3);
    assert(await $("#search").isEnabled());
    await page.reload();
    await count(144);
    assert(await $("#moment-card").isHidden());
    console.log(
      "PASS failed switch, empty response, retry, refresh and disabled search",
    );

    // LS-08. Block each map library independently. Both trips remain usable.
    await size(1320, 920);
    for (const path of [
      "**/leaflet.js",
      "**/leaflet.markercluster.js",
      "**/Map.js*",
    ]) {
      await page.route(path, (r) => r.abort());
      await page.goto(base);
      await count(169);
      await $("#retry-map").waitFor();
      assert(await $("#map-fit").isDisabled());
      await fill("Mokpo");
      await $(".timeline-item").click();
      assert(await $("#moment-card").isVisible());
      await trip("mexico");
      await count(144);
      await page.unroute(path);
      await $("#retry-map").click();
      await $(".leaflet-pane").first().waitFor({ state: "attached" });
      await count(144);
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS independent journal and map retry, no page errors (" + engine + ")",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
