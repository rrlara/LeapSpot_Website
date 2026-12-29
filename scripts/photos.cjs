// Run with Node 22+ and sharp installed: node scripts/photos.cjs
// Use --force to rebuild existing files. Originals stay in S3.
const sharp = require("sharp");
const fs = require("node:fs");
const path = require("node:path");
const originals = require("../photos.js");
const output = path.join(__dirname, "../photos");
const force = process.argv.includes("--force");
const queue = ["sea", "mexico"].flatMap((region) =>
  require("../data/" + region + ".json").features.map((feature, index) => ({
    id: region + "-" + index,
    urls: originals(feature.properties.timestamp),
  })),
);

sharp.concurrency(1);
for (const folder of ["thumb", "preview"]) {
  fs.mkdirSync(path.join(output, folder), { recursive: true });
}

async function generate({ id, urls }) {
  if (!urls.length) {
    console.warn(
      id,
      "Archived image is empty. Showing the journal entry without a photo.",
    );
    return;
  }
  const thumb = path.join(output, "thumb", id + ".webp");
  const preview = path.join(output, "preview", id + ".webp");
  if (!force && fs.existsSync(thumb) && fs.existsSync(preview)) return;
  for (const url of urls) {
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) {
      await response.body.cancel();
      if ([403, 404].includes(response.status)) continue;
      throw new Error("HTTP " + response.status);
    }
    const source = sharp(
      Buffer.from(await response.arrayBuffer()),
    ).autoOrient();
    await source.clone().resize(192, 192).webp({ quality: 74 }).toFile(thumb);
    await source
      .resize(720, 720, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(preview);
    return;
  }
  throw new Error("No original found");
}

async function worker() {
  for (let item; (item = queue.shift());) {
    try {
      await generate(item);
    } catch (error) {
      console.error(item.id, error.message);
      process.exitCode = 1;
    }
  }
}

Promise.all(Array.from({ length: 4 }, worker));
