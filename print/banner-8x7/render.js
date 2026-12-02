// Renders banner.html.  node render.js <scale> <out.png> [layer]
// scale 10 → 9600 x 8400 px (8 ft x 7 ft at 100 DPI).  With a layer id, only that layer, transparent.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [scale = '1', out = 'preview.png', layer] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 840 }, deviceScaleFactor: Number(scale) });
  const url = 'file://' + path.join(__dirname, 'banner.html') + (layer ? '?only=' + layer : '');
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => window.READY);
  await page.waitForTimeout(300);
  await page.screenshot({ path: out, omitBackground: !!layer, timeout: 300000 });
  if (process.argv.includes('--pdf') || out.endsWith('.pdf')) {}
  await browser.close();
})();
