import assert from 'node:assert/strict';
import { pause, withBrowser } from './browser-harness.mjs';

const origin = process.env.HD2D_TEST_ORIGIN || 'http://127.0.0.1:3016';

await withBrowser(async ({ send, run, errors, ws }) => {
  const check = async expression => {
    for (let i = 0; i < 140; i++) {
      if (await run(expression).catch(() => false)) return;
      await pause();
    }
    throw new Error('Timed out: ' + expression);
  };
  const tap = async selector => {
    const point = await run(`(() => {
      const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return {x:r.x+r.width/2,y:r.y+r.height/2,id:1};
    })()`);
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  const playing = track => check(`HD2D.audio.track==='${track}' && HD2D.audio.music?.src.endsWith('/${track}.mp3') &&
    !HD2D.audio.music.paused && HD2D.audio.music.currentTime > .04`);
  const go = async (map, track) => { await run(`HD2D.go('${map}')`); await playing(track); };
  const volume = value => run(`(() => {
    const s=document.getElementById('sBgm');s.value=${value};
    s.dispatchEvent(new Event('input'));s.dispatchEvent(new Event('change'));
  })()`);

  const requested = new Set();
  await send('Network.enable');
  ws.addEventListener('message', ({ data }) => {
    const { method, params } = JSON.parse(data);
    if (method === 'Network.requestWillBeSent' && params.request.url.includes('/v44/music/')) {
      requested.add(new URL(params.request.url).pathname.split('/').at(-1));
    }
    if (method === 'Fetch.requestPaused') void send('Fetch.failRequest', {requestId:params.requestId,errorReason:'Failed'});
  });
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`(() => {
    if(sessionStorage.audioSeed) return;
    sessionStorage.audioSeed='1';
    localStorage.setItem('hd2dDemo.v4',JSON.stringify({job:'hanma',settings:{preset:'low',fps:false,sfx:true}}));
    localStorage.setItem('hd2dDemo.v4.hanma',JSON.stringify({version:1,job:'hanma',lv:12,exp:0,gold:30,tg:100,hp:null,map:'town',
      position:null,inv:[],eq:{},uid:0,mats:{potion:3},quests:{},track:null,boss:{fenriKills:0},loot:[],stats:{kills:0,deaths:0},settings:{},ultUntil:0}));
    localStorage.setItem('pxrpg3.save','unchanged');
  })()`});
  await send('Page.navigate',{url:origin+'/hd2d/?q=low'});
  const ready = '!!window.HD2D && !HD2D.busy && HD2D.ui.pickerOpen && window.HD2D_BUILD==="4.4.1"';
  await check(ready);
  assert(await run("HD2D.audio.track==='title' && !HD2D.audio.music"));
  assert.equal(requested.size,0);
  await tap('[data-form="1"]');
  await playing('title');
  assert.deepEqual([...requested],['title.mp3']);
  assert(await run('HD2D.audio.music.loop && !!HD2D.audio.musicGain'));
  await check('[...HD2D.audio.sounds.values()].filter(Boolean).length===5');

  await tap('[data-launch=resume]');
  await playing('village');
  await tap('#bSet');
  const villageTime=await run('HD2D.audio.music.currentTime');
  await volume(0);
  await check('HD2D.audio.music.paused && HD2D.audio.music.muted');
  await volume(28);
  await playing('village');
  assert(await run(`HD2D.audio.music.currentTime>=${villageTime} && !HD2D.audio.music.muted`));
  await check('Math.abs(HD2D.audio.musicGain.gain.value-.28)<.02');
  assert.equal(await run("JSON.parse(localStorage.getItem('hd2dDemo.v4')).settings.bgmVolume"),28);
  await run("document.getElementById('sSfx').click()");
  assert(await run('!HD2D.audio.on && !HD2D.audio.music.paused'));
  await tap('#sClose');

  await go('smithy','interior');
  const interiorTime=await run('HD2D.audio.music.currentTime');
  await go('shop','interior');
  assert(await run(`HD2D.audio.music.currentTime>${interiorTime}`));
  await go('ruins','ruins');
  assert.deepEqual([...requested].sort(),['interior.mp3','ruins.mp3','title.mp3','village.mp3']);
  await run("HD2D.sim.S.mons=[];HD2D.sim.dev.god(true);HD2D.sim.startBoss()");
  await playing('boss');
  await run(`(() => {
    const { H, S }=HD2D.sim, b=S.boss;
    b.hp=1;b.ai.phase=2;b.phaseLock=false;b.invuln=0;b.busy=10;
    H.x=0;H.y=62;H.stun=0;b.x=0;b.y=40;H.dir='u';
    HD2D.press('A');
  })()`);
  await check('HD2D.sim.S.bossDone');
  await playing('ruins');

  // Visibility API behavior is exercised without relying on headless window focus.
  await run("Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))");
  await check('HD2D.audio.music.paused');
  await run("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))");
  await playing('ruins');
  await check('!HD2D.sim.H.action');
  await run("HD2D.sim.H.tg=100;HD2D.press('R')");
  await check('!HD2D.cutin.hidden && Math.abs(HD2D.audio.musicGain.gain.value-.28*.23)<.02');
  await check('!HD2D.sim.H.action && Math.abs(HD2D.audio.musicGain.gain.value-.28)<.02');

  // Fail one fresh track request. The failure must leave the next scene playable.
  await send('Network.setCacheDisabled',{cacheDisabled:true});
  await send('Fetch.enable',{patterns:[{urlPattern:'*/v44/music/interior.mp3'}]});
  await run("HD2D.go('smithy')");
  await check("HD2D.audio.failedTrack==='interior'");
  await go('town','village');
  await send('Fetch.disable');
  await send('Page.reload',{ignoreCache:true});
  await check(ready);
  assert(await run('HD2D.audio.musicVolume===28 && !HD2D.audio.music && !HD2D.save.settings.sfx'));
  await tap('[data-launch=resume]');
  await playing('village');
  await tap('#bSet');
  assert.equal(await run("document.getElementById('sBgm').value"),'28');
  assert.equal(await run("localStorage.getItem('pxrpg3.save')"),'unchanged');
  assert.deepEqual(errors,[]);
  console.log('4.4.0 audio: touch unlock, 5 music cues, boss defeat, shared interior loop, volume/mute and reload, independent SFX, visibility, and failure recovery');
});
