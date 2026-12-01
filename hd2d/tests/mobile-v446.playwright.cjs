// HD-2D v4.4.6 모바일 핫픽스 — 터치 입력 복구 · 멀티터치 · HUD 겹침 · 터치 영역 일치 (Chromium iPhone 에뮬레이션, 실제 게임)
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:3000';
const SHOTS = process.argv[2] || null;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ ...devices['iPhone 13'], viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.addInitScript(() => { if (sessionStorage.s) return; sessionStorage.s = 1;
    localStorage.setItem('hd2dDemo.v4', JSON.stringify({ job: 'hanma', settings: { preset: 'low', sfx: false, fps: true }, bench: [] }));
    localStorage.setItem('hd2dDemo.v4.sound', JSON.stringify({ mute: true, introSeen: true }));
    localStorage.setItem('hd2dDemo.v4.hanma', JSON.stringify({ version: 1, job: 'hanma', lv: 12, exp: 0, gold: 100, tg: 100, hp: null, map: 'town', position: null, inv: [], eq: {}, uid: 0, mats: { potion: 3 }, quests: { m1: { st: 'active', n: 2 } }, track: 'm1', boss: { fenriKills: 0 }, loot: [], stats: {}, settings: {}, ultUntil: 0 })); });
  await p.goto(ORIGIN + '/hd2d/?q=low');
  await p.waitForFunction(() => window.HD2D && !HD2D.busy && !document.querySelector('#picker').hidden, null, { timeout: 120000 });
  await p.evaluate(() => document.querySelector('[data-launch=resume]').click());
  await p.waitForFunction(() => !HD2D.busy && document.querySelector('#picker').hidden);
  await p.evaluate(async () => { await HD2D.go('ruins'); HD2D.sim.S.mons = []; HD2D.sim.dev.god(true); });
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const center = sel => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
  const IN = () => p.evaluate(() => { const I = HD2D.sim.S.input; return { jx: +I.jx.toFixed(2), jy: +I.jy.toFixed(2), hold: I.hold }; });
  const r = {};
  const joy = await center('#joy'), atk = await center('#bA');
  // 1. 조이스틱 아래로 밀었다 떼면 즉시 정지
  await touch('touchStart', [{ ...joy, id: 1 }]); await touch('touchMove', [{ x: joy.x, y: joy.y + 40, id: 1 }]);
  r.held = await IN(); const y0 = await p.evaluate(() => HD2D.sim.H.y);
  await p.waitForTimeout(300); r.moved = (await p.evaluate(() => HD2D.sim.H.y)) - y0;
  await touch('touchEnd', []); await p.waitForTimeout(100);
  r.released = await IN(); const y1 = await p.evaluate(() => HD2D.sim.H.y); await p.waitForTimeout(400);
  r.driftAfter = (await p.evaluate(() => HD2D.sim.H.y)) - y1;
  // 2. 조이스틱 + 공격 독립 멀티터치: 공격만 떼도 조이스틱 유지, 조이스틱만 떼도 공격 유지
  // (CDP: touchStart 는 새 손가락, touchEnd 는 떼는 손가락 목록)
  await touch('touchStart', [{ ...joy, id: 1 }]); await touch('touchMove', [{ x: joy.x + 40, y: joy.y, id: 1 }]);
  await touch('touchStart', [{ ...atk, id: 2 }]);
  r.both = await IN();
  await touch('touchEnd', [{ ...atk, id: 2 }]); r.afterAtkUp = await IN();
  await touch('touchStart', [{ ...atk, id: 3 }]);
  await touch('touchEnd', [{ x: joy.x + 40, y: joy.y, id: 1 }]); r.afterJoyUp = await IN();
  await touch('touchEnd', [{ ...atk, id: 3 }]); r.allUp = await IN();
  // 3. touchcancel (iOS 가장자리 제스처 등)
  await touch('touchStart', [{ ...joy, id: 4 }]); await touch('touchMove', [{ x: joy.x, y: joy.y + 40, id: 4 }]);
  await touch('touchCancel', []); r.cancelled = await IN();
  // 4. pointerup 누락: 손가락은 놓였다는 touchend 만 도착한 경우 (WKWebView)
  await touch('touchStart', [{ ...joy, id: 5 }]); await touch('touchMove', [{ x: joy.x, y: joy.y + 40, id: 5 }]);
  await p.evaluate(() => document.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true })));
  r.lostPointerUp = await IN();
  await touch('touchEnd', []);
  // 5. 조이스틱을 누른 채 대화창 열기(HUD inert) → 입력 비움, 닫아도 움직이지 않음
  await touch('touchStart', [{ ...joy, id: 6 }]); await touch('touchMove', [{ x: joy.x, y: joy.y + 40, id: 6 }]);
  await p.evaluate(() => HD2D.ui.dialog({ name: '테스트', lines: ['...'] }));
  r.dialog = await IN();
  await p.evaluate(() => HD2D.ui.dlgClose()); await touch('touchEnd', []);
  const y2 = await p.evaluate(() => HD2D.sim.H.y); await p.waitForTimeout(300); r.driftDialog = (await p.evaluate(() => HD2D.sim.H.y)) - y2;
  // 6. 회전: 누른 채 세로로 바뀌면 해제
  await touch('touchStart', [{ ...joy, id: 7 }]); await touch('touchMove', [{ x: joy.x, y: joy.y + 40, id: 7 }]);
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForFunction(() => document.body.classList.contains('port'));
  await p.waitForTimeout(300); r.rotated = await IN(); await touch('touchEnd', []);
  // 7. blur
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForFunction(() => document.body.classList.contains('land'));
  const joy2 = await center('#joy');
  await touch('touchStart', [{ ...joy2, id: 8 }]); await touch('touchMove', [{ x: joy2.x, y: joy2.y + 40, id: 8 }]);
  await p.evaluate(() => dispatchEvent(new Event('blur'))); r.blur = await IN(); await touch('touchEnd', []);
  // 8. HUD 겹침 · 터치 영역 = 보이는 위치 (세로 2종 + 가로 4종)
  const layout = [];
  for (const [w, h] of [[390, 844], [375, 667], [667, 375], [844, 390], [932, 430], [1366, 768]]) {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForFunction(([w, h]) => HD2D.ui._vw === w && HD2D.ui._vh === h, [w, h]);
    await p.evaluate(() => document.getElementById('bossBar').classList.add('on'));
    await p.waitForTimeout(250);
    const res = await p.evaluate(() => {
      const ids = ['status', 'hudNav', 'progressHud', 'miniMap', 'mapBox', 'fpsBox', 'zoomBox', 'bossBar', 'joy', 'bA', 'bQ', 'bW', 'bE', 'bR', 'bD', 'bP'];
      const R = Object.fromEntries(ids.map(id => [id, document.getElementById(id)]).filter(([, e]) => e && !e.hidden && e.getClientRects().length).map(([id, e]) => [id, e.getBoundingClientRect()]));
      const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      const pad = new Set(['bA', 'bQ', 'bW', 'bE', 'bR', 'bD', 'bP']);
      const overlaps = [];
      const keys = Object.keys(R);
      for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
        const a = keys[i], b = keys[j];
        if (pad.has(a) && pad.has(b)) continue;   // 스킬 원형 버튼끼리의 사각 경계 겹침은 원래 배치
        if (hit(R[a], R[b])) overlaps.push(a + '×' + b);
      }
      const offscreen = keys.filter(k => R[k].left < -1 || R[k].top < -1 || R[k].right > innerWidth + 1 || R[k].bottom > innerHeight + 1);
      const mismatch = ['bA', 'bQ', 'bW', 'bE', 'bR', 'bD', 'bP', 'miniMap', 'zoomBox'].filter(id => R[id]).filter(id => {
        const r = R[id], el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !el || !document.getElementById(id).contains(el);
      });
      const small = ['bA', 'bQ', 'bW', 'bE', 'bR', 'bD', 'bP', 'miniMap'].filter(id => R[id] && Math.min(R[id].width, R[id].height) < 40);
      return { overlaps, offscreen, mismatch, small };
    });
    await p.evaluate(() => document.getElementById('bossBar').classList.remove('on'));
    layout.push({ vp: w + 'x' + h, ...res });
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/hud-${w}x${h}.png` });
  }
  r.layout = layout; r.errors = errs;
  console.log(JSON.stringify(r));
  assert(r.held.jy > .5 && r.moved > 5, 'joystick drives down');
  assert.deepEqual(r.released, { jx: 0, jy: 0, hold: false }); assert(Math.abs(r.driftAfter) < 1, 'no drift after release');
  assert(r.both.jx > .5 && r.both.hold, 'joystick + attack together');
  assert(r.afterAtkUp.jx > .5 && !r.afterAtkUp.hold, 'attack release keeps joystick');
  assert(r.afterJoyUp.jx === 0 && r.afterJoyUp.hold, 'joystick release keeps attack hold');
  assert.deepEqual(r.allUp, { jx: 0, jy: 0, hold: false });
  for (const k of ['cancelled', 'lostPointerUp', 'dialog', 'rotated', 'blur']) assert.deepEqual({ jx: r[k].jx, jy: r[k].jy }, { jx: 0, jy: 0 }, k);
  assert(Math.abs(r.driftDialog) < 1);
  for (const l of layout) { assert.deepEqual(l.overlaps, [], l.vp + ' overlaps'); assert.deepEqual(l.offscreen, [], l.vp + ' offscreen'); assert.deepEqual(l.mismatch, [], l.vp + ' touch target'); assert.deepEqual(l.small, [], l.vp + ' small'); }
  assert.deepEqual(errs, []);
  console.log('HD-2D v4.4.6 mobile: joystick stop on release, joystick+attack multitouch, touchcancel, lost pointerup, dialog/inert, rotation, blur, HUD overlap/offscreen/touch-target at 6 viewports passed');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
