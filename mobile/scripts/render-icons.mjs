// Renders the Readograph icon, splash image, Play Store icon and website favicon from one
// description of the panel. Run from the repository root:
//
//   node mobile/scripts/render-icons.mjs
//
// It writes the master SVG (mobile/assets/icon/readograph-panel.svg), the website favicon
// (public/favicon.svg) and every PNG below, using the Chromium that Playwright already installs
// for the website's end-to-end tests. Change the design here, not in the generated files.

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import console from "node:console";
import { chromium } from "@playwright/test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

// The approved design: an empty cinema readograph panel seen straight on, in units of 1% of the
// icon's side. Six dark tracks, a light lip under each, and two faint panel joints behind them.
const panel = {
  faceTop: "#fffdf6",
  faceBottom: "#f4e9cf",
  track: "#5b5046",
  trackHeight: 1.6,
  trackTops: [12, 27.2, 42.4, 57.6, 72.8, 88],
  lip: "#e4dac6",
  lipHeight: 1,
  joint: "#e2d8c4",
  jointWidth: 1,
  jointCentres: [100 / 3, 200 / 3],
};

const round = (n) => Number(n.toFixed(4));

/**
 * The panel as an SVG document.
 *
 * `bleed` extends the pattern beyond the 0–100 square by that many units on every side, so the
 * square stays exactly where the approved design is while the extra edge is more of the same
 * panel (Android's adaptive icon layers are 108 dp, of which the launcher shows the central
 * 72 dp). `tracksOnly` draws only the tracks, in black on transparency (the themed icon).
 * `radius` rounds the corners (the favicon and the splash image).
 */
function panelSvg({ bleed = 0, tracksOnly = false, radius = 0 } = {}) {
  const min = -bleed;
  const size = 100 + 2 * bleed;
  const box = `x="${min}" y="${min}" width="${size}" height="${size}"`;
  const tracks = panel.trackTops
    .map(
      (top) =>
        `<rect x="${min}" y="${top}" width="${size}" height="${panel.trackHeight}" fill="${tracksOnly ? "#000" : panel.track}"/>`,
    )
    .join("");
  const body = tracksOnly
    ? tracks
    : [
        // userSpaceOnUse with the default pad: the gradient runs across the 0–100 square and holds
        // its end colours in any bleed.
        `<defs><linearGradient id="face" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">` +
          `<stop offset="0" stop-color="${panel.faceTop}"/><stop offset="1" stop-color="${panel.faceBottom}"/>` +
          `</linearGradient></defs>`,
        `<rect ${box} fill="url(#face)"/>`,
        ...panel.jointCentres.map(
          (centre) =>
            `<rect x="${round(centre - panel.jointWidth / 2)}" y="${min}" width="${panel.jointWidth}" height="${size}" fill="${panel.joint}"/>`,
        ),
        ...panel.trackTops.map(
          (top) =>
            `<rect x="${min}" y="${round(top + panel.trackHeight)}" width="${size}" height="${panel.lipHeight}" fill="${panel.lip}"/>`,
        ),
        tracks,
      ].join("");
  const clipped = radius
    ? `<clipPath id="corners"><rect ${box} rx="${radius}"/></clipPath><g clip-path="url(#corners)">${body}</g>`
    : body;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${min} ${min} ${size} ${size}">${clipped}</svg>\n`;
}

// Adaptive icon layers are 108 dp; the launcher's mask shows at most the central 72 dp. Bleeding
// the pattern by a quarter of the design (25 units) puts the approved square on those 72 dp.
const adaptiveBleed = 25;

const svgFiles = [
  ["mobile/assets/icon/readograph-panel.svg", panelSvg()],
  ["public/favicon.svg", panelSvg({ radius: 22 })],
];

const pngFiles = [
  // iOS and the general app icon: square, opaque; the platforms apply their own corner masks.
  ["mobile/assets/icon/icon.png", panelSvg(), 1024, false],
  // Android adaptive icon: the panel is the background layer; the foreground is empty.
  ["mobile/assets/icon/adaptive-background.png", panelSvg({ bleed: adaptiveBleed }), 1024, false],
  ["mobile/assets/icon/adaptive-foreground.png", null, 1024, true],
  // Android 13+ themed icon: the tracks only, which the launcher tints.
  [
    "mobile/assets/icon/adaptive-monochrome.png",
    panelSvg({ bleed: adaptiveBleed, tracksOnly: true }),
    1024,
    true,
  ],
  // Splash image with app-icon corners, so it reads the same on iOS (shown as is) and on
  // Android 12+ (which masks the splash icon to a circle that this shape fits inside).
  ["mobile/assets/icon/splash.png", panelSvg({ radius: 22 }), 1024, true],
  // Google Play listing icon (Play applies its own mask).
  ["mobile/assets/store/play-icon-512.png", panelSvg(), 512, false],
];

for (const [path, svg] of svgFiles) {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), svg);
  console.log(`wrote ${path}`);
}

const browser = await chromium.launch();
try {
  for (const [path, svg, px, transparent] of pngFiles) {
    const page = await browser.newPage({ viewport: { width: px, height: px } });
    const content = svg ? svg.replace("<svg ", `<svg width="${px}" height="${px}" `) : "";
    await page.setContent(
      `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block}</style>${content}`,
    );
    const png = await page.screenshot({ omitBackground: transparent, type: "png" });
    await page.close();
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), png);
    console.log(`wrote ${relative(root, join(root, path))} (${px}×${px})`);
  }
} finally {
  await browser.close();
}
