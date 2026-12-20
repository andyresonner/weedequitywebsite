// Renders a 1200x630 social share card for every article into intel/og/<slug>.jpg.
// Usage: npm run og   (needs Playwright; set PLAYWRIGHT_DIR if it isn't in ./node_modules)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const pwDir = process.env.PLAYWRIGHT_DIR || ROOT;
const require = createRequire(path.join(pwDir, "package.json"));
const { chromium } = require("playwright");

const articles = JSON.parse(fs.readFileSync(path.join(ROOT, "intel/articles.json"), "utf8"));
const outDir = path.join(ROOT, "intel/og");
fs.mkdirSync(outDir, { recursive: true });
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const a of articles) {
  if (!a.slug || a.legacy) continue;
  const img = a.image && !a.image.endsWith(".svg") ? pathToFileURL(path.join(ROOT, a.image)).href : null;
  const svg = pathToFileURL(path.join(ROOT, `intel/img/${a.slug}.svg`)).href;
  const html = `<!doctype html><html><head>
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;800&family=Inter:wght@500;700&display=swap" rel="stylesheet">
<style>
*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;background:#0B1220;font-family:Inter,sans-serif;overflow:hidden;position:relative}
.bg{position:absolute;inset:0;background:url('${img || svg}') center/cover}
.shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(11,18,32,.96) 0%,rgba(11,18,32,.82) 48%,rgba(11,18,32,.15) 100%),linear-gradient(0deg,rgba(11,18,32,.9),transparent 45%)}
.box{position:absolute;left:64px;top:56px;bottom:56px;width:760px;display:flex;flex-direction:column}
.brand{font:800 26px 'Playfair Display',serif;color:#fff;letter-spacing:.5px}.brand b{color:#34D399}
.kick{margin-top:auto;display:inline-block;align-self:flex-start;background:#34D399;color:#062016;font:700 18px Inter;text-transform:uppercase;letter-spacing:2px;padding:8px 14px;border-radius:6px}
h1{margin-top:20px;font:800 54px/1.08 'Playfair Display',serif;color:#fff}
.stat{margin-top:22px;font:700 22px Inter;color:#A7F3D0}.stat span{color:#C4B5FD}
.bar{position:absolute;left:0;right:0;bottom:0;height:8px;background:linear-gradient(90deg,#34D399,#8B5CF6)}
</style></head><body>${img ? '<div class="bg"></div><div class="shade"></div>' : '<div class="bg" style="opacity:.35"></div><div class="shade"></div>'}
<div class="box"><div class="brand">WEED<b>EQUITY</b></div><div class="kick">${esc(a.kicker || a.category)}</div>
<h1>${esc(a.title)}</h1>${a.hero_stat ? `<div class="stat">${esc(a.hero_stat)} <span>· ${esc(a.hero_stat_label || "")}</span></div>` : ""}</div><div class="bar"></div></body></html>`;
  const tmp = path.join(outDir, `.${a.slug}.html`);
  fs.writeFileSync(tmp, html);
  await page.goto(pathToFileURL(tmp).href, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  // shrink long titles until they fit
  await page.evaluate(() => { const h = document.querySelector("h1"); let s = 54; while (h.scrollHeight > 300 && s > 34) { s -= 2; h.style.fontSize = s + "px"; } });
  await page.screenshot({ path: path.join(outDir, `${a.slug}.jpg`), type: "jpeg", quality: 85 });
  fs.unlinkSync(tmp);
  console.log("og:", a.slug);
}
await browser.close();
