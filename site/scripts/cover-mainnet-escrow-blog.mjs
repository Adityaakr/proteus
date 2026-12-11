// Renders the cover and the link-preview card for the blog post /blog/mainnet-escrow-upgrade-walrus-proofs:
//   public/blog/covers/mainnet-escrow-upgrade-walrus-proofs.jpg (1600x900) and public/blog/og/mainnet-escrow-upgrade-walrus-proofs.jpg (2400x1260).
// Usage, from site/: node scripts/cover-mainnet-escrow-blog.mjs
// The values are real: the earlier DealEscrow 0x5085…6a46 and the fixed one 0xb82d…ff36 on Arc mainnet (deployed 2026-12-11
// in 0xcca693…ecc9), and the per-proof cost measured on Walrus mainnet on 2026-12-12.
import { chromium } from "playwright";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SLUG = "mainnet-escrow-upgrade-walrus-proofs";
const pub = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const cover = join(pub, "blog", "covers", `${SLUG}.jpg`);
const og = join(pub, "blog", "og", `${SLUG}.jpg`);
const tmp = mkdtempSync(join(tmpdir(), "cover-"));

const fonts = `
@font-face { font-family: Satoshi; font-weight: 500; src: url("file://${pub}/fonts/Satoshi-500.woff2") format("woff2"); }
@font-face { font-family: Satoshi; font-weight: 700; src: url("file://${pub}/fonts/Satoshi-700.woff2") format("woff2"); }
@font-face { font-family: Geist; font-weight: 400; src: url("file://${pub}/fonts/Geist-400.woff2") format("woff2"); }
@font-face { font-family: Geist; font-weight: 500; src: url("file://${pub}/fonts/Geist-500.woff2") format("woff2"); }
* { box-sizing: border-box; margin: 0; padding: 0; }`;

const tick = (size = 30) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1b4dff"/><path d="M7 12.4l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const coverHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${fonts}
html, body { width: 1600px; height: 900px; overflow: hidden; }
body { position: relative; color: #111512; font-family: Geist, system-ui, sans-serif; background: #f5f6f9;
  background-image: radial-gradient(circle, #dcdfe6 1.2px, transparent 1.4px); background-size: 32px 32px; }
.glow { position: absolute; inset: 0; background: radial-gradient(900px 520px at 88% -8%, rgba(27,77,255,.13), transparent 70%), radial-gradient(700px 480px at 0% 110%, rgba(27,77,255,.06), transparent 70%); }
.card { position: absolute; background: #fff; border: 2px solid #e6e8ee; border-radius: 30px; box-shadow: 0 40px 80px -40px rgba(17,21,18,.25), 0 2px 8px rgba(17,21,18,.04); }
.pill { display: inline-block; font: 500 20px/1 Geist; padding: 9px 14px; border-radius: 999px; }
.walrus { background: #e7f5fb; color: #0e7490; } .arc { background: #e8edff; color: #1b4dff; } .ok { background: #e6f6ee; color: #067647; }
.meta { font: 400 21px/1 Geist; color: #667085; }
.title { font: 500 34px/1.1 Satoshi; letter-spacing: -.01em; }
.label { font: 500 17px/1 Geist; letter-spacing: .14em; color: #667085; text-transform: uppercase; }
.row { display: flex; justify-content: space-between; align-items: center; padding: 17px 0; border-top: 1px solid #eef0f3; }
.row dt { font: 400 22px/1 Geist; color: #667085; }
.row dd { font: 500 22px/1 ui-monospace, "SF Mono", Menlo, monospace; display: flex; gap: 8px; align-items: center; }
.row dd.priv { font-family: Geist; color: #667085; }
.old { background: #f2f4f7; color: #475467; } .new { background: #e6f6ee; color: #067647; }
.esc { width: 600px; padding: 32px 36px 22px; }
.esc .top { display: flex; gap: 12px; align-items: center; }
.esc .title { margin: 24px 0 14px; }
.e1 { left: 120px; top: 150px; } .e2 { left: 120px; top: 492px; }
.arrow { position: absolute; left: 400px; top: 420px; font: 500 26px/1 Geist; color: #667085; }
.wal { left: 800px; top: 240px; width: 680px; padding: 34px 38px 28px; }
.big { margin-top: 16px; font: 500 52px/1 ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: -.02em; }
.steps { margin-top: 26px; display: flex; flex-direction: column; gap: 17px; }
.step { display: flex; align-items: center; gap: 14px; font: 400 24px/1 Geist; }
</style></head><body><div class="glow"></div>
<div class="card esc e1">
  <div class="top"><span class="pill arc">Arc mainnet</span><span class="pill old">Earlier</span></div>
  <div class="title">DealEscrow 0x5085…6a46</div>
  <dl>
    <div class="row"><dt>Open deals</dt><dd>finish here</dd></div>
    <div class="row"><dt>Signed for</dt><dd>this contract</dd></div>
  </dl>
</div>
<div class="card esc e2">
  <div class="top"><span class="pill arc">Arc mainnet</span><span class="pill new">Fixed</span><span class="meta" style="margin-left:auto">deployed Dec 11</span></div>
  <div class="title">DealEscrow 0xb82d…ff36</div>
  <dl>
    <div class="row"><dt>New deals</dt><dd>go here</dd></div>
    <div class="row"><dt>Code on chain</dt><dd>${tick(24)} matches build</dd></div>
  </dl>
</div>
<div class="card wal">
  <span class="pill walrus">Walrus mainnet</span>
  <div class="label" style="margin-top:28px">Deal proof storage</div>
  <div class="big">≈ 0.2 WAL</div>
  <div class="meta" style="margin-top:12px">per proof, kept about a year</div>
  <div class="steps">
    <div class="step">${tick()} Proofs follow the Arc network</div>
    <div class="step">${tick()} Each deal records its escrow</div>
    <div class="step">${tick()} Unknown escrow: refused, not guessed</div>
  </div>
</div>
</body></html>`;

const browser = await chromium.launch();
async function render(html, file, viewport, scale) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: scale });
  const path = join(tmp, `${file}.html`);
  writeFileSync(path, html);
  await page.goto(`file://${path}`, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

const cp = await render(coverHtml, "cover", { width: 1600, height: 900 }, 1);
await cp.screenshot({ path: cover, type: "jpeg", quality: 88 });

// The share card: wordmark, eyebrow, title and chips on the left, the cover on the right (as the other posts' cards).
const ogHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${fonts}
html, body { width: 1200px; height: 630px; overflow: hidden; }
body { position: relative; background: #fafafa; color: #111512; font-family: Geist, system-ui, sans-serif;
  background-image: radial-gradient(circle, #dcdee3 1.1px, transparent 1.3px); background-size: 22px 22px; }
.glow { position: absolute; right: -160px; top: -200px; width: 860px; height: 640px; border-radius: 50%; background: radial-gradient(closest-side, rgba(1,43,255,.10), rgba(1,43,255,0)); }
.logo { position: absolute; left: 60px; top: 54px; height: 26px; }
.eyebrow { position: absolute; left: 60px; top: 230px; font: 700 17px/1 Geist; letter-spacing: .16em; color: #1b4dff; }
h1 { position: absolute; left: 60px; top: 262px; width: 500px; font: 500 47px/1.08 Satoshi; letter-spacing: -.03em; }
.chips { position: absolute; left: 60px; bottom: 52px; display: flex; gap: 11px; }
.chip { font: 400 18px/1 Geist; padding: 12px 17px; border: 1px solid #e2e4e9; border-radius: 999px; background: #fff; }
.chip b { color: #1b4dff; font-weight: 500; }
.shot { position: absolute; left: 592px; top: 156px; width: 560px; height: 315px; border-radius: 16px; overflow: hidden; border: 1px solid #e2e4e9; box-shadow: 0 30px 70px -28px rgba(17,21,18,.22); }
.shot img { width: 100%; height: 100%; display: block; }
</style></head><body><div class="glow"></div>
<img class="logo" src="file://${pub}/assets/proteus-ai-wordmark.png" alt="">
<div class="eyebrow">BLOG · ARC MAINNET</div>
<h1>A fixed escrow on Arc, without moving anyone&rsquo;s&nbsp;money</h1>
<div class="chips"><span class="chip"><b>Arc</b> mainnet</span><span class="chip"><b>Walrus</b> mainnet proofs</span></div>
<div class="shot"><img src="file://${cover}" alt=""></div>
</body></html>`;
const op = await render(ogHtml, "og", { width: 1200, height: 630 }, 2);
await op.screenshot({ path: og, type: "jpeg", quality: 86 });
await browser.close();
console.log(`wrote ${cover}\nwrote ${og}`);
