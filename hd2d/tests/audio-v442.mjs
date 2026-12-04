// HD-2D v4.4.2 — main 의 v4.4.0 오디오 검증 시나리오를 통합 엔진으로 옮기고 v4.4.2 항목을 더했다.
// 실행: 저장소 루트에서 python3 -m http.server 3016 --bind 127.0.0.1 후 node hd2d/tests/audio-v442.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pause, withBrowser } from './browser-harness.mjs';

const origin = process.env.HD2D_TEST_ORIGIN || 'http://127.0.0.1:3016';

await withBrowser(async ({ send, run, errors, ws }) => {
  const check = async (expression, n = 160) => {
    for (let i = 0; i < n; i++) { if (await run(expression).catch(() => false)) return; await pause(); }
    throw new Error('Timed out: ' + expression + ' ' + JSON.stringify(errors));
  };
  const tap = async selector => {
    const point = await run(`(() => { const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2,id:1}; })()`);
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const playing = track => check(`HD2D.audio.cur?.id==='${track}' && HD2D.audio.ctx.state==='running'`);
  const go = async (map, track) => { await run(`HD2D.go('${map}')`); await playing(track); };
  const requested = new Set();
  await send('Network.enable');
  ws.addEventListener('message', ({ data }) => {
    const { method, params } = JSON.parse(data);
    if (method === 'Network.requestWillBeSent' && params.request.url.includes('/v44/music/')) requested.add(new URL(params.request.url).pathname.split('/').at(-1));
    if (method === 'Fetch.requestPaused') void send('Fetch.failRequest', { requestId: params.requestId, errorReason: 'Failed' });
  });
  // 기존 사용자: v4.4.0 의 bgmVolume 28 과 직업 슬롯을 가진 상태
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    if (sessionStorage.seed442) return; sessionStorage.seed442 = '1';
    localStorage.setItem('hd2dDemo.v4', JSON.stringify({job:'hanma',settings:{preset:'low',fps:false,sfx:true,bgmVolume:28}}));
    localStorage.setItem('hd2dDemo.v4.hanma', JSON.stringify({version:1,job:'hanma',lv:12,exp:0,gold:30,tg:100,hp:null,map:'town',position:null,inv:[],eq:{},uid:0,mats:{potion:3},quests:{},track:null,boss:{fenriKills:0},loot:[],stats:{kills:0,deaths:0},settings:{},ultUntil:0}));
    localStorage.setItem('pxrpg3.save', 'unchanged');
  })()` });
  await send('Page.navigate', { url: origin + '/hd2d/?q=low' });
  const ready = `!!window.HD2D && !HD2D.busy && HD2D.ui.pickerOpen && window.HD2D_BUILD===${JSON.stringify(JSON.parse(readFileSync(new URL("../version.json", import.meta.url), "utf8")).build)}`;
  await check(ready);
  // 기존 사용자는 타이틀·인트로 없이 선택창. 입력 전에는 음원 요청 없음
  assert(await run("!document.getElementById('title44') && !HD2D.intro.active && HD2D.audio.want==='title' && !HD2D.audio.ctx"));
  assert.equal(requested.size, 0);
  // BGM 음량 이전: 28% → 새 저장 키
  assert(await run("HD2D.audio.prefs.bgmVol===.28 && JSON.parse(localStorage.getItem('hd2dDemo.v4.sound')).bgmVol===.28"));
  await tap('[data-form="1"]');
  await playing('title');
  assert.deepEqual([...requested], ['title.mp3']);
  await tap('[data-launch=resume]');
  await playing('village');
  // 메뉴 여닫기: 같은 소스 유지(재시작 없음), 음량 0·28
  await run('window.__src = HD2D.audio.cur.src');
  await tap('#bSet');
  assert.equal(await run("document.getElementById('sBgm').value"), '28');
  await run("(() => { const s=document.getElementById('sBgm'); s.value=0; s.dispatchEvent(new Event('input')); })()");
  await check('HD2D.audio.musicBus.gain.value < .01');
  await run("(() => { const s=document.getElementById('sBgm'); s.value=28; s.dispatchEvent(new Event('input')); })()");
  await check('Math.abs(HD2D.audio.musicBus.gain.value - .28*.8) < .02');
  await run("document.getElementById('sSfx').click()");
  assert(await run('!HD2D.audio.on && HD2D.audio.cur?.id==="village"'));
  await run("document.getElementById('sSfx').click()");
  await tap('#sClose');
  assert(await run('HD2D.audio.cur.src === window.__src'));
  // 지역 전환·실내 간 곡 유지·보스·처치 후 복귀
  await go('smithy', 'interior');
  await run('window.__src = HD2D.audio.cur.src');
  await go('shop', 'interior');
  assert(await run('HD2D.audio.cur.src === window.__src'));
  await go('ruins', 'ruins');
  await run('HD2D.sim.S.mons=[];HD2D.sim.dev.god(true);void HD2D.sim.startBoss()');
  await playing('boss');
  await run(`(() => { const { H, S } = HD2D.sim, b = S.boss; b.hp=1;b.ai.phase=3;b.phaseLock=false;b.invuln=0;b.busy=10; H.x=0;H.y=62;H.stun=0;b.x=0;b.y=40;H.dir='u'; HD2D.press('A'); })()`);
  await check('HD2D.sim.S.boss?.dead');
  await playing('ruins');
  // 탭 숨김·복귀
  await run("Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))");
  await check("HD2D.audio.ctx.state==='suspended'");
  await run("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))");
  await check("HD2D.audio.ctx.state==='running'");
  // 혈염폭발: 심장박동 + BGM 감쇠 → 착지 폭발 1회 → 복원
  await check('!HD2D.sim.H.action');
  await run("HD2D.audio.log=[];HD2D.sim.H.tg=100;HD2D.sim.H.ultCd=0;HD2D.press('R')");
  await check('HD2D.audio.ducking===true && HD2D.audio.musicDuck.gain.value < .5');
  await check('!HD2D.sim.H.action && HD2D.audio.ducking===false');
  await check('HD2D.audio.musicDuck.gain.value > .95');
  assert.deepEqual(await run("HD2D.audio.log.filter(l=>l.sfx==='heartbeat'||l.sfx==='awakening_blast').map(l=>l.sfx+':'+l.src)"), ['heartbeat:file', 'awakening_blast:file']);
  // 한 곡 요청 실패 → 무음, 다음 곡 정상
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/v44/music/interior.mp3*' }] });
  await run('HD2D.audio.musicCache.clear()');
  await run("HD2D.go('smithy')");
  await check("HD2D.audio.failed.has('music:interior') && !HD2D.audio.cur");
  await go('town', 'village');
  await send('Fetch.disable');
  // 새로고침 후 음량·효과음 설정 유지, 본편 저장 불변
  await send('Page.reload', { ignoreCache: true });
  await check(ready);
  assert(await run('HD2D.audio.musicVolume===28 && HD2D.save.settings.sfx===true'));
  assert.equal(await run("localStorage.getItem('pxrpg3.save')"), 'unchanged');
  // 첫 방문: 타이틀 → 시작 → 인트로(용 레이어 숨김) → 건너뛰기 → 선택창
  await run("localStorage.clear(); sessionStorage.seed442='1'");
  await send('Page.reload', { ignoreCache: true });
  await check("!!window.HD2D && !!document.getElementById('title44')");
  await tap('#t44start');
  await check('HD2D.intro.active && HD2D.audio.want==="intro"');
  await check('HD2D.intro.time > 6.2');   // 용 등장 장면
  assert(await run("document.getElementById('openingDragon').hidden && !document.getElementById('openingDragon').getAttribute('src')"));
  await tap('#i44skip');
  await check('!HD2D.intro.active && HD2D.ui.pickerOpen && HD2D.audio.want==="title"');
  assert(await run("JSON.parse(localStorage.getItem('hd2dDemo.v4.sound')).introSeen===true"));
  assert.deepEqual(errors, []);
  console.log('4.4.2 audio: migration 28%, input-gated loading, title/village/interior/ruins/boss, menu continuity, volume/SFX toggles and reload, visibility, ultimate duck and blast, failure recovery, first-visit title/intro skip with hidden dragon layer');
});
