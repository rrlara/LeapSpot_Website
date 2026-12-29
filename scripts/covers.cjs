// Run with Node 22+ and sharp installed. Usage: node scripts/covers.cjs
const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");
const originals = require("../photos.js");
const output = path.join(__dirname, "../assets/covers");

async function download(timestamp) {
  for (const url of originals(timestamp)) {
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (response.ok) return Buffer.from(await response.arrayBuffer());
    await response.body.cancel();
    if (![403, 404].includes(response.status))
      throw new Error("HTTP " + response.status);
  }
  throw new Error("No cover image for " + timestamp);
}

async function build() {
  await fs.mkdir(output, { recursive: true });
  for (const [region, slides] of Object.entries(originals.covers)) {
    const { features } = require("../data/" + region + ".json");
    for (const [index, position] of slides) {
      const timestamp = features[index].properties.timestamp;
      const image = sharp(await download(timestamp)).autoOrient();
      const { width, height } = (await image.metadata()).autoOrient;
      // Keep the 2:1 phone view. Wider layouts crop it further in CSS,
      // anchored to the same vertical point as the original photo.
      const crop = Math.round(width / 2);
      const top = Math.round(((height - crop) * position) / 100);
      image.extract({ left: 0, top, width, height: crop });
      const encode = (size) =>
        image.clone().resize(size).webp({ quality: 78 }).toBuffer();
      let data = await encode(1760);
      if (data.length > 210000) data = await encode(1400);
      const file = region + "-" + index + ".webp";
      await fs.writeFile(path.join(output, file), data);
      console.log(file, data.length, "bytes");
    }
  }
}

build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
