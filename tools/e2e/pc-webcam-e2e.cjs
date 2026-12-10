/**
 * PC webcam mode in the browser: Windows Chrome and Windows Edge user agents, with fake Camo / Iriun / OBS / laptop
 * cameras (canvas streams named like the real Windows devices).
 *   node tools/e2e/pc-webcam-e2e.cjs http://localhost:4173/ <out-dir>
 *
 * The fake devices:
 *   Camo               moving picture that also "films" the page: white when the page flashed white 100 ms ago
 *   OBS Virtual Camera same, 200 ms behind
 *   Iriun Webcam       frames keep coming but the picture never changes (phone app closed)
 *   Integrated Camera  the laptop's own webcam
 * This runs Chromium on Linux with a Windows user agent: it checks the app (device menu, forced device, still
 * picture, zoom, delay test, compatibility page), not the real Windows drivers of these programs.
 */
const { chromium } = require('playwright');
const { finishIntro, goStep, goExtra } = require('./helpers.cjs');

const [url, out = '.'] = process.argv.slice(2);
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};

const UAS = {
  'Windows Chrome': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Windows Edge': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70',
};

const INIT = () => {
  const DEV = [
    { deviceId: 'int', label: 'Integrated Camera (04f2:b6dd)', delay: 0, kind: 'noise' },
    { deviceId: 'obs', label: 'OBS Virtual Camera', delay: 200, kind: 'screen' },
    { deviceId: 'iri', label: 'Iriun Webcam', delay: 0, kind: 'still' },
    { deviceId: 'camo', label: 'Camo', delay: 100, kind: 'screen' },
  ];
  window.__hide = [];
  window.__opened = [];
  window.__tracks = [];
  // what the page shows, per animation frame (the "monitor" the phone films)
  const shown = [];
  const rec = (t) => {
    shown.push([t, !!document.querySelector('.flashtest.white')]);
    while (shown.length > 400) shown.shift();
    requestAnimationFrame(rec);
  };
  requestAnimationFrame(rec);
  const whiteAt = (t) => {
    let w = false;
    for (const [ts, v] of shown) if (ts <= t) w = v;
    return w;
  };
  const md = navigator.mediaDevices;
  md.enumerateDevices = async () => DEV.filter((d) => !window.__hide.includes(d.deviceId))
    .map((d) => ({ deviceId: d.deviceId, label: d.label, kind: 'videoinput', groupId: d.deviceId, toJSON() { return this; } }));
  md.getUserMedia = async (c) => {
    const v = c.video || {};
    const id = (v.deviceId && (v.deviceId.exact || v.deviceId)) || 'int';
    const d = DEV.find((x) => x.deviceId === id && !window.__hide.includes(x.deviceId));
    if (!d) throw new DOMException('no such device', 'OverconstrainedError');
    const cv = document.createElement('canvas');
    cv.width = 1280;
    cv.height = 720;
    const g = cv.getContext('2d');
    let n = 0;
    const draw = (t) => {
      n++;
      if (d.kind === 'still') {
        g.fillStyle = '#334';
        g.fillRect(0, 0, 1280, 720);
        g.fillStyle = '#fff';
        g.font = '48px sans-serif';
        g.fillText('Waiting for phone…', 400, 360);
      } else {
        const white = d.kind === 'screen' && whiteAt(t - d.delay);
        g.fillStyle = white ? '#f0f0f0' : '#202020';
        g.fillRect(0, 0, 1280, 720);
        // something that always moves (sensor noise / the game) — a small patch only
        g.fillStyle = `rgb(${(n * 37) % 255},${(n * 11) % 255},90)`;
        g.fillRect((n * 7) % 1200, 20, 60, 30);
        g.fillStyle = '#c33';
        g.fillRect(600, 330, 80, 60); // "eye"
      }
      if (!stream.getVideoTracks()[0] || stream.getVideoTracks()[0].readyState === 'live') requestAnimationFrame(draw);
    };
    const stream = cv.captureStream(30);
    requestAnimationFrame(draw);
    const tr = stream.getVideoTracks()[0];
    Object.defineProperty(tr, 'label', { get: () => d.label });
    const gs = tr.getSettings.bind(tr);
    tr.getSettings = () => ({ ...gs(), deviceId: d.deviceId, width: 1280, height: 720, frameRate: 30 });
    window.__opened.push(id);
    window.__tracks.push(tr);
    return stream;
  };
  window.__liveTracks = () => window.__tracks.filter((t) => t.readyState === 'live').length;
};

const waitStatus = (p, s, timeout = 15000) => p.waitForSelector(`.camstatus[data-status="${s}"]`, { timeout });
const srcNow = (p) => p.locator('.src-now').innerText();

async function run(b, name, ua) {
  const tag = `[${name}]`;
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, userAgent: ua, permissions: ['camera'] });
  await ctx.addInitScript(INIT);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(url);
  await finishIntro(p);

  // compatibility page
  await goExtra(p, 'PC 웹캠');
  await p.waitForSelector('.compat li');
  const browserItem = await p.locator('.compat li[data-check="browser"]').innerText();
  check(`${tag} 호환성 점검: Windows ${name.split(' ')[1]} 인식`, browserItem.includes('Windows') && browserItem.includes(name.split(' ')[1]), browserItem);
  const fails = await p.locator('.compat li[data-status="fail"]').allInnerTexts();
  check(`${tag} 호환성 점검: 실패 항목 없음`, fails.length === 0, fails.join(' / '));
  await p.screenshot({ path: `${out}/pc-${name.replace(' ', '-')}-compat.png`, fullPage: true });

  // camera on: automatic choice = Camo (not the laptop webcam)
  await goStep(p, '눈 분석');
  await p.click('.camstatus button:has-text("카메라 켜기")');
  await waitStatus(p, 'live');
  await p.waitForTimeout(3500);
  check(`${tag} 자동 선택: 노트북 웹캠 대신 Camo`, (await srcNow(p)).includes('Camo') && (await srcNow(p)).includes('자동'), await srcNow(p));
  const health = await p.locator('.framehealth').innerText();
  const fps = Number((health.match(/실제 FPS\s*([\d.]+)/) || [])[1]);
  check(`${tag} 실제 입력 해상도·FPS 표시`, health.includes('1280×720') && fps > 15 && fps < 40, health.replace(/\n/g, ' '));
  check(`${tag} 프레임 누락·영상 멈춤 표시`, /프레임 누락/.test(health) && /영상 멈춤\s*없음/.test(health));

  // device menu lists the virtual cameras
  const opts = await p.locator('.sourcepicker select option').allInnerTexts();
  check(`${tag} 입력 장치 메뉴: Camo·Iriun·OBS·내장 웹캠`, ['Camo', 'Iriun Webcam', 'OBS Virtual Camera', 'Integrated Camera'].every((l) => opts.some((o) => o.includes(l))), opts.join(' | '));

  // force OBS
  await p.selectOption('.sourcepicker select', 'obs');
  await waitStatus(p, 'live');
  await p.waitForTimeout(1500);
  check(`${tag} OBS 강제 지정`, (await srcNow(p)).includes('OBS') && (await srcNow(p)).includes('직접 지정'), await srcNow(p));
  check(`${tag} 장치 전환 후 스트림 1개만`, (await p.evaluate(() => window.__liveTracks())) === 1);

  // survives a reload
  await p.reload();
  await finishIntro(p);
  await goStep(p, '눈 분석');
  await p.click('.camstatus button:has-text("카메라 켜기")');
  await waitStatus(p, 'live');
  check(`${tag} 새로고침 뒤에도 OBS 유지`, (await p.evaluate(() => window.__opened)).every((x) => x === 'obs'), JSON.stringify(await p.evaluate(() => window.__opened)));

  // Iriun with the phone app closed: frames come, picture never changes → still-picture warning
  await p.selectOption('.sourcepicker select', 'iri');
  await waitStatus(p, 'live');
  const still = await p.waitForSelector('[data-still]', { timeout: 9000 }).then(() => true, () => false);
  const h2 = await p.locator('.framehealth').innerText();
  check(`${tag} 정지 화면 감지 (Iriun 연결 끊김)`, still && /영상 멈춤\s*정지 화면/.test(h2), h2.replace(/\n/g, ' '));
  check(`${tag} 정지 화면에서 재연결 반복 없음`, (await p.locator('.camstatus').getAttribute('data-status')) === 'live');
  await p.screenshot({ path: `${out}/pc-${name.replace(' ', '-')}-still.png` });

  // forced device disappears → clear error, no silent switch to another camera
  await p.evaluate(() => { window.__hide = ['iri']; window.__opened = []; });
  await p.click('.camstatus button:has-text("카메라 다시 연결")');
  await waitStatus(p, 'failed');
  const err = await p.locator('.camstatus .error').first().innerText();
  check(`${tag} 지정 장치가 사라지면 다른 카메라로 바꾸지 않고 안내`, err.includes('Iriun') && (await p.evaluate(() => window.__liveTracks())) === 0 && (await p.evaluate(() => window.__opened.length)) === 0, err.slice(0, 80));
  const missingOpt = await p.locator('.sourcepicker select option:has-text("연결 안 됨")').count();
  check(`${tag} 메뉴에 ‘(연결 안 됨)’ 표시`, missingOpt === 1);

  // release the force → automatic (Camo)
  await p.click('.sourcepicker button:has-text("강제 지정 해제")');
  await waitStatus(p, 'live');
  await p.waitForTimeout(1000);
  check(`${tag} 강제 지정 해제 → 자동 선택(Camo)`, (await srcNow(p)).includes('Camo') && (await srcNow(p)).includes('자동'), await srcNow(p));
  await p.evaluate(() => { window.__hide = []; });

  // preview zoom + drawing the eye box while zoomed
  await p.click('.zoombar button[aria-label="확대"]');
  await p.click('.zoombar button[aria-label="확대"]');
  const tf = await p.locator('.camstage').evaluate((e) => e.style.transform);
  check(`${tag} 미리보기 2× 확대`, tf.includes('scale(2)'), tf);
  const box = await p.locator('.camwrap').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await p.mouse.move(cx - 40, cy - 20);
  await p.mouse.down();
  await p.mouse.move(cx + 40, cy + 20, { steps: 5 });
  await p.mouse.up();
  const roi = await p.locator('.roi').boundingBox();
  const okRoi = roi && Math.abs(roi.x - (cx - 40)) < 4 && Math.abs(roi.y - (cy - 20)) < 4 && Math.abs(roi.width - 80) < 6 && Math.abs(roi.height - 40) < 6;
  check(`${tag} 확대 상태에서 그린 눈 네모가 정확한 위치`, !!okRoi, JSON.stringify(roi));
  // the stored box is in full-picture coordinates: back at 1× it is half the size
  await p.click('.zoombar button:has-text("1×")');
  const roi1 = await p.locator('.roi').boundingBox();
  check(`${tag} 1×로 돌아가면 네모가 원본 좌표로 유지`, roi1 && Math.abs(roi1.width - 40) < 4 && Math.abs(roi1.height - 20) < 4, JSON.stringify(roi1));
  await p.screenshot({ path: `${out}/pc-${name.replace(' ', '-')}-eye.png`, fullPage: true });

  // wide layout
  await p.click('.zoombar button:has-text("넓은 화면")');
  const appW = await p.locator('.app').evaluate((e) => e.getBoundingClientRect().width);
  check(`${tag} 넓은 화면`, appW > 1000, `${Math.round(appW)}px`);

  // manual delay ± (per source)
  const inp = p.locator('.latency input[type="number"]');
  const before = Number(await inp.inputValue());
  await p.click('.lat-row button:has-text("+10")');
  await p.click('.lat-row button:has-text("+1")');
  const after = Number(await inp.inputValue());
  check(`${tag} 영상 지연 수동 보정 (+11ms)`, after === before + 11 && /Camo.*전용/.test(await p.locator('.lat-head').innerText()), `${before} → ${after}`);

  // screen-flash delay test against the fake Camo (100 ms behind the page)
  await p.click('.latency button:has-text("화면 깜빡임")');
  await p.click('.modal button:has-text("측정 시작")');
  await p.waitForSelector('.modal button:has-text("다시 측정")', { timeout: 30000 });
  const resText = await p.locator('.modal').innerText();
  const ms = Number((resText.match(/측정된 지연\s*(\d+)\s*ms/) || [])[1]);
  check(`${tag} 화면 깜빡임 지연 측정 ≈ 100ms (+ 브라우저 표시·캡처 1~3프레임)`, ms >= 80 && ms <= 200, `${ms}ms · ` + (resText.split('\n').find((l) => l.includes('측정된')) || resText.slice(0, 120)));
  await p.screenshot({ path: `${out}/pc-${name.replace(' ', '-')}-latency.png` });
  if (ms) {
    await p.click('.modal button:has-text("적용")');
    check(`${tag} 측정값 적용`, Number(await inp.inputValue()) === ms);
  } else {
    await p.click('.modal button:has-text("닫기")');
  }

  // OBS has its own delay value, Camo keeps its own
  await p.selectOption('.sourcepicker select', 'obs');
  await waitStatus(p, 'live');
  await p.waitForTimeout(500);
  const obsHead = await p.locator('.lat-head').innerText();
  check(`${tag} 입력 장치별 지연값 분리 (OBS는 일반 값)`, obsHead.includes('일반 값'), obsHead);

  check(`${tag} 페이지 오류 없음`, errors.length === 0, errors.join(' / '));
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  for (const [name, ua] of Object.entries(UAS)) await run(b, name, ua);
  await b.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  require('fs').writeFileSync(`${out}/pc-webcam-e2e.json`, JSON.stringify(results, null, 2));
  process.exit(failed.length ? 1 : 0);
})();
