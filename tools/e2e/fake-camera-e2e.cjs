/**
 * End-to-end test with a synthetic camera feed (Chromium fake capture device).
 * usage: node fake-camera-e2e.cjs <url> <fake.y4m> <truth.json> <outdir>
 * Proves the real pipeline (getUserMedia → ROI → template matching → detector → worker recov →
 * reidentify → timeline) on a feed whose true RNG state is known. It does NOT prove Switch timing.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const [url, y4m, truthPath, out] = process.argv.slice(2);
const truth = JSON.parse(fs.readFileSync(truthPath, 'utf8'));

function xs(s) { let t = (s[0] ^ (s[0] << 11)) >>> 0; t = (t ^ (t >>> 8)) >>> 0; t = (t ^ s[3] ^ (s[3] >>> 19)) >>> 0; return [s[1], s[2], s[3], t]; }
function findInTruth(hex) {
  const want = hex.split(' ').map((h) => parseInt(h, 16) >>> 0).join(',');
  let s = truth.state.slice();
  for (let i = 0; i < 2000; i++) { if (s.join(',') === want) return i; s = xs(s); }
  return -1;
}
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`, '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, permissions: ['camera'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(url);
  await p.click('nav >> text=카메라');
  await p.click('button:has-text("카메라 켜기")');
  await p.waitForFunction(() => document.querySelector('video')?.videoWidth > 0, null, { timeout: 15000 });
  const box = await p.locator('.overlay').boundingBox();
  await p.mouse.move(box.x + box.width * 0.28, box.y + box.height * 0.28);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.72, { steps: 5 });
  await p.mouse.up();
  for (let i = 0; i < 10; i++) {
    await p.click('button:has-text("눈 템플릿 저장")');
    await p.waitForTimeout(1500);
    const sc = parseFloat(await p.locator('.scoreline b').innerText());
    log('template try', i, 'live score', sc);
    if (sc > 0.95) break;
  }
  await p.screenshot({ path: out + '/e2e-camera.png' });
  await p.click('nav >> text=시드');
  await p.click('button:has-text("깜빡임 측정 시작")');
  log('seed capture started');
  await p.waitForFunction(() => document.querySelector('.progress b')?.textContent === '40' && [...document.querySelectorAll('button')].some((x) => x.textContent === '측정 중지') === false, null, { timeout: 900000, polling: 1000 });
  log('40 blinks captured');
  await p.screenshot({ path: out + '/e2e-blinks.png', fullPage: true });
  await p.click('button:has-text("시드 계산")');
  await p.waitForSelector('text=현재 시드', { timeout: 30000 });
  const seedHex = await p.locator('.big-mono').innerText();
  const at = findInTruth(seedHex);
  log('recovered seed', seedHex, '→ position in true stream:', at, at >= 0 ? 'MATCH' : 'NO MATCH');
  await p.screenshot({ path: out + '/e2e-seed.png', fullPage: true });

  // target search
  await p.click('nav >> text=목표');
  await p.click('section button.big:has-text("검색")');
  await p.waitForSelector('.results table', { timeout: 60000 });
  await p.locator('.results button:has-text("선택")').first().click();
  const target = await p.locator('.statusbar .v').nth(2).innerText();
  log('target', target);
  await p.screenshot({ path: out + '/e2e-target.png', fullPage: true });

  // reidentify on the same (npc=0) feed: set npc=0 in the delay settings
  await p.click('nav >> text=타임라인');
  await p.click('summary:has-text("지연값 설정")');
  await p.locator('label:has-text("NPC 수") input').fill('0');
  await p.click('button:has-text("재식별 측정 시작")');
  await p.waitForFunction(() => document.querySelector('.progress b')?.textContent === '8' && ![...document.querySelectorAll('button')].some((x) => x.textContent === '측정 중지'), null, { timeout: 300000, polling: 1000 });
  await p.click('button:has-text("재식별"):not(:has-text("측정"))');
  await p.waitForSelector('text=/성공: 현재 위치 난수|주의: 일치 후보|일치하는 위치가 없습니다/', { timeout: 60000 });
  log('reident:', await p.locator('section .ok-text, section .error').first().innerText());
  await p.click('button:has-text("에 맞춰 계산")');
  await p.waitForTimeout(500);
  const tl = await p.locator('.timeline, section .error').first().innerText().catch(() => 'no timeline');
  log('timeline:', tl.replace(/\n/g, ' | ').slice(0, 300));
  await p.screenshot({ path: out + '/e2e-timeline.png', fullPage: false });
  log('page errors:', JSON.stringify(errors));
  fs.writeFileSync(out + '/e2e-result.json', JSON.stringify({ seedHex, positionInTruth: at, target, errors }, null, 1));
  await b.close();
})().catch((e) => { console.error('E2E FAILED', e); process.exit(1); });
