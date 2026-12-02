// node render.js frames|stills <outdir> [t1,t2,...]   — renders promo.html frame by frame
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const [mode='stills', out='frames', list=''] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage({ viewport:{width:1080,height:1920} });
  await p.goto('file://' + path.join(__dirname,'promo.html'), { waitUntil:'networkidle' });
  const clips = {}; for (const k of ['rain','ceil','sky']) { const d = path.join(__dirname,'clips',k); clips[k] = fs.existsSync(d) ? fs.readdirSync(d).filter(f=>f.endsWith('.jpg')).length : 0; }
  await p.evaluate(c => window.setClips(c), clips);
  const DUR = await p.evaluate(() => window.DUR), FPS = 30;
  const times = mode === 'frames' ? [...Array(Math.round(DUR*FPS)).keys()].map(i => i/FPS) : list.split(',').map(Number);
  for (let i = Number(process.env.START||0); i < times.length; i++) {
    await p.evaluate(t => window.seek(t), times[i]); await p.evaluate(() => window.whenReady());
    await p.screenshot({ path: path.join(out, (mode==='frames' ? 'f'+String(i).padStart(5,'0') : 't'+times[i]) + '.jpg'), type:'jpeg', quality:93 });
    if (i % 150 === 0) console.log(i, '/', times.length);
  }
  await b.close();
})();
