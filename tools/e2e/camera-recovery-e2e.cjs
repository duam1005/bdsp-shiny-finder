/**
 * Browser check of the camera lifecycle and the countdown recovery, in Chromium with a fake camera.
 *   node tools/e2e/camera-recovery-e2e.cjs http://localhost:4173/ <out-dir>
 * This is Chromium on Linux, not iPhone Safari: it checks the app's own logic (states, buttons, streams, alarms),
 * not Safari's camera behaviour.
 */
const { chromium } = require('playwright');
const { finishIntro, goStep, goExtra } = require('./helpers.cjs');
const fs = require('fs');

const [url, out = '.'] = process.argv.slice(2);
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
async function confirmDialog(p) {
  const text = await p.locator('.modal').innerText();
  await p.click('.modal .row button:last-child');
  return text;
}

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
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
