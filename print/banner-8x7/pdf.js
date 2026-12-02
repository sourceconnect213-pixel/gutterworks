// Vector PDF at the real size (96 x 84 in). Text and shapes stay sharp at any zoom.
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const out = process.argv[2] || 'banner.pdf';
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 960, height: 840 } });
  await p.goto('file://' + path.join(__dirname, 'banner.html'), { waitUntil: 'networkidle' });
  await p.evaluate(() => window.READY);
  // the page is 960x840 CSS px; scale 9.6 maps 1 CSS px to 0.1 inch (96 CSS px = 1 in)
  await p.addStyleTag({ content: '@page{ size:96in 84in; margin:0 } html{ zoom:9.6 }' });
  await p.waitForTimeout(300);
  await p.pdf({ path: out, width: '96in', height: '84in', printBackground: true, pageRanges: '1' });
  await b.close();
})();
