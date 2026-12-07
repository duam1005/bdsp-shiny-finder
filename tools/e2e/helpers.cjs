/** Shared navigation helpers for the browser checks (new 5-step UI). */
exports.finishIntro = async (p, { walk = false, shots = null } = {}) => {
  await p.waitForSelector('.onboarding, .stepbar', { timeout: 15000 });
  if (!(await p.locator('.onboarding').isVisible().catch(() => false))) return;
  if (!walk) return p.click('.onboarding button:has-text("건너뛰기")');
  for (let i = 0; i < 20; i++) {
    if (shots && (i === 0 || i === 4)) await p.screenshot({ path: `${shots}/ui-onboarding-${i + 1}.png` });
    const start = p.locator('.onboarding button:has-text("시작하기")');
    if (await start.isVisible()) return start.click();
    await p.click('.onboarding button:has-text("다음")');
  }
};
exports.goStep = (p, label) => p.click(`.steppills button:has-text("${label}")`);
exports.goExtra = (p, label) => p.click(`.extranav button:has-text("${label}")`);
exports.openFold = async (p, title) => {
  const d = p.locator(`details:has(> summary:has-text("${title}"))`).first();
  if (!(await d.evaluate((e) => e.open))) await d.locator('summary').first().click();
};
exports.setMode = async (p, mode) => {
  await exports.goExtra(p, '설정');
  await p.click(`.big-seg button:has-text("${mode === 'advanced' ? '고급' : '초보자'}")`);
};
