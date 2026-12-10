// Renders the link-preview card for /docs/walrus-proofs: public/og/walrus-proofs.jpg (2400x1260).
// Usage, from site/: node scripts/og-walrus-proofs.mjs
// The proof values are the live example on that docs page (deal dossier blob xvNftWHL…2qw on Walrus testnet).
import { chromium } from "playwright";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const pub = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const out = join(pub, "og", "walrus-proofs.jpg");

const tick = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#067647"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const lock = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="none" stroke="#667085" stroke-width="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" stroke="#667085" stroke-width="2"/></svg>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Satoshi; font-weight: 500; src: url("file://${pub}/fonts/Satoshi-500.woff2") format("woff2"); }
@font-face { font-family: Satoshi; font-weight: 700; src: url("file://${pub}/fonts/Satoshi-700.woff2") format("woff2"); }
@font-face { font-family: Geist; font-weight: 400; src: url("file://${pub}/fonts/Geist-400.woff2") format("woff2"); }
@font-face { font-family: Geist; font-weight: 500; src: url("file://${pub}/fonts/Geist-500.woff2") format("woff2"); }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 1200px; height: 630px; overflow: hidden; }
body { position: relative; background: #fafafa; color: #111512; font-family: Geist, system-ui, sans-serif;
  background-image: radial-gradient(circle, #d9dbe0 1.1px, transparent 1.3px); background-size: 22px 22px; }
.glow { position: absolute; right: -140px; top: -180px; width: 820px; height: 620px; border-radius: 50%;
  background: radial-gradient(closest-side, rgba(1,43,255,.10), rgba(1,43,255,0)); }
.left { position: absolute; left: 72px; top: 64px; width: 560px; }
.logo { height: 27px; display: block; }
.eyebrow { margin-top: 74px; font: 700 17px/1 Satoshi; letter-spacing: .16em; color: #012BFF; }
h1 { margin-top: 20px; font: 500 82px/1.04 Satoshi; letter-spacing: -.035em; }
.sub { margin-top: 26px; font: 400 25px/1.38 Geist; color: #4a4f57; letter-spacing: -.005em; }
.chips { position: absolute; left: 72px; bottom: 58px; display: flex; gap: 10px; }
.chip { font: 500 19px/1 Geist; padding: 13px 18px; border: 1px solid #e2e4e9; border-radius: 999px; background: #fff; }
.chip b { color: #012BFF; font-weight: 500; }
.card { position: absolute; left: 676px; top: 92px; width: 470px; background: #fff; border: 1px solid #e2e4e9; border-radius: 20px;
  box-shadow: 0 30px 70px -28px rgba(17,21,18,.22), 0 2px 6px rgba(17,21,18,.04); padding: 28px 30px 26px; }
.label { font: 700 14px/1 Satoshi; letter-spacing: .14em; color: #012BFF; text-transform: uppercase; }
.title { margin-top: 10px; font: 500 30px/1.1 Satoshi; letter-spacing: -.02em; }
dl { margin-top: 20px; border-top: 1px solid #eef0f3; }
dl div { display: flex; justify-content: space-between; align-items: center; padding: 13px 0; border-bottom: 1px solid #eef0f3; }
dt { font: 400 18px/1 Geist; color: #667085; }
dd { font: 500 18px/1 ui-monospace, "SF Mono", Menlo, monospace; color: #111512; display: flex; align-items: center; gap: 7px; }
dd.priv { color: #667085; font-family: Geist; font-weight: 500; }
.match { margin-top: 18px; display: flex; gap: 12px; align-items: flex-start; background: #e6f6ee; border: 1px solid #b7e4cb; border-radius: 14px; padding: 15px 16px; }
.match svg { flex: none; margin-top: -1px; }
.match strong { display: block; font: 700 22px/1 Satoshi; color: #067647; }
.match span { display: block; margin-top: 7px; font: 400 16px/1.35 Geist; color: #1f5f3f; }
</style></head><body>
<div class="glow"></div>
<div class="left">
  <img class="logo" src="file://${pub}/assets/proteus-ai-wordmark.png" alt="">
  <div class="eyebrow">DOCS · TRUST</div>
  <h1>Deal proofs on&nbsp;Walrus.</h1>
  <p class="sub">Signed terms and Arc escrow, checkable by anyone. Private limits stay private.</p>
</div>
<div class="chips"><span class="chip"><b>Walrus</b> testnet</span><span class="chip">Escrow on Arc</span><span class="chip">No buyer identity</span></div>
<div class="card">
  <div class="label">Verify on Walrus</div>
  <div class="title">Deal dossier, funded</div>
  <dl>
    <div><dt>Dossier blob</dt><dd>xvNftW…b2qw</dd></div>
    <div><dt>Terms hash</dt><dd>0xdaa921…c8d0</dd></div>
    <div><dt>Escrow tx on Arc</dt><dd>0x33974e…a9a2</dd></div>
    <div><dt>Seller floor</dt><dd class="priv">${lock} private</dd></div>
    <div><dt>Buyer</dt><dd class="priv">${lock} redacted</dd></div>
  </dl>
  <div class="match">${tick}<div><strong>Match</strong><span>Recomputed terms hash matches the signed hash. Seller signature verifies.</span></div></div>
</div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
// A file:// page, so the local fonts and wordmark load.
const tmp = join(mkdtempSync(join(tmpdir(), "og-")), "card.html");
writeFileSync(tmp, html);
await page.goto(`file://${tmp}`, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: out, type: "jpeg", quality: 88 });
await browser.close();
console.log(`wrote ${out}`);
