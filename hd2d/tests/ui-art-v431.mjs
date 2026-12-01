import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pause, withBrowser } from './browser-harness.mjs';

const origin = process.env.HD2D_TEST_ORIGIN || 'http://127.0.0.1:3014';
const snapshots = process.argv.includes('--screenshots');
const folder = new URL('../screenshots/v431/', import.meta.url);
const jobs = ['hanma', 'ironblood', 'arca', 'heukyeong'];

await withBrowser(async ({ send, run, mobile, errors, ws }) => {
  const check = async expr => {
    for (let i = 0; i < 175; i++) {
      if (await run(expr).catch(() => false)) return;
      await pause();
    }
    throw Error('Timed out: ' + expr + ' ' + JSON.stringify(errors));
  };
  const snap = async name => {
    if (!snapshots) return;
    await pause();
    const { data } = await send('Page.captureScreenshot', { format: 'webp', quality: 91, captureBeyondViewport: false });
    await writeFile(new URL(name + '.webp', folder), Buffer.from(data, 'base64'));
  };
  const touch = (type, touchPoints) => send('Input.dispatchTouchEvent', { type, touchPoints });
  const tap = async (where) => {
    const pt = typeof where === 'string' ? await run(`(() => {
      const el = document.querySelector(${JSON.stringify(where)}), r = el.getBoundingClientRect();
      const x = r.left + r.width/2, y = r.top + r.height/2;
      if (!el.contains(document.elementFromPoint(x,y))) throw Error('Occluded: ' + ${JSON.stringify(where)});
      return {x,y};
    })()`) : where;
    await touch('touchStart', [{ ...pt, id: 1 }]); await touch('touchEnd', []);
  };
  const click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const seen = new Set();
  let blockArt = false;
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  ws.addEventListener('message', ({ data }) => {
    const { method, params } = JSON.parse(data);
    if (method === 'Network.requestWillBeSent') seen.add(new URL(params.request.url).pathname);
    if (method === 'Fetch.requestPaused') {
      const requestId = params.requestId;
      void (blockArt ? send('Fetch.failRequest', { requestId, errorReason: 'Failed' }) : send('Fetch.continueRequest', { requestId }));
    }
  });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    if (sessionStorage.v431seed) return;
    sessionStorage.v431seed = '1';
    localStorage.setItem('pxrpg3.save','main-marker');
    localStorage.setItem('hd2dDemo.v4',JSON.stringify({job:'hanma',settings:{preset:'low',fps:false,sfx:false,hanmaLook:'candidate',cutin:true},bench:[]}));
    const character = job => ({version:1,job,lv:12,exp:75,gold:1720,tg:100,hp:null,map:'town',position:null,
      inv:[],eq:{},uid:0,mats:{potion:5,iron:18,ore:3,ess:4},quests:{m1:{st:'active',n:2}},track:'m1',boss:{fenriKills:0},loot:[],stats:{kills:0,deaths:0},settings:{},ultUntil:0});
    for (const job of ${JSON.stringify(jobs)}) localStorage.setItem('hd2dDemo.v4.'+job,JSON.stringify(character(job)));
  })()` });
  if (snapshots) await mkdir(folder, { recursive: true });
  await send('Page.navigate', { url: origin + '/hd2d/?q=low' });
  const { build } = JSON.parse(await readFile(new URL('../version.json', import.meta.url), 'utf8'));
  const ready = `!!window.HD2D && !HD2D.busy && window.HD2D_BUILD===${JSON.stringify(build)}`;
  await check(ready);
  await check("document.querySelector('#pickBackdrop').complete && document.querySelector('#pickBackdrop').naturalWidth===960");
  assert.equal([...seen].filter(p => p.includes('/v431/backgrounds/')).length, 1);
  const before = await run("localStorage.getItem('hd2dDemo.v4.hanma')");
  const image = (sel, substr) => check(`(() => { const i=document.querySelector(${JSON.stringify(sel)});return i?.complete && i.naturalWidth>0 && i.src.includes(${JSON.stringify(substr)}); })()`);
  for (const job of jobs) {
    await tap(`[data-j=${job}]`);
    await image('#pickBackdrop', `backgrounds/${job}-mobile.webp`);
    await image('.pickFull', `characters/${job}_n.webp`);
    await image('.pickPortrait img', `portraits/${job}_n.webp`);
    await tap('[data-form="1"]');
    await image('.pickPortrait img', `portraits/${job}_t.webp`);
    await image('.pickFull', `characters/${job}_${job==='hanma'?'t':'n'}.webp`);
    assert(await run(`[...document.querySelectorAll('[data-preview]')].every(c=>c.getContext('2d').getImageData(0,0,96,96).data.some((v,i)=>i%4===3&&v>0))`));
    if (job === 'hanma') await snap('02-selection-awake-mobile');
  }
  assert.equal(await run("localStorage.getItem('hd2dDemo.v4.hanma')"), before);
  await tap('[data-j=hanma]');
  await send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await check('HD2D.ui._vw===1366');
  await image('#pickBackdrop', 'backgrounds/hanma.webp'); await image('.pickFull','hanma_n.webp');
  assert.equal(await run("document.querySelector('#pickBackdrop').naturalWidth"),1600);
  assert(await run(`(() => {const shelf=document.querySelector('.pickSkills'), y=shelf.firstElementChild.offsetTop;
    return [...shelf.children].every(button=>button.offsetTop===y);})()`));
  await snap('01-selection-desktop');
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await mobile(667,375); await check('HD2D.ui._vw===667');
  await image('#pickBackdrop','hanma-mobile.webp');
  await snap('03-selection-667');
  await mobile(844,390); await check('HD2D.ui._vw===844');
  await tap('[data-launch=resume]');

  const idle = "(!HD2D.sim.H.action && !HD2D.sim.H.shadowAction && ['idle','walk'].includes(HD2D.sim.H.st))";
  const tested = [];
  for (const job of jobs) {
    if (job !== 'hanma') await run(`HD2D.setJob('${job}')`);
    await check(`!HD2D.busy && HD2D.sim.job.id==='${job}' && HD2D.sim.S.map.id==='town'`);
    await tap(job === 'arca' ? '#bQ' : '#bA');
    await check("!document.querySelector('#safeCombatHint').hidden && document.querySelector('#toast').textContent.includes('안전 지역') && document.querySelector('#toast').textContent.includes('옛 신전 폐허')");
    assert(await run(idle + ' && !HD2D.ui.aiming'));
    await run("HD2D.go('ruins')"); await check("!HD2D.busy && document.querySelector('#safeCombatHint').hidden");
    if (job === 'hanma' && snapshots) await check("!document.querySelector('#toast').classList.contains('on') && +getComputedStyle(document.querySelector('#banner')).opacity < .1");
    for (const key of ['A','Q','W','E','R']) {
      await check(idle);
      await run(`(() => {
        const S=HD2D.sim.S,H=HD2D.sim.H; S.mons=[]; S.godMode=true;
        H.x=0;H.y=62;H.dir='u';H.tg=100;
        if ('${key}'==='A') {
          const m=HD2D.sim.spawnMon('wolf',8,0,42);m.hp=m.max=9000;m.stun=30;
        }
      })()`);
      await tap('#b'+key);
      if (key === 'A') {
        await check('HD2D.sim.S.mons[0]?.hp < 9000');
        if (job === 'hanma' && snapshots) {
          await check("!document.querySelector('#comboHud').hidden");
          await snap('04-combat-hud');
        }
      }
      if (job==='arca' && key==='Q') {
        await check('HD2D.ui.aiming');
        await tap({ x:420, y:186 });
        await check('!HD2D.ui.aiming');
      }
      if ('QWE'.includes(key)) await check(`HD2D.sim.H.cd.${key}>0`);
      if (key==='W') await check('Math.hypot(HD2D.sim.H.x,HD2D.sim.H.y-62)>5');
      if (key==='R') {
        if (job==='hanma') await check("!document.querySelector('#gwiwangCutin').hidden");
        await check('HD2D.sim.H.T && ' + idle);
        await image('#por', `portraits/${job}_t.webp`);
      }
      tested.push(`${job}:${key}`);
    }
  }
  assert.equal(tested.length,20);
  await run("HD2D.setJob('hanma')");
  await check("!HD2D.busy && HD2D.sim.job.id==='hanma' && HD2D.view.hanmaCandidate");
  await run(`(() => {
    const A=HD2D, p=A.progress, c=p.character;A.sim.S.mons=[];
    for(const key of ['eternal','eternal_s']){
      const it=p.makeItem({legend:key});c.inv.push(it);p.inv.equip(it);
    }
    c.inv.push(p.makeItem({base:'gauntlet',lv:12,rar:3}));
    p.checkpoint(true);
  })()`);
  if (snapshots) await check("!document.querySelector('#toast').classList.contains('on')");
  await tap('#bGear');
  assert.equal(await run("document.querySelectorAll('.equipmentDoll .slot').length"),9);
  await image('.equipmentArt','characters/hanma_n.webp');
  await snap('05-equipment');
  await tap('#progressClose');
  await tap('#bSkills');
  assert(await run("document.querySelector('.skillLedger').textContent.includes('폭쇄연격') && document.querySelector('.skillLedger').textContent.includes('붕괴타격')"));
  await image('.skillLedger [data-skill-art=A]', 'skills/hanma_a_n.png');
  await snap('06-skills');
  await tap('#progressClose');
  await run("HD2D.go('shop')"); await check('!HD2D.busy');
  await run("HD2D.interact({kind:'npc',npc:HD2D.sim.S.npcs.find(n=>n.kind==='shop')})");
  await run("[...document.querySelectorAll('#dlgCh button')].find(b=>b.textContent.includes('구매')).click()");
  await snap('07-shop');
  const balance=await run('HD2D.progress.character.gold');
  await click('[data-act=buy][data-id=potion]');
  assert.equal(await run('HD2D.progress.character.gold'),balance-30);
  await tap('#progressClose');
  await send('Fetch.enable',{patterns:[
    {urlPattern:'*/v431/characters/hanma_n.webp*'},
    {urlPattern:'*/v431/portraits/hanma_n.webp*'},
    {urlPattern:'*/v431/backgrounds/hanma-mobile.webp'},
    {urlPattern:'*/v431/skills/hanma_a_n.png'},
    {urlPattern:'*/v431/frames/panel.svg'},
  ]});
  blockArt=true;
  await send('Page.reload',{ignoreCache:true}); await check(ready);
  await image('.pickFull','gwiwang_full.jpg'); await image('.pickPortrait img','portrait_hero_n.png');
  await check("document.querySelector('#pickBackdrop').hidden");
  await tap('[data-launch=resume]');
  assert.equal(await run('HD2D.progress.character.gold'),balance-30);
  assert.equal(await run("localStorage.getItem('pxrpg3.save')"),'main-marker');
  assert.deepEqual(errors,[]);
  console.log('HD-2D ' + build + ': theme and fallbacks; mobile and desktop WebP; safe-zone feedback; ' + tested.length + ' combat taps across four jobs; equipment, skills, shop and save reload');
});
