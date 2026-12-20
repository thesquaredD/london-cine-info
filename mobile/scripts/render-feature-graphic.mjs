// Renders the draft Google Play feature graphic (1024×500 PNG) from the app's wordmark and
// League Spartan, using the Chromium that Playwright installs for the website's tests. Run
// from the repository root with the output path (keep generated store assets out of Git):
//
//   node mobile/scripts/render-feature-graphic.mjs ~/.claude/screenshots/readograph-store/feature-graphic.png
//
// The layout is described in docs/play-store-listing.md ("Graphics").

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import console from "node:console";
import process from "node:process";
import { chromium } from "@playwright/test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const output = process.argv[2];
if (!output) {
  console.error("Usage: node mobile/scripts/render-feature-graphic.mjs <output.png>");
  process.exit(1);
}

const colours = {
  red: "#8b2434",
  paper: "#fffdf5",
  brass: "#c3a771",
  cream: "#fff7eb",
};

const asset = async (path) =>
  (await readFile(join(root, "mobile", "assets", path))).toString("base64");
const wordmark = await asset("images/wordmark.png");
const font = await asset("fonts/LeagueSpartan-Regular.ttf");

const html = `<!doctype html><html><head><style>
@font-face { font-family: "League Spartan"; src: url(data:font/ttf;base64,${font}); }
* { margin: 0; box-sizing: border-box; }
body { width: 1024px; height: 500px; background: ${colours.red}; display: flex;
  flex-direction: column; justify-content: center; align-items: stretch; }
.rules { height: 10px; border-top: 3px solid ${colours.brass}; border-bottom: 3px solid ${colours.brass}; }
.strip { background: ${colours.paper}; height: 150px; display: flex; align-items: center;
  justify-content: center; }
.strip img { width: 723px; height: 93px; display: block; }
p { margin-top: 44px; text-align: center; color: ${colours.cream};
  font: 400 44px/1 "League Spartan", sans-serif; letter-spacing: 0.02em; }
</style></head><body>
<div class="rules"></div>
<div class="strip"><img src="data:image/png;base64,${wordmark}" alt=""></div>
<div class="rules"></div>
<p>London cinema listings</p>
</body></html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 500 } });
  await page.setContent(html);
  await page.evaluate("document.fonts.ready.then(() => true)");
  const png = await page.screenshot({ type: "png" });
  const target = resolve(output);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, png);
  console.log(`Wrote ${target}`);
} finally {
  await browser.close();
}
