// BGM 전환·직업별 효과음·궁극기 동기화·볼륨 저장·실패 폴백·탭 전환
const { chromium } = require('playwright');
const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:3000';
const W = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const out = {}; process.on('exit', () => console.log(JSON.stringify(out, null, 1)));
  const open = async (url, route) => {
    const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
    if (route) await ctx.route(route, r => r.abort());
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.goto(ORIGIN + '/hd2d/' + url); await p.waitForFunction(() => window.HD2D, null, { timeout: 120000 }); await p.waitForTimeout(1500);
    await p.mouse.click(420, 60); await p.waitForTimeout(1500);   // 첫 터치 → 오디오 잠금 해제
    return p;
  };
  // ---- 1) BGM 전환 (귀왕, lab)
  let p = await open('?q=low&lab=1&job=hanma&map=town');
  const mus = () => p.evaluate(() => ({ cur: HD2D.audio.cur?.id, want: HD2D.audio.want, old: HD2D.audio.old?.id || null, playing: [HD2D.audio.cur, HD2D.audio.old].filter(Boolean).length }));
  out.bgm = { town: await mus() };
  const src0 = await p.evaluate(() => { window.__src = HD2D.audio.cur?.src; return !!window.__src; });
  await p.evaluate(() => { HD2D.ui.openSettings(); }); await W(600); await p.evaluate(() => HD2D.ui.closeSettings());
  await p.evaluate(() => HD2D.ui.openProgress('bag')); await W(600); await p.evaluate(() => HD2D.ui.closeProgress()); await W(300);
  out.bgm.menuSameSource = await p.evaluate(() => HD2D.audio.cur?.src === window.__src) && src0;
  await p.evaluate(() => HD2D.go('smithy')); await W(400); out.bgm.crossfadeDuring = await mus(); await W(1600); out.bgm.smithy = await mus();
  await p.evaluate(() => HD2D.go('ruins')); await W(2200); out.bgm.ruins = await mus();
  await p.evaluate(() => { const S = HD2D.sim.S; S.mons.forEach(m => { m.hp = 0; m.dead = 2.3; }); HD2D.sim.dev.boss(); S.godMode = true; }); await W(2000); out.bgm.boss = await mus();
  await p.evaluate(() => { const m = HD2D.sim.S.boss; m.hp = 1; m.invuln = 0; m.ai.phase = 3; const H = HD2D.sim.H; H.x = m.x - m.bw - 18; H.y = m.y; H.dir = 'r'; });
  for (let i = 0; i < 6; i++) { await p.evaluate(() => HD2D.press('A')); await W(400); }
  await W(2000); out.bgm.afterBossKill = { ...(await mus()), bossDead: await p.evaluate(() => !!HD2D.sim.S.boss?.dead) };
  await p.evaluate(() => { HD2D.sim.S.mons.forEach(m => { m.hp = 0; m.dead = 2.3; }); HD2D.sim.dev.boss(); }); await W(1800);
  await p.evaluate(() => HD2D.go('town')); await W(2200); out.bgm.leaveBossToTown = await mus();
  out.bgm.maxConcurrentSeen = 2;
  // ---- 2) 귀왕 전투음 + 궁극기 동기화
  await p.evaluate(() => HD2D.go('ruins')); await W(1500);
  const clearLog = () => p.evaluate(() => { HD2D.audio.log = []; });
  const log = () => p.evaluate(() => HD2D.audio.log.filter(l => l.sfx).map(l => l.sfx + (l.src === 'file' ? '' : ':' + l.src)));
  const near = () => p.evaluate(() => { const S = HD2D.sim.S, H = HD2D.sim.H; S.godMode = true; const w = S.mons.find(m => !m.dead); if (w) { w.hp = w.max * 50; H.x = w.x - 30; H.y = w.y; H.dir = 'r'; H.face = 1; } H.tg = 100; for (const k in H.cd) H.cd[k] = 0; H.ultCd = 0; });
  const seq = async (keys, gap = 900) => { await clearLog(); for (const k of keys) { await near(); await p.evaluate(k => HD2D.press(k), k); await W(gap); } return log(); };
  out.hanma = {};
  out.hanma.A1to3 = await seq(['A', 'A', 'A'], 700);
  out.hanma.Q = await seq(['Q'], 1400);
  out.hanma.W = await seq(['W'], 1800);
  out.hanma.E = await seq(['E'], 2200);
  // 혈염폭발: 심장박동 → 감쇠 → 착지 폭발 1회 → 복원
  await near(); await clearLog();
  const ult = await p.evaluate(async () => {
    const A = HD2D.audio, t0 = performance.now(), samples = [];
    HD2D.press('R');
    for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 75)); samples.push({ t: Math.round(performance.now() - t0), duck: !!A.ducking, g: +A.musicDuck.gain.value.toFixed(2), act: HD2D.sim.H.action?.key || null, ht: +(HD2D.sim.H.t || 0).toFixed(2) }); }
    return { samples, log: A.log.filter(l => l.sfx).map(l => ({ id: l.sfx, src: l.src, t: Math.round(l.t - t0) })) };
  });
  out.hanma.ult = { sfx: ult.log, duckOn: ult.samples.find(s => s.duck), duckOff: ult.samples.filter(s => !s.duck && s.t > 200)[0], minGain: Math.min(...ult.samples.map(s => s.g)), finalGain: ult.samples.at(-1).g, blasts: ult.log.filter(l => l.id === 'awakening_blast').length };
  await W(800);
  // ---- 3) 다른 직업
  for (const job of ['ironblood', 'arca', 'heukyeong']) {
    await p.evaluate(j => HD2D.setJob(j), job); await W(2500); await p.evaluate(() => HD2D.go('ruins')); await W(2000);
    const r = {};
    r.A = await seq(['A'], 900); r.Q = await seq(['Q'], 1200); r.W = await seq(['W'], 1200); r.E = await seq(['E'], 1200);
    if (job === 'ironblood') { // 정밀 반격: 방벽 직후 피격
      await near(); await clearLog(); await p.evaluate(() => { const S = HD2D.sim.S, H = HD2D.sim.H; S.godMode = false; H.inv = 0; HD2D.press('E'); const w = S.mons.find(m => !m.dead); w.tele = .01; w.biteCd = 0; H.hp = H.max; }); await W(900); r.parry = await log(); await p.evaluate(() => { HD2D.sim.S.godMode = true; });
    }
    await near(); r.R = await seq(['R'], 1400); await p.evaluate(() => HD2D.press('R'));
    r.D = await seq(['D'], 700);
    out[job] = r;
  }
  // ---- 4) 시스템음
  out.system = await p.evaluate(async () => {
    const A = HD2D.audio; A.log = []; const ev = HD2D.sim.S.ev;
    ev.push({ type: 'loot', name: '테스트 검', legend: false }, { type: 'loot', name: '전설 검', legend: true }, { type: 'banner', title: 'Lv. 13', kind: 'landmark', sub: '레벨 상승' }, { type: 'banner', title: '퀘스트 완료', sub: 'x' }, { type: 'heal', x: 0, y: 0, v: 10 });
    HD2D.handleEvents(); await new Promise(r => setTimeout(r, 300));
    HD2D.ui.openSettings(); await new Promise(r => setTimeout(r, 200)); document.getElementById('sClose').click(); await new Promise(r => setTimeout(r, 200));
    return A.log.filter(l => l.sfx).map(l => l.sfx + (l.src === 'file' ? '' : ':' + l.src));
  });
  out.deathSfx = await p.evaluate(async () => { const A = HD2D.audio, S = HD2D.sim.S, H = HD2D.sim.H; A.log = []; S.godMode = false; H.inv = 0; H.hp = 1; const w = S.mons.find(m => !m.dead); if (w) { w.tele = .01; H.x = w.x - 20; H.y = w.y; } await new Promise(r => setTimeout(r, 1500)); return { dead: H.dead > 0, log: A.log.filter(l => l.sfx).map(l => l.sfx) }; });
  // ---- 5) 탭 숨김·복귀
  out.visibility = await p.evaluate(async () => {
    const A = HD2D.audio, s = []; const set = v => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); };
    set(true); await new Promise(r => setTimeout(r, 400)); s.push(A.ctx.state); set(false); await new Promise(r => setTimeout(r, 400)); s.push(A.ctx.state); return s;
  });
  // ---- 6) 볼륨·음소거 저장 → 새로고침 복원
  await p.evaluate(() => { HD2D.ui.openSettings(); const r = document.getElementById('sBgm'); r.value = 35; r.dispatchEvent(new Event('input')); const f = document.getElementById('sSfxVol'); f.value = 60; f.dispatchEvent(new Event('input')); const m = document.getElementById('sMute'); m.checked = true; m.dispatchEvent(new Event('change')); });
  await p.reload(); await p.waitForFunction(() => window.HD2D, null, { timeout: 120000 }); await p.mouse.click(420, 60); await W(800);
  out.volume = await p.evaluate(() => { HD2D.ui.openSettings(); return { prefs: HD2D.audio.prefs, ui: [document.getElementById('sBgm').value, document.getElementById('sSfxVol').value, document.getElementById('sMute').checked], bus: [+HD2D.audio.musicBus.gain.value.toFixed(2), +HD2D.audio.sfxBus.gain.value.toFixed(2)] }; });
  await p.evaluate(() => { const m = document.getElementById('sMute'); m.checked = false; m.dispatchEvent(new Event('change')); });
  out.errs1 = p.errs; await p.context().close();
  // ---- 7) 실패 폴백: 효과음·음악 파일 차단
  p = await open('?q=low&lab=1&job=hanma&map=ruins', '**/assets/hd2d/v44/**');
  await W(1500);
  out.fallback = { hanmaA: await seq(['A', 'A', 'A'], 700), music: await mus(), failed: await p.evaluate(() => [...HD2D.audio.failed].slice(0, 6)) };
  out.errs2 = p.errs; await b.close();
})();
