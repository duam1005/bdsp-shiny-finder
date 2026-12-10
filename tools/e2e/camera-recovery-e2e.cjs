/**
 * Browser check of the camera lifecycle and the countdown recovery, in Chromium with a fake camera.
 *   node tools/e2e/camera-recovery-e2e.cjs http://localhost:4173/ <out-dir> ["iPhone 13 Mini"]
 * The optional third argument is a Playwright device name: its screen size is used (still in Chromium), and
 * extra layout checks look for content wider than the screen, clipped button text and a wrapped countdown.
 * This is Chromium on Linux, not iPhone Safari: it checks the app's own logic (states, buttons, streams, alarms),
 * not Safari's camera behaviour.
 */
const { chromium, devices } = require('playwright');
const { finishIntro, goStep, goExtra } = require('./helpers.cjs');
const fs = require('fs');

const [url, out = '.', deviceName] = process.argv.slice(2);
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};

const INIT = () => {
  window.__gum = 0;
  window.__tracks = [];
  window.__denyNext = 0;
  const md = navigator.mediaDevices;
  const orig = md.getUserMedia.bind(md);
  md.getUserMedia = async (c) => {
    window.__gum++;
    if (window.__denyNext > 0) {
      window.__denyNext--;
      throw new DOMException('denied by test', 'NotAllowedError');
    }
    const s = await orig(c);
    s.getTracks().forEach((t) => window.__tracks.push(t));
    return s;
  };
  // iPhone Safari: mediaTime of a camera stream does not advance reliably → simulate it stuck at 0
  window.__constMediaTime = false;
  const rvfc = HTMLVideoElement.prototype.requestVideoFrameCallback;
  if (rvfc) {
    HTMLVideoElement.prototype.requestVideoFrameCallback = function (cb) {
      return rvfc.call(this, (now, meta) => cb(now, window.__constMediaTime ? { ...meta, mediaTime: 0 } : meta));
    };
  }
  window.__liveTracks = () => window.__tracks.filter((t) => t.readyState === 'live').length;
  // beeps that are scheduled and not cancelled
  const pending = new Set();
  window.__pendingBeeps = () => pending.size;
  const start = OscillatorNode.prototype.start;
  const stop = OscillatorNode.prototype.stop;
  OscillatorNode.prototype.start = function (when) {
    pending.add(this);
    this.addEventListener('ended', () => pending.delete(this));
    return start.call(this, when);
  };
  OscillatorNode.prototype.stop = function (when) {
    if (when === undefined) pending.delete(this);
    return stop.call(this, when);
  };
};

async function kvPut(p, key, value) {
  await p.evaluate(([k, v]) => new Promise((res, rej) => {
    const r = indexedDB.open('bdsp-shiny-finder', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('kv');
      r.result.createObjectStore('log', { keyPath: 'id', autoIncrement: true });
    };
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(v, k);
      tx.oncomplete = () => { r.result.close(); res(); };
      tx.onerror = () => rej(tx.error);
    };
  }), [key, value]);
}
async function kvGet(p, key) {
  return p.evaluate((k) => new Promise((res) => {
    const r = indexedDB.open('bdsp-shiny-finder', 1);
    r.onsuccess = () => {
      const g = r.result.transaction('kv').objectStore('kv').get(k);
      g.onsuccess = () => { res(g.result); r.result.close(); };
    };
  }), key);
}
const status = (p) => p.locator('.camstatus').getAttribute('data-status').catch(() => null);
async function waitStatus(p, s, timeout = 15000) {
  await p.waitForSelector(`.camstatus[data-status="${s}"]`, { timeout });
}
/** Things that break on a narrow screen: sideways scroll, boxes past the right edge, clipped button text. */
async function layoutProblems(p) {
  return p.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad = [];
    if (document.documentElement.scrollWidth > vw + 1) bad.push(`가로 스크롤 ${document.documentElement.scrollWidth}>${vw}`);
    const name = (e) => (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : e.tagName) + ' "' + (e.innerText || '').trim().slice(0, 20) + '"';
    for (const e of document.querySelectorAll('body *')) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') continue;
      // hidden background camera, and rows that scroll sideways on purpose (top menu)
      if (e.closest('pre, svg, canvas, video, .cam-offscreen')) continue;
      let p = e.parentElement, scrolls = false;
      while (p && p !== document.body) { if (/auto|scroll/.test(getComputedStyle(p).overflowX)) { scrolls = true; break; } p = p.parentElement; }
      if (scrolls) continue;
      if (r.right > vw + 1) bad.push('화면 밖 ' + name(e) + ` right=${Math.round(r.right)}`);
      if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) bad.push('버튼 글자 잘림 ' + name(e));
    }
    const cd = document.querySelector('.countdown');
    if (cd) {
      const lh = parseFloat(getComputedStyle(cd).fontSize) * 1.6;
      if (cd.getBoundingClientRect().height > lh) bad.push('카운트다운 줄바꿈');
    }
    return [...new Set(bad)].slice(0, 8);
  });
}
const layoutChecks = [];
async function layout(p, label) {
  if (!deviceName) return;
  const bad = await layoutProblems(p);
  layoutChecks.push(label);
  check(`[${deviceName}] ${label}: 화면 넘침·잘림 없음`, bad.length === 0, bad.join(' / '));
  await p.screenshot({ path: `${out}/mini-${layoutChecks.length}.png`, fullPage: true });
}

async function confirmDialog(p) {
  if (deviceName && !layoutChecks.includes('확인 창')) await layout(p, '확인 창');
  const text = await p.locator('.modal').innerText();
  await p.click('.modal .row button:last-child');
  return text;
}

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  // iPhone flow: an iPhone user agent, so the app shows the iPhone texts (the PC mode has its own check:
  // pc-webcam-e2e.cjs)
  let view = { viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' };
  if (deviceName) {
    if (!devices[deviceName]) throw new Error('unknown device ' + deviceName);
    const { defaultBrowserType, ...d } = devices[deviceName];
    view = d;
  }
  const ctx = await b.newContext({ ...view, permissions: ['camera'] });
  await ctx.addInitScript(INIT);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(url);
  await finishIntro(p);

  // ---------------------------------------------------------------- camera: repeated start/stop
  await goStep(p, '눈 분석');
  for (let i = 0; i < 4; i++) {
    await p.click('.camstatus button:has-text("카메라 켜기")');
    await waitStatus(p, 'live');
    await p.click('.camstatus button:has-text("카메라 끄기")');
    await waitStatus(p, 'off');
  }
  check('카메라 반복 실행·종료 4회 후 남은 스트림 0개', (await p.evaluate(() => window.__liveTracks())) === 0, `getUserMedia ${await p.evaluate(() => window.__gum)}회`);

  // double tap on start
  const before = await p.evaluate(() => window.__gum);
  await p.evaluate(() => {
    const btn = [...document.querySelectorAll('.camstatus button')].find((x) => x.textContent.includes('카메라 켜기'));
    btn.click();
    btn.click();
  });
  await waitStatus(p, 'live');
  await p.waitForTimeout(500);
  check('카메라 켜기 중복 입력 → 스트림 1개', (await p.evaluate(() => window.__liveTracks())) === 1, `요청 ${(await p.evaluate(() => window.__gum)) - before}회`);
  const info = await p.locator('.camstatus .cs-head').innerText();
  check('실행 중 해상도·실제 FPS 표시', /\d+×\d+ · 실제/.test(info), info.replace(/\n/g, ' '));
  await p.screenshot({ path: out + '/cam-live.png' });
  await layout(p, '눈 분석 · 카메라 실행 중');

  // ---------------------------------------------------------------- reconnect while live (old stream must be closed)
  await p.click('.camstatus button:has-text("카메라 다시 연결")');
  await waitStatus(p, 'live');
  await p.waitForTimeout(300);
  check('카메라 다시 연결 → 이전 스트림 종료, 1개만 실행', (await p.evaluate(() => window.__liveTracks())) === 1);

  // ---------------------------------------------------------------- disconnect → automatic reconnect
  const gumBefore = await p.evaluate(() => window.__gum);
  await p.evaluate(() => window.__tracks.filter((t) => t.readyState === 'live').forEach((t) => t.stop()));
  await p.waitForFunction((n) => window.__gum > n && window.__liveTracks() === 1, gumBefore, { timeout: 12000 }).catch(() => {});
  await waitStatus(p, 'live', 12000).catch(() => {});
  check('카메라 끊김(영상 정지) → 자동 재연결', (await status(p)) === 'live' && (await p.evaluate(() => window.__liveTracks())) === 1, `status=${await status(p)}`);

  // ---------------------------------------------------------------- navigate away and back while the camera runs
  await goExtra(p, '설정');
  await p.waitForTimeout(1500);
  await goStep(p, '눈 분석');
  const t0 = await p.evaluate(() => document.querySelector('video.camvideo').currentTime);
  await p.waitForTimeout(1000);
  const t1 = await p.evaluate(() => document.querySelector('video.camvideo').currentTime);
  check('화면 이동 후 돌아와도 영상이 계속 나옴', (await status(p)) === 'live' && t1 > t0, `currentTime ${t0.toFixed(2)}→${t1.toFixed(2)}`);

  // ---------------------------------------------------------------- iPhone: mediaTime stuck → must not reset in a loop
  {
    const g0 = await p.evaluate(() => window.__gum);
    await p.evaluate(() => (window.__constMediaTime = true));
    await p.waitForTimeout(9000);
    const st = await status(p);
    const g1 = await p.evaluate(() => window.__gum);
    await p.evaluate(() => (window.__constMediaTime = false));
    check('iPhone 재현: 프레임 시각(mediaTime)이 0에 고정돼도 카메라가 혼자 다시 시작하지 않음', st === 'live' && g1 === g0, `status=${st} 새 연결 ${g1 - g0}회 (9초)`);
  }
  // ---------------------------------------------------------------- iPhone: video paused while scrolled away → resume, no new camera
  {
    const g0 = await p.evaluate(() => window.__gum);
    await p.evaluate(() => {
      document.body.style.paddingBottom = '3000px';
      window.scrollTo(0, document.body.scrollHeight);
      document.querySelector('video.camvideo').pause();
    });
    await p.waitForTimeout(7000);
    const st = await status(p);
    const why = await p.locator('.camstatus [data-stall]').getAttribute('data-stall').catch(() => null);
    await p.evaluate(() => {
      document.body.style.paddingBottom = '';
      document.querySelector('video.camvideo').scrollIntoView({ block: 'center' });
    });
    await waitStatus(p, 'live', 10000).catch(() => {});
    const back = await status(p);
    const g1 = await p.evaluate(() => window.__gum);
    check('iPhone 재현: 화면 밖에서 영상이 일시정지 → 카메라 재시작 없이 원인 표시 후 다시 재생', st === 'stalled' && why === 'hidden' && back === 'live' && g1 === g0, `멈춤 중=${st}/${why} 복귀 후=${back} 새 연결 ${g1 - g0}회`);
  }

  // ---------------------------------------------------------------- permission denied → recover without reload
  await p.click('.camstatus button:has-text("카메라 끄기")');
  await waitStatus(p, 'off');
  await p.evaluate(() => (window.__denyNext = 1));
  await p.click('.camstatus button:has-text("카메라 켜기")');
  await waitStatus(p, 'failed');
  const msg = await p.locator('.camstatus .error').innerText();
  await p.click('.camstatus button:has-text("카메라 다시 연결")');
  await waitStatus(p, 'live');
  check('권한 거부 → 안내 → 새로고침 없이 다시 연결', msg.includes('권한이 거부'), msg);

  // ---------------------------------------------------------------- camera reset / settings reset ask first
  await p.click('.camstatus button:has-text("카메라 초기화")');
  const camText = await confirmDialog(p);
  await waitStatus(p, 'live');
  check('카메라 초기화: 삭제/유지 설명 후 다시 시작', camText.includes('삭제되는 것') && camText.includes('유지되는 것'));
  await p.click('.camstatus button:has-text("카메라 끄기")');

  // ---------------------------------------------------------------- countdown recovery with a seeded session
  const now = Date.now();
  const S = [0x5a2b9c1d, 0x0f3e7a61, 0x9b8c7d6e, 0x12345679];
  await kvPut(p, 'settings', {
    onboardingDone: true, mode: 'beginner', sound: true, flash: true,
    eyes: { room: { roi: { x: 0.4, y: 0.4, w: 0.1, h: 0.1 }, template: null, threshold: 0.77 }, lake: { roi: { x: 0.5, y: 0.3, w: 0.1, h: 0.1 }, template: null, threshold: 0.66 } },
    camera: { fps: 'auto', lock: true, deviceId: 'cam-x', lockBroken: false, fpsCap: 30 },
    timeline: { advanceDelay2: 47 },
  });
  await kvPut(p, 'session', {
    seed: { state: S, source: 'typed', time: now - 60000, validatedBlinks: 0, correction: null },
    anchor: { anchor: { state: S, counter: 1000, tickTime0: now - 2000 }, npc: 1, source: 'lake', matches: 1, time: now - 2000 },
    target: null, plan: null, calibrations: [{ time: 1, target: 1, hit: 2, offset: 1 }], outcomes: [],
  });
  await p.reload();
  await goStep(p, '카운트다운');
  await p.click('button:has-text("새로운 이로치 목표 검색")');
  await p.waitForSelector('.cd-which', { timeout: 60000 });
  const top = await p.locator('.cd-top').innerText();
  check('카운트다운 상단: 단계·1차 A·동기화 상태', top.includes('4 / 5 단계') && top.includes('1차 A') && top.includes('동기화'), top.replace(/\n/g, ' | '));

  // duplicate arming
  await p.click('button:has-text("알림 켜기 (꼭")');
  await p.click('.timeline button:has-text("알림 다시 켜기")');
  await p.click('.timeline button:has-text("알림 다시 켜기")');
  const beeps = await p.evaluate(() => window.__pendingBeeps());
  check('알림 여러 번 켜도 예약 알림은 1세트(2번 × 4음 = 8)', beeps === 8, `pending=${beeps}`);
  await p.screenshot({ path: out + '/countdown.png', fullPage: true });
  await layout(p, '카운트다운');
  if (deviceName) {
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(200);
    const vis = await p.evaluate(() => {
      const r = document.querySelector('.cd-bottom').getBoundingClientRect();
      const cd = document.querySelector('.countdown')?.getBoundingClientRect();
      return { barOnScreen: r.top >= 0 && r.bottom <= innerHeight + 1, countdownOnScreen: !!cd && cd.bottom <= r.top, h: innerHeight, bar: Math.round(r.height) };
    });
    await p.screenshot({ path: out + '/mini-countdown-first-screen.png' });
    check(`[${deviceName}] 첫 화면에서 ms 카운트다운과 아래 4개 버튼이 함께 보임`, vis.barOnScreen && vis.countdownOnScreen, JSON.stringify(vis));
  }

  // stop → no beeps
  await p.click('.cd-bottom button:has-text("타이머 중지")');
  await p.waitForTimeout(200);
  const afterStop = await p.evaluate(() => window.__pendingBeeps());
  check('타이머 중지 → 예약 알림 0, 화면 중지 표시', afterStop === 0 && (await p.locator('.cd-which').innerText()).includes('중지'), `pending=${afterStop}`);

  // recalc before the 1st A → same target, new plan from the current time
  const targetBefore = (await p.locator('.countdown-page details').last().innerText().catch(() => '')).match(/목표 (\d+)/)?.[1];
  await p.click('.cd-bottom button:has-text("타이밍 다시 계산")');
  await p.waitForSelector('.cd-bottom ~ p[role="status"]', { timeout: 30000 });
  const rmsg = await p.locator('.cd-bottom ~ p[role="status"]').innerText();
  const plan1 = (await kvGet(p, 'session')).plan;
  check('1차 A 전 타이밍 다시 계산 → 같은 목표, 지금 기준 새 시각', /같은 목표|새 목표/.test(rmsg) && plan1 && !plan1.stoppedAt && plan1.plan.press1Time > Date.now() + 25000, rmsg);
  await p.click('button:has-text("알림 켜기 (꼭")');
  check('다시 계산 후 알림 다시 켜기 → 8', (await p.evaluate(() => window.__pendingBeeps())) === 8);

  // timer reset → plan cleared, old beeps cancelled, target kept
  await p.click('.cd-more button:has-text("타이머 초기화")');
  const tr = await confirmDialog(p);
  await p.waitForTimeout(300);
  const s2 = await kvGet(p, 'session');
  check('타이머 초기화 → 이전 알림 0, 목표 유지, 삭제/유지 안내', (await p.evaluate(() => window.__pendingBeeps())) === 0 && s2.plan === null && !!s2.target && tr.includes('유지되는 것'), `target=${s2.target?.advances} before=${targetBefore}`);

  // mistake wizard B and C
  await p.click('.cd-bottom button:has-text("타이밍 다시 계산")');
  await p.waitForTimeout(1500);
  await p.click('button:has-text("알림 켜기 (꼭")');
  await p.click('.cd-bottom button:has-text("잘못 눌렀어요")');
  await p.click('.wizard button:has-text("스위치에서 A를 잘못")');
  await p.click('.wizard button:has-text("②")');
  await layout(p, '잘못 눌렀어요 (상황 B)');
  const wb = await p.locator('.wizard').innerText();
  const pendB = await p.evaluate(() => window.__pendingBeeps());
  check('1차 A 이후 잘못 입력(상황 B) → 타이머 중지, 다시 시작 안내', wb.includes('상황 B') && wb.includes('다시 시작') && pendB === 0, `pending=${pendB}`);
  await p.click('.wizard button:has-text("닫기")');
  await p.click('.cd-bottom button:has-text("타이밍 다시 계산")');
  await p.waitForTimeout(1500);
  await p.click('.cd-bottom button:has-text("잘못 눌렀어요")');
  await p.click('.wizard button:has-text("스위치에서 A를 잘못")');
  await p.click('.wizard button:has-text("③")');
  const wc = await p.locator('.wizard').innerText();
  check('2차 A 실패(상황 C) → 검증된 복구 없음, 재시작 안내', wc.includes('상황 C') && wc.includes('검증된 복구 방법이 없'), '');
  await p.click('.wizard button:has-text("닫기")');

  // situation A: app-only mistake, game still on the 1st-A box → recalculated automatically
  await p.click('.cd-bottom button:has-text("잘못 눌렀어요")');
  await p.click('.wizard button:has-text("앱 버튼을 잘못")');
  await p.click('.wizard button:has-text("1차 A 대사 창 그대로")');
  await p.waitForSelector('.wizard .alert', { timeout: 30000 });
  const wa = await p.locator('.wizard').innerText();
  check('앱 버튼만 잘못 누름(상황 A) → 데이터 유지·자동 재계산', wa.includes('상황 A') && /같은 목표|새 목표/.test(wa), '');
  await p.click('.wizard button:has-text("카운트다운으로 돌아가기")');

  // full reset keeps settings
  await p.click('.cd-more button:has-text("전체 난수 분석 초기화")');
  const all = await confirmDialog(p);
  await p.waitForTimeout(500);
  const st = await kvGet(p, 'settings');
  const ss = await kvGet(p, 'session');
  check('전체 초기화 후 설정 유지(눈 영역·카메라·지연값·결과 기록)',
    ss.seed === null && ss.anchor === null && ss.plan === null && st.eyes.room.roi?.x === 0.4 && st.eyes.lake.threshold === 0.66 && st.camera.deviceId === 'cam-x' && st.timeline.advanceDelay2 === 47 && ss.calibrations.length === 1 && all.includes('유지되는 것'),
    JSON.stringify({ roi: st.eyes.room.roi, cam: st.camera.deviceId, d2: st.timeline.advanceDelay2 }));
  check('초기화 뒤 남은 알림 없음', (await p.evaluate(() => window.__pendingBeeps())) === 0);

  // ---------------------------------------------------------------- Korean line + real picture stay with the same screen
  await goExtra(p, 'A 버튼 타이밍');
  const png = out + '/lakebox-test.png';
  fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==', 'base64'));
  const lakeCard = p.locator('.timing-scene[data-step="measure"]');
  await lakeCard.locator('input[type=file]').setInputFiles(png);
  await lakeCard.locator('input[type=text]').fill('테스트용 호수 대사');
  await p.waitForTimeout(500);
  const a1 = p.locator('.timing-scene[data-step="a1"]');
  const a2 = p.locator('.timing-scene[data-step="a2"]');
  const a1Img = await a1.locator('img.ts-photo').count();
  const a1Line = await a1.locator('.scene-line').innerText();
  const a2Img = await a2.locator('img.ts-photo').count();
  const a2Text = await a2.innerText();
  check('같은 화면(측정·1차 A)은 같은 사진·대사, 다른 화면(2차 A)은 미등록 표시', a1Img === 1 && a1Line.includes('테스트용 호수 대사') && a2Img === 0 && a2Text.includes('실제 게임 화면 미등록') && a2Text.includes('미검증'));
  // the same photo for a different screen is refused unless confirmed
  p.once('dialog', (d) => d.dismiss());
  await a2.locator('input[type=file]').setInputFiles(png);
  await p.waitForTimeout(400);
  check('다른 화면에 같은 사진 → 경고 후 저장 안 함', (await a2.locator('img.ts-photo').count()) === 0);
  await p.screenshot({ path: out + '/abutton.png', fullPage: true });
  await layout(p, 'A 버튼 타이밍 (사진 등록 후)');
  await goExtra(p, '설정');
  await layout(p, '설정');

  check('페이지 오류 없음', errors.length === 0, errors.join(' / '));
  fs.writeFileSync(out + '/camera-recovery.json', JSON.stringify(results, null, 1));
  await b.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} PASS`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('CHECK CRASHED', e);
  process.exit(2);
});
