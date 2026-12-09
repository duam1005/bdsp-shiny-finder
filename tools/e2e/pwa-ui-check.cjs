/**
 * Browser checks (Chromium): starter search through the real UI vs PokeFinder fixtures,
 * camera-permission denial message, insecure-origin message, PWA manifest/icons,
 * service-worker install and offline reload.
 * usage: node pwa-ui-check.cjs <https-or-localhost-url> <insecure-url> <tests/fixtures/pokefinder.json> <outdir>
 */
const { chromium } = require('playwright');
const { finishIntro, goStep, goExtra, openFold, setMode } = require('./helpers.cjs');
const fs = require('fs');
const [url, insecureUrl, pfPath, out] = process.argv.slice(2);
const pf = JSON.parse(fs.readFileSync(pfPath, 'utf8'));
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, detail); };
const hex = (n) => (n >>> 0).toString(16).toUpperCase().padStart(8, '0');

(async () => {
  const b = await chromium.launch({ args: ['--deny-permission-prompts'] });

  // ---- 1. starter search via UI, all three species
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(url);
    await finishIntro(p);
    await setMode(p, 'advanced');
    for (const c of pf.cases.filter((c) => c.kind === 'static' && c.maxAdvances === 60000)) {
      await goStep(p, '눈 분석');
      await openFold(p, '시드 직접 입력');
      await p.fill('input[placeholder^="S0 S1"]', c.state.map(hex).join(' '));
      await p.click('button:has-text("입력한 시드 사용")');
      await goStep(p, '다시 찾기');
      await openFold(p, '목표 직접 고르기');
      const name = { 387: '모부기', 390: '불꽃숭이', 393: '팽도리' }[c.species];
      await p.click(`.fold .seg button:has-text("${name}")`);
      await p.locator('label:has-text("검색 범위") input').fill('60000');
      await p.click('.fold button.big:text-is("검색")');
      await p.waitForSelector('.results table');
      const rows = await p.$$eval('.results tbody tr', (trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent)));
      const from = 220; // UI starts at press-to-generation (100) + 120 lead when no anchor
      const exp = c.results.filter((r) => r.shiny && r.advances >= from && r.advances <= 60000);
      const got = rows.filter((r) => Number(r[0]) <= 60000);
      const NAT = ['노력','외로움','용감','고집','개구쟁이','대담','온순','무사태평','장난꾸러기','촐랑','겁쟁이','성급','성실','명랑','천진난만','조심','의젓','냉정','수줍음','덜렁','차분','얌전','건방','신중','변덕'];
      const same = exp.length === got.length && exp.every((e, i) =>
        Number(got[i][0]) === e.advances && got[i][2] === NAT[e.nature] && got[i][4] === e.ivs.join('/') &&
        got[i][1].includes(e.shiny === 2 ? '◆' : '★') && got[i][3] === (e.gender ? '♀' : '♂'));
      check(`UI 검색 ${name}: PokeFinder 이로치 목록과 일치`, same, `${got.length}건 vs PokeFinder ${exp.length}건`);
    }
    await p.screenshot({ path: out + '/check-search.png' });
    check('UI 검색 중 페이지 오류 없음', errs.length === 0, errs.join(';'));
    await ctx.close();
  }

  // ---- 2. camera permission denied → Korean guidance
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage();
    await p.goto(url);
    await finishIntro(p);
    await goStep(p, '눈 분석');
    await p.click('button:has-text("카메라 켜기")');
    const msg = await p.locator('.camstatus .error').innerText({ timeout: 10000 }).catch(() => '');
    check('카메라 장치 없음 시 한국어 안내', /권한이 거부|카메라를 찾지|카메라를 시작하지/.test(msg), msg);
    await ctx.close();
  }

  // ---- 2b. a camera exists but the user denies permission → NotAllowedError guidance
  {
    // Headless Chromium reports a denied prompt as NotSupportedError; Safari reports NotAllowedError.
    // Reproduce Safari's error exactly so the app's mapping is exercised.
    const b2 = await chromium.launch();
    const ctx = await b2.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('The request is not allowed by the user agent or the platform in the current context.', 'NotAllowedError'));
    });
    const p = await ctx.newPage();
    await p.goto(url);
    await finishIntro(p);
    await goStep(p, '눈 분석');
    await p.click('button:has-text("카메라 켜기")');
    const msg = await p.locator('.camstatus .error').innerText({ timeout: 10000 }).catch(() => '');
    check('카메라 권한 거부(NotAllowedError) 시 설정 안내', msg.includes('권한이 거부') && msg.includes('설정'), msg);
    await b2.close();
  }

  // ---- 3. insecure origin (plain http on a LAN IP) → HTTPS guidance
  if (insecureUrl && insecureUrl !== '-') {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage();
    await p.goto(insecureUrl);
    const secure = await p.evaluate(() => window.isSecureContext);
    await finishIntro(p);
    await goStep(p, '눈 분석');
    await p.click('button:has-text("카메라 켜기")');
    const msg = await p.locator('.camstatus .error').innerText({ timeout: 10000 }).catch(() => '');
    check('비HTTPS 접속 시 HTTPS 안내', !secure && msg.includes('HTTPS'), `isSecureContext=${secure} msg=${msg}`);
    await ctx.close();
  }

  // ---- 4. PWA: manifest, icons, head tags, service worker, offline
  {
    const ctx = await b.newContext();
    const p = await ctx.newPage();
    await p.goto(url);
    await finishIntro(p);
    const head = await p.evaluate(() => ({
      manifest: document.querySelector('link[rel=manifest]')?.getAttribute('href'),
      apple: document.querySelector('link[rel=apple-touch-icon]')?.getAttribute('href'),
      capable: document.querySelector('meta[name=apple-mobile-web-app-capable]')?.getAttribute('content'),
      viewport: document.querySelector('meta[name=viewport]')?.getAttribute('content'),
      lang: document.documentElement.lang,
    }));
    check('HTML: manifest·apple-touch-icon·standalone 메타·viewport-fit', head.manifest && head.apple && head.capable === 'yes' && head.viewport.includes('viewport-fit=cover') && head.lang === 'ko', JSON.stringify(head));
    const m = await (await p.request.get(new URL(head.manifest, url).href)).json();
    const sizes = [];
    for (const ic of m.icons) {
      const r = await p.request.get(new URL(ic.src, url).href);
      const buf = await r.body();
      sizes.push(`${ic.src}:${r.status()}:${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`);
    }
    const okIcons = sizes.every((s) => s.includes(':200:')) && sizes.some((s) => s.includes('192x192')) && sizes.some((s) => s.includes('512x512'));
    check('manifest: standalone·start_url·아이콘 192/512 실제 크기', m.display === 'standalone' && m.start_url === '/' && okIcons, sizes.join(' '));
    const at = await p.request.get(new URL(head.apple, url).href);
    check('apple-touch-icon 180×180', (await at.body()).readUInt32BE(16) === 180);
    await p.waitForFunction(() => navigator.serviceWorker?.controller || navigator.serviceWorker.ready.then(() => true), null, { timeout: 15000 });
    await p.reload();
    await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
    const cached = await p.evaluate(async () => { const k = await caches.keys(); const c = await caches.open(k[0]); return (await c.keys()).map((r) => new URL(r.url).pathname); });
    check('서비스 워커 활성화 + 빌드 자산 프리캐시', cached.some((u) => u.startsWith('/assets/index-')) && cached.some((u) => u.includes('rng.worker')), cached.join(','));
    await ctx.setOffline(true);
    await p.reload();
    const offlineOk = await p.locator('text=BDSP 이로치 도우미').isVisible().catch(() => false);
    // the worker must also load offline: run a search with a typed seed
    await setMode(p, 'advanced');
    await goStep(p, '눈 분석');
    await openFold(p, '시드 직접 입력');
    await p.fill('input[placeholder^="S0 S1"]', '12345678 9ABCDEF0 0FEDCBA9 87654321');
    await p.click('button:has-text("입력한 시드 사용")');
    await goStep(p, '다시 찾기');
    await openFold(p, '목표 직접 고르기');
    await p.click('.fold button.big:text-is("검색")');
    const workerOk = await p.waitForSelector('.results table', { timeout: 15000 }).then(() => true).catch(() => false);
    check('오프라인 새로고침 후 앱·Web Worker 동작', offlineOk && workerOk, `ui=${offlineOk} worker=${workerOk}`);
    await ctx.close();
  }
  await b.close();
  fs.writeFileSync(out + '/pwa-ui-check.json', JSON.stringify(results, null, 1));
  process.exit(results.every((r) => r.ok) ? 0 : 1);
})().catch((e) => { console.error('CHECK CRASHED', e); process.exit(2); });
