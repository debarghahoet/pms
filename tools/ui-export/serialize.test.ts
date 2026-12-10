// The serializer on a small fixture page, in a real browser: it needs layout, which the Node and workerd test pools do not have.
// Skipped, with a note, where no Chromium can start (PMS_CHROME_PATH names one if Playwright's own is not installed).
import { readFileSync } from 'node:fs';
import { chromium, type Browser } from 'playwright';
import { afterAll, describe, expect, it } from 'vitest';

const script = readFileSync(new URL('./serialize.js', import.meta.url), 'utf8');

async function launch(): Promise<Browser | null> {
  try {
    const executablePath = process.env.PMS_CHROME_PATH;
    return await chromium.launch(executablePath ? { executablePath } : {});
  } catch {
    return null;
  }
}
const browser = await launch();
afterAll(async () => {
  await browser?.close();
});

// A narrow box makes the paragraph wrap onto two lines whatever the face.
const FIXTURE = `<!doctype html><html><head><style>
  body { margin: 0; background: #fff; font: 10px/14px monospace; }
  p { width: 80px; margin: 0; padding: 4px; color: #123456; }
  .card { margin: 8px; padding: 6px; background: #eef; border: 1px solid #99c; border-radius: 6px; }
  .quiet::before { content: ''; }
</style></head><body>
  <div data-staging-only>Staging banner text</div>
  <div class="card" data-component="stat-tile" data-variant="compact"><span>Total &amp; more &lt;ok&gt;</span></div>
  <p id="para">aaaa bbbb cccc dddd</p>
  <div style="display:none">Hidden text</div>
  <div style="opacity:0">Invisible text</div>
</body></html>`;

describe.skipIf(!browser)('serialize.js on a fixture page', () => {
  it('writes well-formed XML, wrapped text as tspans, no staging banner, and named component groups', async () => {
    const page = await browser!.newPage({ viewport: { width: 300, height: 200 } });
    await page.setContent(FIXTURE);
    await page.addScriptTag({ content: script });
    const svg: string = await page.evaluate(async () => (window as unknown as { pmsUiExport: { serialize(el: Element, o: object): Promise<string> } }).pmsUiExport.serialize(document.documentElement, { name: 'Fixture' }));

    // 1. well formed: the browser's XML parser reports no error
    const report = await page.evaluate((markup) => {
      const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
      const lines = [...doc.querySelectorAll('text')].find((t) => (t.textContent ?? '').includes('aaaa'));
      return {
        error: doc.querySelector('parsererror')?.textContent ?? null,
        tspans: lines ? lines.querySelectorAll('tspan').length : 0,
        textsWithAaaa: [...doc.querySelectorAll('text')].filter((t) => (t.textContent ?? '').includes('aaaa')).length,
        lineTexts: lines ? [...lines.querySelectorAll('tspan')].map((t) => t.textContent) : [],
        font: lines?.getAttribute('font-family') ?? null,
        group: doc.querySelector('g[id="Stat tile / compact"]') !== null,
        escaped: [...doc.querySelectorAll('text')].some((t) => t.textContent === 'Total & more <ok>'),
      };
    }, svg);
    expect(report.error).toBeNull();

    // 2. a two-line paragraph is one <text> with two <tspan>s
    expect(report.textsWithAaaa).toBe(1);
    expect(report.tspans).toBe(2);
    expect(report.lineTexts.join(' ')).toBe('aaaa bbbb cccc dddd'); // the same words, split where the browser broke the line
    expect(report.font).toBe('Manrope');

    // 3. the staging-only element, and what is not shown, are absent
    expect(svg).not.toContain('Staging banner');
    expect(svg).not.toContain('Hidden text');
    expect(svg).not.toContain('Invisible text');

    // 4. a data-component element is a named group
    expect(report.group).toBe(true);
    // and the text inside is escaped, not mangled
    expect(report.escaped).toBe(true);
    await page.close();
  });

  it('keeps an ellipsis where the page truncates a line', async () => {
    const page = await browser!.newPage({ viewport: { width: 300, height: 100 } });
    await page.setContent('<body style="margin:0;font:10px/14px monospace"><div style="width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">0123456789 abcdefghij</div></body>');
    await page.addScriptTag({ content: script });
    const lines: string[] = await page.evaluate(async () => {
      const svg = await (window as unknown as { pmsUiExport: { serialize(el: Element): Promise<string> } }).pmsUiExport.serialize(document.body);
      return [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('tspan')].map((t) => t.textContent ?? '');
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^0123.*\u2026$/);
    expect(lines[0]!.length).toBeLessThan(21);
    await page.close();
  });
  it('keeps an inline svg\'s gradients and a gradient stroke\'s width and ends', async () => {
    const page = await browser!.newPage({ viewport: { width: 200, height: 100 } });
    await page.setContent(`<body style="margin:0"><svg width="100" height="60" viewBox="0 0 100 60">
      <defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#336699" stop-opacity="0.4"/><stop offset="1" stop-color="#336699" stop-opacity="0"/></linearGradient>
      <radialGradient id="glow"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient></defs>
      <path d="M0 60 L0 30 L100 10 L100 60 Z" fill="url(#fade)"/>
      <path d="M0 30 L100 10" fill="none" stroke="url(#glow)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg></body>`);
    await page.addScriptTag({ content: script });
    const svg: string = await page.evaluate(async () => (window as unknown as { pmsUiExport: { serialize(el: Element): Promise<string> } }).pmsUiExport.serialize(document.body));
    expect(svg).toMatch(/<linearGradient [^>]*id="s\d+-fade"/);
    expect(svg).toMatch(/<radialGradient [^>]*id="s\d+-glow"/);
    expect(svg).toMatch(/fill="url\(#s\d+-fade\)"/);
    expect(svg).toMatch(/stroke="url\(#s\d+-glow\)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/);
    await page.close();
  });
});
