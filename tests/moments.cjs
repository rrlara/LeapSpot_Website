// Traverse each trip in one session. Network failures and photos are checked separately.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/tile\.openstreetmap\.org|\/photos\//, (r) => r.abort());
    await page.goto(process.env.TEST_URL || "http://localhost:8765/");
    await page.click('button[data-view="journal"]');
    for (const [region, n] of [
      ["sea", 169],
      ["mexico", 144],
    ]) {
      await page.click('button[data-region="' + region + '"]');
      await page.waitForFunction(
        (n) => document.querySelectorAll(".timeline-item").length === n,
        n,
      );
      const failures = await page.evaluate(() => {
        const rows = [...document.querySelectorAll(".timeline-item")];
        const issues = [];
        const $ = (s) => document.querySelector(s);
        for (const [index, row] of rows.entries()) {
          (index === 0 ? row : $("#moment-next")).click();
          if (
            !row.classList.contains("active") ||
            $("#moment-comment").textContent !==
              row.querySelector(".timeline-comment").textContent ||
            $("#moment-prev").disabled !== (index === 0) ||
            $("#moment-next").disabled !== (index === rows.length - 1)
          )
            issues.push(index + 1);
        }
        return issues;
      });
      assert.deepEqual(failures, []);
      await page.click("#moment-prev");
      assert.equal(
        await page.textContent(".timeline-item.active .timeline-dot"),
        String(n - 1),
      );
      console.log(
        "PASS",
        region,
        n,
        "moments in order, captions, selection and endpoints",
      );
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
