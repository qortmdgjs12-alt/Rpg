import {spawn} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const profile = await mkdtemp(join(tmpdir(), 'hd2d-v43-'));
const browser = spawn(process.env.CHROMIUM || 'chromium', ['--headless','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'], {stdio:'ignore'});
const pause = () => new Promise(r => setTimeout(r,100));
async function until(check) {
  for (let i=0;i<100;i++) {
    const result = await check();
    if (result) return result;
    await pause();
  }
  throw Error('Timed out waiting for browser readiness');
}
let ws;
try {
  const port = await until(async () => (await readFile(profile+'/DevToolsActivePort','utf8').catch(()=> '')).split('\n')[0]);
  const [page] = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve,reject) => {ws.onopen=resolve; ws.onerror=reject;});
  const pending = new Map(), errors = [];
  let id = 0;
  ws.onmessage = ({data}) => {
    const msg = JSON.parse(data);
    if (msg.id) pending.get(msg.id)?.(msg);
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails);
  };
  const send = (method,params={}) => new Promise((resolve,reject)=>{
    const current = ++id;
    pending.set(current, ({error,result})=>{pending.delete(current); error ? reject(error) : resolve(result);});
    ws.send(JSON.stringify({id:current,method,params}));
  });
  const run = async expression => {
    const result = await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const mobile = async (width,height) => send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
  await send('Runtime.enable'); await send('Page.enable'); await mobile(844,390);
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  const snapshots = process.argv.includes('--screenshots');
  const root = fileURLToPath(new URL('../screenshots/v43/', import.meta.url));
  if (snapshots) await mkdir(root, { recursive: true });
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`(() => {
    if(sessionStorage.v43seed) return; sessionStorage.v43seed='1';
    localStorage.setItem('pxrpg3.save','main-marker');
    localStorage.setItem('hd2dDemo.v1','legacy-marker');
    localStorage.setItem('hd2dDemo.v4',JSON.stringify({job:'hanma',settings:{preset:'low',fps:false,sfx:false,cutin:true,hanmaLook:'candidate'},bench:[]}));
    const slot=(job,lv,gold,map)=>({version:1,job,lv,exp:7,gold,tg:100,hp:null,map,position:null,
      inv:[],eq:{},uid:0,mats:{potion:3,iron:42,hide:18,ess:10,fang:4},quests:{m1:{st:'active',n:2},s1:{st:'active',n:1}},track:'m1',boss:{fenriKills:0},loot:[],stats:{kills:0,deaths:0},settings:{},ultUntil:0});
    localStorage.setItem('hd2dDemo.v4.hanma',JSON.stringify(slot('hanma',12,1000,'ruins')));
    localStorage.setItem('hd2dDemo.v4.arca',JSON.stringify(slot('arca',7,407,'town')));
  })()`});
  await send('Page.navigate',{url:(process.env.HD2D_TEST_ORIGIN || 'http://127.0.0.1:3013')+'/hd2d/?q=low'});
  const check=async expr=>{
    for(let i=0;i<200;i++){if(await run(expr).catch(()=>false))return;await pause();}
    throw Error('Timed out '+expr+' '+JSON.stringify(errors));
  };
  const click=sel=>run(`(() => {const b=document.querySelector(${JSON.stringify(sel)});if(!b||b.disabled)throw Error('Unavailable: '+${JSON.stringify(sel)});b.click()})()`);
  const key=async(code,k)=>{
    const a={code,key:k,windowsVirtualKeyCode:k.toUpperCase().charCodeAt(0)};
    await send('Input.dispatchKeyEvent',{type:'keyDown',...a});
    await send('Input.dispatchKeyEvent',{type:'keyUp',...a});
  };
  const snap=async name=>{
    if (!snapshots) return;
    const {data}=await send('Page.captureScreenshot',{format:'webp',quality:88,captureBeyondViewport:false});
    await writeFile(root+name+'.webp',Buffer.from(data,'base64'));
  };
  const within=async(sel,tap=false)=>{
    const b=await run(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>e.getClientRects().length).map(e=>{const r=e.getBoundingClientRect();return [e.id||e.textContent,r.left,r.right,r.top,r.bottom,r.width,r.height,innerWidth,innerHeight]})`);
    assert(b.length>0,sel);
    b.forEach(([id,l,r,t,b,w,h,vw,vh])=>{assert(l>=-.6&&t>=-.6&&r<=vw+.6&&b<=vh+.6,JSON.stringify([id,l,r,t,b,vw,vh]));if(tap)assert(w>=43&&h>=43,JSON.stringify([id,w,h]));});
  };
  await check('!!window.HD2D && !document.querySelector("#picker").hidden');
  assert.equal(await run('window.HD2D_BUILD'),'4.3.0');
  const rawHanma=await run("localStorage.getItem('hd2dDemo.v4.hanma')");
  const rawArca=await run("localStorage.getItem('hd2dDemo.v4.arca')");
  for(const [id,role] of Object.entries({hanma:'격투가',ironblood:'중갑 전사',arca:'원거리 마법사',heukyeong:'암살자'})) {
    await click(`[data-j="${id}"]`);
    assert(await run(`document.querySelector('.epithet').textContent.includes('${role}') && document.querySelector('.pickFull').complete && document.querySelector('.pickFull').naturalWidth>0`));
    const pixels=await run("Array.from(document.querySelector('#pickSprite').getContext('2d').getImageData(0,0,96,96).data).reduce((a,b,i)=>a+(i%4===3&&b>0),0)");
    assert(pixels>100);
    await click('[data-form="1"]'); assert(await run("document.querySelector('[data-form=\"1\"]').getAttribute('aria-pressed')==='true'"));
  }
  assert.equal(await run('HD2D.sim.job.id'),'hanma');
  assert.equal(await run("localStorage.getItem('hd2dDemo.v4.hanma')"),rawHanma);
  assert.equal(await run("localStorage.getItem('hd2dDemo.v4.arca')"),rawArca);
  assert.equal(await run("localStorage.getItem('hd2dDemo.v4.heukyeong')"),null);
  await click('[data-j=hanma]');
  for(const [w,h] of [[667,375],[844,390],[932,430],[1366,768]]) {
    if(w===1366) await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false}); else await mobile(w,h);
    await check(`innerWidth===${w} && HD2D.ui._vw===${w} && document.querySelector('.pickFull').complete`);
    await within('.pickTabs button,.pickActions button,.pickSkills button',true);
    const visible=await run("(()=>{const p=document.querySelector('.pickDetail').getBoundingClientRect(),r=document.querySelector('.pickForms').getBoundingClientRect();return r.bottom<=p.bottom+1})()");
    assert(visible,'form switch visible at '+w);
    if(w===667||w===1366) await snap('01-character-'+w);
  }
  await mobile(844,390);
  await click('[data-launch=resume]');
  await check("document.querySelector('#picker').hidden && HD2D.sim.job.id==='hanma' && HD2D.view.hanmaCandidate");
  assert(await run('HD2D.progress.character.lv===12 && HD2D.progress.character.gold===1000'));
  await run(`(() => {const A=HD2D,p=A.progress,c=p.character;
    c.inv.push(p.makeItem({base:'gauntlet',rar:2,lv:12}),p.makeItem({legend:'eternal'}),p.makeItem({legend:'eternal_s'}),p.makeItem({base:'wraps',rar:1,lv:2}),p.makeItem({base:'gi',rar:1,lv:2}));A.ui.refreshProgress();p.checkpoint(true);
    A.sim.S.mons=[];A.sim.H.x=15;A.sim.H.y=65;A.sim.H.dir='u';A.sim.dev.god(true);
  })()`);
  for(const [w,h] of [[667,375],[844,390],[932,430]]) {
    await mobile(w,h); await check(`HD2D.ui._vw===${w}`);
    await within('#hudNav button,#bA,#bQ,#bW,#bE,#bR,#bD,#bP,#porBtn',true);
  }
  // Inject equivalent logical safe insets, since headless viewport presets have no physical cutouts.
  await run("window.naturalArea=HD2D.ui.safeArea;HD2D.ui.safeArea=()=>({t:0,r:36,b:17,l:36});HD2D.ui.fit()");
  assert(await run("document.querySelector('#bA').getBoundingClientRect().right<innerWidth-36 && document.querySelector('#porBtn').getBoundingClientRect().left>36"));
  await run("HD2D.ui.safeArea=window.naturalArea;HD2D.ui.fit()");
  await mobile(844,390); await check("HD2D.ui._vw===844");
  const touch=(type,touchPoints)=>send('Input.dispatchTouchEvent',{type,touchPoints});
  const point=async(sel,id)=>run(`(()=>{const r=document.querySelector('${sel}').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,id:${id}}})()`);
  const joy=await point('#joy',1), atk=await point('#bA',2);
  await touch('touchStart',[joy]);await touch('touchMove',[{...joy,x:joy.x+30}]);
  await check('HD2D.input.jx>0');
  await touch('touchStart',[{...joy,x:joy.x+30},atk]);
  try { await check("HD2D.sim.H.action?.key==='A' && HD2D.input.jx>0"); } catch (error) {
    console.log({joy,atk, state:await run(`[document.elementFromPoint(${atk.x},${atk.y})?.closest('button')?.id,HD2D.input,HD2D.sim.H.action?.key,HD2D.sim.H.st,HD2D.sim.S.paused,HD2D.sim.S.map.id,document.querySelector('#bA').className]`)});
    throw error;
  }
  await touch('touchEnd',[]);
  await check('!HD2D.sim.H.action');
  const a={x:325,y:175,id:7},b={x:450,y:175,id:8};
  await touch('touchStart',[a,b]);await touch('touchMove',[{...a,x:296},{...b,x:479}]);await touch('touchEnd',[]);
  assert(await run('HD2D.view.userZoom<1.7 && visualViewport.scale===1'));
  await run('HD2D.setZoom(1.7)');
  await run(`(()=>{const A=HD2D;const m=A.sim.spawnMon('wolf',7,A.sim.H.x,A.sim.H.y-21);m.stun=10;m.hp=m.max=6000;A.sim.H.dir='u';A.press('A')})()`);
  await check("!document.querySelector('#comboHud').hidden");
  await snap('02-combat-hud');
  await run(`(()=>{const A=HD2D;A.sim.S.mons=[];const m=A.sim.startBoss({x:28,y:24});m.hp=m.max*.48;A.sim.H.x=15;A.sim.H.y=100;})()`);
  await check("document.querySelector('#bossPhase').textContent.includes('2')");
  await check("document.querySelector('#bossPhase').textContent.includes('광폭화')");
  if (snapshots) await new Promise(r=>setTimeout(r,1900));
  await snap('03-boss-hud');
  await run("HD2D.sim.S.mons=[];HD2D.sim.S.boss=null;HD2D.sim.S.gateClosed=false;HD2D.ui.bossBar(null)");
  await click('#bBag'); await snap('04-inventory');
  const menuZoom=await run('HD2D.view.userZoom');
  await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:400,y:239,deltaX:0,deltaY:240});
  await check("document.querySelector('#progressPanel .card').scrollTop>0");
  await touch('touchStart',[a,b]);await touch('touchMove',[{...a,x:296},{...b,x:479}]);await touch('touchEnd',[]);
  assert.equal(await run('HD2D.view.userZoom'),menuZoom);
  await run("document.querySelector('#progressPanel .card').scrollTop=0");
  assert.equal(await run("document.querySelectorAll('.ledger .slot').length"),9);
  await click('.itemPick[data-id="3"]');
  assert(await run("document.querySelector('.itemDetail').textContent.includes('고유 효과') && document.querySelector('.itemDetail').textContent.includes('세트 효과')"));
  await click('[data-act=equip]');
  assert.equal(await run('HD2D.progress.character.eq.weapon'),3);
  await click('#progressClose');
  await click('#bGear'); await snap('05-equipment');
  await click('[data-act=unequip]'); assert(await run('!HD2D.progress.character.eq.weapon'));
  await click('.itemPick[data-id="3"]'); await click('[data-act=equip]'); await click('#progressClose');
  await click('#bSkills'); const before=await run("document.querySelector('.skillLedger').textContent");
  await click('[data-act=skill-mode][data-id="1"]');
  assert.notEqual(await run("document.querySelector('.skillLedger').textContent"),before);
  await snap('06-skills'); await click('#progressClose');
  await click('#bJournal');
  assert(await run("document.querySelector('#progressBody').textContent.includes('가죽 납품') && document.querySelector('#progressBody').textContent.includes('늑대의 울음')"));
  await snap('09-quests'); await click('#progressClose');
  await run("HD2D.go('shop')"); await check('!HD2D.busy');
  const talk=kind=>run(`(()=>{const A=HD2D,n=A.sim.S.npcs.find(n=>n.kind==='${kind}');A.interact({kind:'npc',npc:n})})()`);
  await talk('shop'); await check("!document.querySelector('#dlg').hidden && document.querySelector('#dlgPor').complete");
  await snap('10-dialog');
  await run("[...document.querySelectorAll('#dlgCh button')].find(b=>b.textContent.includes('구매')).click()");
  await snap('07-shop');
  const pots=await run('HD2D.progress.character.mats.potion');
  await click('[data-act=buy][data-id=potion]'); assert.equal(await run('HD2D.progress.character.mats.potion'),pots+1);
  await click('[data-act=sell][data-id="6"]'); assert(await run('!HD2D.progress.inv.byUid(6)'));
  await click('#progressClose');
  await run("HD2D.go('smithy')"); await check('!HD2D.busy');
  await talk('smith');
  await run("[...document.querySelectorAll('#dlgCh button')].find(b=>b.textContent.includes('강화')).click()");
  await snap('08-forge');
  const gold=await run('HD2D.progress.character.gold');
  await click('[data-act=enhance][data-id="3"]'); assert(await run('HD2D.progress.character.gold')<gold);
  await click('[data-act=forge-mode][data-id=craft]'); await click('[data-act=craft][data-id=c_wraps]');
  await click('[data-act=forge-mode][data-id=dismantle]'); await click('[data-act=dismantle][data-id="5"]');
  assert(await run('!HD2D.progress.inv.byUid(5)')); await click('#progressClose');
  if (snapshots) await check("!document.querySelector('#toast').classList.contains('on')");
  await click('#bSet');
  assert.equal(await run("Array.from(document.querySelectorAll('#settings legend'),e=>e.textContent).join('/')"),'그래픽/조작/사운드/기타');
  await snap('11-settings');
  await click('[data-pitch="40"]'); assert.equal(await run('HD2D.view.userPitch'),40);
  await click('[data-z="1.3"]'); assert.equal(await run('HD2D.view.userZoom'),1.3);
  await click('[data-z="1.7"]');
  await click('#sSfx'); assert(await run('HD2D.save.settings.sfx'));
  await click('#sSfx'); await click('#sFps');
  assert(await run("!document.querySelector('#fpsBox').hidden"));
  await click('#sFps');
  for (const v of ['legacy','candidate']) {
    await run(`(()=>{const e=document.querySelector('#sHanmaLook');e.value='${v}';e.dispatchEvent(new Event('change'))})()`);
    await check(`HD2D.save.settings.hanmaLook==='${v}' && !!HD2D.view.hanmaCandidate===${v==='candidate'}`);
  }
  await click('#sClose');
  for(const [id,resource,skill] of [['ironblood','전의','천공참'],['arca','마력','중력 붕괴'],['heukyeong','그림자','암영 연무']]) {
    await click('#porBtn'); await click(`[data-j="${id}"]`);
    await click(id==='arca'?'[data-launch=resume]':'[data-launch=new]');
    await check(`HD2D.sim.job.id==='${id}' && !HD2D.busy && document.querySelector('#resName').textContent==='${resource}'`);
    await key('KeyK','k');
    assert(await run(`document.querySelector('.skillLedger').textContent.includes('${skill}')`));
    await key('Escape','Escape');
    assert(await run("document.querySelector('#progressPanel').hidden"));
    if (id==='arca') {
      await run("HD2D.go('ruins')"); await check('!HD2D.busy');
      await run("HD2D.sim.S.mons=[];HD2D.sim.H.tg=100;HD2D.sim.S.godMode=true");
      const q=await point('#bQ',7);
      await touch('touchStart',[q]); await touch('touchEnd',[]);
      await check('HD2D.ui.aiming');
      const pt={x:400,y:195,id:7};
      await touch('touchStart',[pt]); await touch('touchEnd',[]);
      await check("!HD2D.ui.aiming && HD2D.sim.H.cd.Q>0");
      await key('ShiftLeft','Shift');
      await check('HD2D.sim.H.dashCd>0 || HD2D.sim.H.st==="blink"');
    }
  }
  await click('#porBtn'); await click('[data-j=hanma]'); await click('[data-launch=resume]');
  await check("HD2D.sim.job.id==='hanma' && !HD2D.busy && HD2D.view.hanmaCandidate");
  await run("HD2D.go('ruins')"); await check('!HD2D.busy');
  await run("HD2D.sim.S.mons=[];HD2D.sim.H.tg=100;HD2D.sim.S.godMode=true");
  await key('Digit5','5'); await check("!document.querySelector('#gwiwangCutin').hidden");
  await check("HD2D.sim.H.T && !HD2D.sim.H.action");
  await run("HD2D.sim.H.hp=0; HD2D.sim.H.dead=0.1;HD2D.sim.S.ev.push({type:'death'})");
  await check("!document.querySelector('#death').hidden"); await snap('12-death'); await click('#deathBtn');
  await check("HD2D.sim.S.map.id==='town' && !HD2D.busy && !HD2D.sim.H.dead");
  await send('Page.reload',{ignoreCache:true}); await check("!!window.HD2D && !document.querySelector('#picker').hidden");
  await click('[data-launch=resume]');
  assert(await run("HD2D.sim.H.ultCd>0 && HD2D.progress.character.eq.weapon===3 && HD2D.progress.character.mats.potion===4"));
  assert.deepEqual(await run("[localStorage.getItem('pxrpg3.save'),localStorage.getItem('hd2dDemo.v1')]"),['main-marker','legacy-marker']);
  assert.deepEqual(errors,[]);
  console.log('v4.3 picker/save isolation + four jobs + 4 viewports + touch/controls + gameplay HUD and services + screenshots passed');
} finally {
  ws?.close();
  const exited = browser.exitCode === null && browser.signalCode === null
    ? new Promise(resolve => browser.once('exit', resolve)) : Promise.resolve();
  browser.kill();
  await exited;
  await rm(profile, { recursive: true, force: true });
}
