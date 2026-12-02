const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const origin = process.env.ORIGIN || 'http://127.0.0.1:3000';

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.setItem('hd2dDemo.v4', JSON.stringify({ job: 'arca', settings: { preset: 'low', sfx: false, fps: false } }));
      localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
    });
    await page.goto(origin + '/hd2d/?job=arca&q=low');
    await page.waitForFunction(() => window.HD2D && !HD2D.busy);
    await page.evaluate(async () => {
      await HD2D.go('ruins');
      HD2D.sim.S.mons = [];
      const { sim, progress } = HD2D;
      progress.character.lv = 12;
      const tome = ITEM_RULES.makeItem(progress.character, sim.job, { legend: 'infinite_tome' });
      progress.character.inv.push(tome);
      window.testTome = tome.uid;
      sim.calcStats();
      // 테스트 전용: 아르카의 자연 마력 회복(초당 4)이 느린 프레임에서 탭 전에 비용(16)을 넘기지 않도록,
      // 시뮬레이션 한 단계가 끝날 때마다 마력을 window.manaPin 으로 고정한다. Q 가 재사용 대기 중이면 고정하지 않아
      // 실제 시전의 마력 차감은 그대로 검사된다. 게임 코드·회복량·비용은 바꾸지 않는다.
      const advance = sim.advance;
      sim.advance = el => { const r = advance(el); if (window.manaPin != null && sim.H.cd.Q === 0) sim.H.tg = window.manaPin; return r; };
      window.manaPin = 14; sim.H.tg = 14;
    });
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const point = (sel, id) => page.locator(sel).evaluate((el, id) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, id };
    }, id);
    const joy = await point('#joy', 1);
    const q = await point('#bQ', 2);
    const ground = await point('#gl', 3);
    const aim = () => page.evaluate(() => Boolean(HD2D.ui.aiming));
    await page.waitForFunction(() => document.querySelector('#bQ').getAttribute('aria-disabled') === 'true');
    await touch('touchStart', q); await touch('touchEnd', q);
    assert.equal(await aim(), false, '기본 무기의 마력 14는 중력 붕괴에 부족');

    await page.evaluate(() => {
      HD2D.progress.character.eq.weapon = window.testTome;
      HD2D.sim.calcStats();
      window.manaPin = 14; HD2D.sim.H.tg = 14;
    });
    await page.waitForFunction(() => document.querySelector('#bQ').getAttribute('aria-disabled') === 'false');
    await touch('touchStart', joy);
    const movedJoy = { ...joy, x: joy.x + 30 };
    await touch('touchMove', movedJoy);
    await page.waitForFunction(() => HD2D.sim.S.input.jx > .5 && HD2D.sim.H.st === 'walk');
    await touch('touchStart', q); await touch('touchEnd', q);
    assert.equal(await aim(), true, '할인 비용으로 조준이 열림');
    await page.evaluate(() => {
      const input = document.querySelector('#gl');
      input.addEventListener('pointerdown', e => { window.groundWasPrimary = e.isPrimary; }, { once: true });
      window.manaPin = 14; HD2D.sim.H.tg = 14;
    });
    await touch('touchStart', ground);
    await page.evaluate(() => document.querySelector('#gl').dispatchEvent(new PointerEvent('pointercancel', {
      pointerId: 99999, bubbles: true,
    })));
    await touch('touchEnd', ground);
    await page.waitForFunction(() => HD2D.sim.H.cd.Q > 0);
    const cast = await page.evaluate(() => ({
      primary: window.groundWasPrimary, joy: HD2D.sim.S.input.jx, mana: HD2D.sim.H.tg,
      targeting: Boolean(HD2D.ui.aiming), aimX: HD2D.sim.H.arcTarget?.x,
    }));
    assert.equal(cast.primary, false, '두 번째 손가락으로 지면 터치');
    assert(cast.joy > .5 && cast.mana < 3 && Number.isFinite(cast.aimX), JSON.stringify(cast));
    assert.equal(cast.targeting, false);
    await touch('touchEnd', movedJoy);
    await page.waitForFunction(() => HD2D.sim.S.input.jx === 0);

    await page.waitForFunction(() => HD2D.sim.H.st === 'idle');
    await page.evaluate(() => { HD2D.sim.H.cd.Q = 0; window.manaPin = 14; HD2D.sim.H.tg = 14; });
    await touch('touchStart', q); await touch('touchEnd', q);
    assert.equal(await aim(), true);
    const pinch = { ...ground, x: ground.x + 105, id: 4 };
    await touch('touchStart', ground);
    await touch('touchStart', pinch);
    assert.equal(await aim(), false, '지면 핀치는 조준만 취소');
    await touch('touchEnd', ground);
    await touch('touchEnd', pinch);
    assert.equal(await page.evaluate(() => HD2D.sim.H.cd.Q), 0, '핀치 종료 시 주문이 발동하지 않음');
    await page.evaluate(() => { window.manaPin = null; });
    assert.deepEqual(errors, []);
    console.log('HD-2D v4.4.7 mobile: coordinated joystick + non-primary aim, actual equipped mana, independent touch release, pinch cancellation passed');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
