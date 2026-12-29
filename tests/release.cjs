// Run from a clean checkout of the release commit. Uses Node 22+, no GitHub token.
const assert = require("node:assert/strict");
const { readFile, readdir } = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");

const root = path.resolve(__dirname, "..");
const base = new URL(
  process.env.TEST_URL || "https://rrlara.github.io/LeapSpot_Website/",
);
const digest = (data) => createHash("sha256").update(data).digest("hex");
async function compare(file, source = file) {
  const url = new URL(source, base);
  assert.equal(url.origin, base.origin);
  const local = await readFile(path.join(root, file));
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  assert.equal(response.status, 200, url.href);
  assert.equal(
    digest(Buffer.from(await response.arrayBuffer())),
    digest(local),
    url.href,
  );
}

(async () => {
  const html = await readFile(path.join(root, "index.html"), "utf8");
  const paths = new Set([
    "data/sea.json",
    "data/mexico.json",
    "assets/dm-sans.woff2",
    "assets/icons.svg",
    "assets/leapspot.svg",
    "assets/blue-hour.svg",
  ]);
  for (const [, source] of html.matchAll(
    /(?:href=|src=|import\()"([^"]+\.(?:js|css)(?:\?[^"]+)?)"/g,
  )) {
    paths.add(source.replace(/^\.\//, ""));
  }
  for (const script of ["app.js", "Map.js", "photos.js", "styles.css"])
    assert(
      [...paths].some((p) => p.split("?")[0] === script),
      script,
    );
  // Test the normal review address, including its cache, before any versioned URLs.
  await compare("index.html", "");
  if (process.argv.includes("--photos")) {
    for (const dir of ["photos/thumb", "photos/preview", "assets/covers"]) {
      for (const file of await readdir(path.join(root, dir))) {
        if (file.endsWith(".webp")) paths.add(dir + "/" + file);
      }
    }
  }
  const queue = [...paths];
  async function worker() {
    for (let src; (src = queue.shift());) await compare(src.split("?")[0], src);
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  console.log(
    "PASS",
    base.href,
    "matches the checkout (HTML and",
    paths.size,
    "files by SHA-256)",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
