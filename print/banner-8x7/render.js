// Renders banner.html.  node render.js <scale> <out.png> [layer]
// scale 10 → 9600 x 8400 px (8 ft x 7 ft at 100 DPI).  With a layer id, only that layer, transparent.
// Very large renders are captured in horizontal strips and stitched: one huge screenshot leaves the lower part unpainted.
const { chromium } = require('playwright');
const path = require('path'); const fs = require('fs'); const { execFileSync } = require('child_process');
(async () => {
  const [scale = '1', out = 'preview.png', layer] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 840 }, deviceScaleFactor: Number(scale) });
  const url = 'file://' + path.join(__dirname, 'banner.html') + (layer ? '?only=' + layer : '');
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => window.READY);
  await page.waitForTimeout(300);
  const STRIP = 120, parts = [];                                // 120 CSS px per strip (1800 px tall at 15x)
  for (let y = 0; y < 840; y += STRIP) {
    const f = out + '.part' + parts.length + '.png';
    await page.screenshot({ path: f, omitBackground: !!layer, timeout: 300000, clip: { x: 0, y, width: 960, height: Math.min(STRIP, 840 - y) } });
    parts.push(f);
  }
  await browser.close();
  execFileSync('python3', ['-c', `
import sys; from PIL import Image; Image.MAX_IMAGE_PIXELS=None
ims=[Image.open(p) for p in sys.argv[2:]]; W=ims[0].width; H=sum(i.height for i in ims)
mode='RGBA' if any(i.mode=='RGBA' for i in ims) else 'RGB'; ims=[i.convert(mode) for i in ims]
o=Image.new(mode,(W,H),(0,0,0,0) if mode=='RGBA' else (255,255,255)); y=0
for i in ims: o.paste(i,(0,y)); y+=i.height
o.save(sys.argv[1], compress_level=1)`, out, ...parts]);
  parts.forEach(p => fs.unlinkSync(p));
})();
