/**
 * End-to-end test with a synthetic camera feed (Chromium fake capture device), driving the
 * beginner flow of the 5-step UI exactly as a user would:
 *   onboarding → 1 준비 → 2 눈 분석 (auto seed) → 3 다시 찾기 (auto target + plan) → 4 카운트다운
 * usage: node fake-camera-e2e.cjs <url> <fake.y4m> <truth.json> <outdir>
 * The fake feed has ONE blinking character, so the "other characters" count is set to 0 first.
 * It proves the software pipeline on a feed whose true RNG state is known — NOT Switch timing.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const { finishIntro, goStep, goExtra, openFold } = require('./helpers.cjs');
const [url, y4m, truthPath, out] = process.argv.slice(2);
const truth = JSON.parse(fs.readFileSync(truthPath, 'utf8'));

function xs(s) { let t = (s[0] ^ (s[0] << 11)) >>> 0; t = (t ^ (t >>> 8)) >>> 0; t = (t ^ s[3] ^ (s[3] >>> 19)) >>> 0; return [s[1], s[2], s[3], t]; }
function findInTruth(hex) {
  const want = hex.trim().split(/\s+/).map((h) => parseInt(h, 16) >>> 0).join(',');
  let s = truth.state.slice();
  for (let i = 0; i < 4000; i++) { if (s.join(',') === want) return i; s = xs(s); }
  return -1;
}
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function drawBoxAndSave(p, tag) {
  await p.waitForFunction(() => document.querySelector('video')?.videoWidth > 0, null, { timeout: 15000 });
  await p.locator('.overlay').scrollIntoViewIfNeeded();
  const box = await p.locator('.overlay').boundingBox();
  await p.mouse.move(box.x + box.width * 0.28, box.y + box.height * 0.28);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.72, { steps: 5 });
  await p.mouse.up();
  for (let i = 0; i < 10; i++) {
    await p.click('.eyesetup button:has-text("기준 이미지")');
    await p.waitForTimeout(1500);
    const sc = parseFloat(await p.$eval('.scoreline b', (e) => e.textContent));
    log(tag, 'template try', i, 'live score', sc);
    if (sc > 0.95) break;
  }
}

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`, '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, permissions: ['camera'] });
  const p = await ctx.newPage();
  const errors = [];
  const alertsSeen = new Set();
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(url);
  await finishIntro(p, { walk: true, shots: out });
  log('onboarding done; step shown:', await p.locator('.stepnow').innerText());

  // 1 준비
  for (const cb of await p.locator('.checklist input[type=checkbox]').all()) await cb.check();
  await p.click('.preset button');
  await p.screenshot({ path: out + '/ui-step1.png', fullPage: true });
  log('prep:', (await p.locator('.actionbox .ab-ok').innerText()).replace(/\n/g, ' | '));

  // the fake feed has a single character → other characters = 0
  await goExtra(p, '설정');
  await openFold(p, '고급: 지연값');
  await p.locator('label:has-text("다른 캐릭터 수") input').fill('0');

  // 2 눈 분석
  await goStep(p, '눈 분석');
  await p.click('.eyesetup button:has-text("카메라 켜기")');
  await drawBoxAndSave(p, 'room');
  await p.screenshot({ path: out + '/ui-step2-ready.png', fullPage: true });
  await p.click('button:has-text("깜빡임 측정 시작")');
  log('seed capture started');
  let ticks = 0;
  const poll = setInterval(async () => {
    for (const t of await p.locator('.alerts .alert b').allInnerTexts().catch(() => [])) alertsSeen.add(t);
    if (++ticks % 15 === 0) {
      const st = await p.evaluate(() => ({
        progress: document.querySelector('.progress')?.textContent,
        warn: [...document.querySelectorAll('.progressbox .warn-text, .alert')].map((e) => e.textContent).join(' / '),
        eye: document.querySelector('.eyestate')?.textContent,
      })).catch((e) => String(e));
      log('status', JSON.stringify(st));
    }
  }, 2000);
  await p.waitForSelector('text=시드를 찾았습니다', { timeout: 900000 });
  log('seed found automatically; blinks:', await p.locator('.progress b').first().innerText());
  const seedHex = await p.$eval('.big-mono', (e) => e.textContent);
  const at = findInTruth(seedHex);
  log('recovered seed', seedHex, '→ position in true stream:', at, at >= 0 ? 'MATCH' : 'NO MATCH');
  await p.screenshot({ path: out + '/ui-step2-seed.png', fullPage: true });

  // 3 장면 이동 / 다시 찾기
  await p.click('button:has-text("다음: 3단계")');
  log('step shown:', await p.locator('.stepnow').innerText());
  await drawBoxAndSave(p, 'lake');
  await p.click('button:has-text("다시 찾기 측정 시작")');
  await p.waitForSelector('button:has-text("카운트다운 시작")', { timeout: 600000 });
  clearInterval(poll);
  const reident = await p.locator('.alert.ok, .alert.bad').first().innerText();
  const target = await p.locator('.target-line').innerText();
  log('reident:', reident.replace(/\n/g, ' '), '| target:', target);
  await p.screenshot({ path: out + '/ui-step3.png', fullPage: true });

  // 4 카운트다운
  await p.click('button:has-text("카운트다운 시작")');
  await p.waitForTimeout(800);
  const tl = await p.locator('.timeline').innerText();
  log('countdown:', tl.replace(/\n/g, ' | ').slice(0, 200));
  log('countdown top:', (await p.locator('.cd-top').innerText()).replace(/\n/g, ' | '));
  log('countdown scene:', (await p.locator('.timing-scene').first().innerText()).replace(/\n/g, ' | ').slice(0, 300));
  await p.screenshot({ path: out + '/ui-step4.png', fullPage: false });

  // help sheet + extra pages
  await p.click('.helpbtn');
  await p.screenshot({ path: out + '/ui-help.png' });
  await p.click('.sheet button:has-text("알겠어요")');
  await goExtra(p, '깜빡임 구분법');
  await p.screenshot({ path: out + '/ui-blinkhelp.png', fullPage: true });
  await goExtra(p, 'A 버튼 타이밍');
  await p.screenshot({ path: out + '/ui-abutton.png', fullPage: true });
  const banner = await p.locator('.plan-banner').innerText().catch(() => '(no banner)');
  log('countdown banner on other page:', banner);

  // 5 결과 입력 (answers only — no calibration is applied)
  await goStep(p, '결과 입력');
  await p.click('.qcard button:has-text("아니요")');
  await p.selectOption('.qcard select[aria-label="성격"]', { index: 5 });
  await p.waitForTimeout(500);
  log('result verdict:', (await p.locator('.verdict h3').innerText().catch(() => '(none)')));
  await p.screenshot({ path: out + '/ui-step5.png', fullPage: true });

  log('alerts seen during capture:', JSON.stringify([...alertsSeen]));
  log('page errors:', JSON.stringify(errors));
  fs.writeFileSync(out + '/e2e-result.json', JSON.stringify({ seedHex, positionInTruth: at, target, reident, alertsSeen: [...alertsSeen], errors }, null, 1));
  await b.close();
  process.exit(at >= 0 && errors.length === 0 ? 0 : 1);
})().catch((e) => { console.error('E2E FAILED', e); process.exit(1); });
