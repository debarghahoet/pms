// Renders exported SVGs to PNG and compares each with its screenshot, to catch misaligned text, wrapped lines, icons and radii.
//
//   PMS_BASE_URL=http://127.0.0.1:8871 node tools/ui-export/compare.mjs ui-screens/screens/home-admin.svg [...] [--out <dir>]
//
// The SVG is drawn inside one of the app's own pages, so the app's font files are there to use; the SVGs name Manrope, and for the
// comparison that name is swapped for the page's own font stack (Figma, by contrast, has Manrope itself). Whatever differs
// after that is the exporter's geometry, not the typeface. For each SVG it writes <name>-svg.png (the render) and <name>-diff.png
// (the screenshot, the render and the changed pixels side by side) and prints the share of pixels that differ.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outDir = resolve(outIdx >= 0 ? (args.splice(outIdx, 2)[1] ?? '.') : 'compare-out');
const base = process.env.PMS_BASE_URL;
if (!base || args.length === 0) {
  console.error('usage: PMS_BASE_URL=<app url> node tools/ui-export/compare.mjs <screen.svg>... [--out <dir>]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch(process.env.PMS_CHROME_PATH ? { executablePath: process.env.PMS_CHROME_PATH } : {});
const context = await browser.newContext({ bypassCSP: true, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const page = await context.newPage();
await page.goto(`${base}/sign-in`);
await page.waitForLoadState('networkidle');

for (const file of args) {
  const svg = readFileSync(resolve(file), 'utf8');
  const shot = join(dirname(resolve(file)), 'png', `${basename(file, '.svg')}.png`);
  const [, w, h] = /<svg[^>]* width="(\d+)" height="(\d+)"/.exec(svg) ?? [];
  await page.setViewportSize({ width: Number(w), height: Number(h) });
  await page.evaluate((markup) => {
    document.body.replaceChildren();
    document.body.style.cssText = 'margin:0;background:#fff';
    const holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;left:0;top:0';
    holder.innerHTML = markup.replace(/^<\?xml[^>]*\?>/, '');
    document.body.append(holder);
    const family = getComputedStyle(document.documentElement).getPropertyValue('--font-sans') || 'sans-serif';
    for (const t of holder.querySelectorAll('[font-family="Manrope"]')) t.setAttribute('font-family', family);
  }, svg);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  const rendered = join(outDir, `${basename(file, '.svg')}-svg.png`);
  await page.screenshot({ path: rendered });
  const original = readFileSync(shot).toString('base64');
  const render = readFileSync(rendered).toString('base64');
  const result = await page.evaluate(
    async ([a, b, width, height]) => {
      const load = (b64) =>
        new Promise((ok) => {
          const img = new Image();
          img.onload = () => ok(img);
          img.src = `data:image/png;base64,${b64}`;
        });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      const cv = (img) => {
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(img, 0, 0);
        return x;
      };
      const xa = cv(ia);
      const xb = cv(ib);
      const da = xa.getImageData(0, 0, width, height);
      const db = xb.getImageData(0, 0, width, height);
      const out = new ImageData(width, height);
      let changed = 0;
      for (let i = 0; i < da.data.length; i += 4) {
        const d = Math.abs(da.data[i] - db.data[i]) + Math.abs(da.data[i + 1] - db.data[i + 1]) + Math.abs(da.data[i + 2] - db.data[i + 2]);
        if (d > 48) {
          changed++;
          out.data.set([255, 0, 64, 255], i);
        } else out.data.set([da.data[i], da.data[i + 1], da.data[i + 2], 70], i);
      }
      const sheet = document.createElement('canvas');
      sheet.width = width * 3;
      sheet.height = height;
      const sx = sheet.getContext('2d');
      sx.drawImage(ia, 0, 0);
      sx.drawImage(ib, width, 0);
      const tmp = document.createElement('canvas');
      tmp.width = width;
      tmp.height = height;
      tmp.getContext('2d').putImageData(out, 0, 0);
      sx.fillStyle = '#fff';
      sx.fillRect(width * 2, 0, width, height);
      sx.drawImage(tmp, width * 2, 0);
      return { share: changed / (width * height), sheet: sheet.toDataURL('image/png').split(',')[1] };
    },
    [original, render, Number(w), Number(h)],
  );
  writeFileSync(join(outDir, `${basename(file, '.svg')}-diff.png`), Buffer.from(result.sheet, 'base64'));
  console.log(`${basename(file)}: ${(result.share * 100).toFixed(2)}% of pixels differ (${w}x${h})`);
}
await browser.close();
