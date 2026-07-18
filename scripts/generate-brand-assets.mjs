/**
 * Generates derived EVENTO brand assets from the official logo artwork.
 *
 * The source is the official 1024x1024 logo (full lockup: trophy + crown +
 * controller, wordmark "EVENTO", slogan, circuit background). Derived assets
 * are produced by CROPPING and SCALING only — the mark is never redrawn,
 * recoloured, or reproportioned, and the dark circuit background is kept
 * because it is part of the identity.
 *
 * Run: node scripts/generate-brand-assets.mjs
 */
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const SOURCE = "public/brand/evento-logo-full.jpeg";

/**
 * Square crop of the trophy+crown symbol within the 1024x1024 artwork,
 * centred on the mark. The bottom edge stops just above the "EVENTO"
 * wordmark so lettering never bleeds into an icon, which is what caps the
 * size (and therefore how much margin the symbol gets).
 *
 * This is a straight crop of the original artwork — the symbol keeps the
 * glow and circuit texture behind it. The source is a flattened JPEG with no
 * alpha, so isolating the symbol onto a synthetic canvas would either need
 * background removal (explicitly ruled out by the brand guidelines) or leave
 * a visible seam where a flat fill meets the artwork's radial glow.
 */
const SYMBOL = { left: 270, top: 185, size: 470 };

async function main() {
  await mkdir("public/brand", { recursive: true });

  const symbol = () =>
    sharp(SOURCE).extract({
      left: SYMBOL.left,
      top: SYMBOL.top,
      width: SYMBOL.size,
      height: SYMBOL.size,
    });

  const icon = (size, out) => symbol().resize(size, size).png().toFile(out);

  // Isolated symbol, for headers/avatars/loading.
  await icon(512, "public/brand/evento-symbol.png");

  // Standard PWA / browser icons (Next serves src/app/icon.png as the favicon).
  await icon(512, "public/brand/icon-512.png");
  await icon(192, "public/brand/icon-192.png");
  await icon(64, "src/app/icon.png");
  await icon(180, "src/app/apple-icon.png");

  // NOTE: no maskable icon is generated. A maskable icon needs the symbol
  // inside the inner ~80% safe zone, i.e. the mark scaled down on a padded
  // canvas. The symbol fills this crop (the "EVENTO" wordmark below it caps
  // how much artwork margin exists), and the source is a flattened JPEG with
  // a radial glow and no alpha — so padding it leaves a visible rectangular
  // seam where the glow meets any flat fill, and feathering the crop would
  // eat the crown tips. Producing a proper maskable icon requires the logo
  // with a transparent background (vector or PNG with alpha). Until then the
  // manifest ships "any" icons only, and launchers apply their own container.

  // Horizontal lockup for wide headers / PDF header (symbol + wordmark, no
  // excess background above the crown or below the slogan).
  await sharp(SOURCE)
    .extract({ left: 96, top: 160, width: 832, height: 700 })
    .resize(832)
    .png()
    .toFile("public/brand/evento-lockup.png");

  console.log("Brand assets generated from", SOURCE);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
