/* =========================================================
   HD-2D v4.4.4 — 미니맵 · 지역 지도 · 길 안내 · 마을 귀환 · 방문 지역 빠른 이동
   - 길 안내는 실제 sim 충돌(영웅 발자국 5×4, 정적 충돌 캐시)로 A* 경로를 만들고,
     RouteController 가 "이동 입력"만 만든다. 위치를 직접 바꾸지 않는다.
   - 귀환·빠른 이동은 2초 시전 후 기존 App.go() 로만 이동한다. 시작과 완료 때 실제 상태를 다시 검사한다.
   - 방문 기록은 직업 슬롯의 선택 필드 character.visited 에만 저장한다 (다른 직업과 공유하지 않음).
   ========================================================= */
/* global DATA */
import { findRoute, RouteController } from './navigation.js';
import { MAPS, ZK, toL } from './maps.js';
import { QUESTS } from './progression.js';
import { npcDefinition } from './moonshade-forest/content.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const CAST_SECONDS = 2;
export const QUIET_SECONDS = 5;   // 최근 피해·공격 후 대기 (제안값)
/** 빠른 이동 착지점 (world metre). 없으면 맵의 기본 시작점 */
export const LANDING = { town: [0, 6.5, 'u'], ruins: [0, 8.6, 'u'] };
const REGION_ORDER = ['town', 'smithy', 'shop', 'alch', 'guild', 'chief', 'ruins', 'moonwood', 'mistmarsh', 'ironmine', 'frostpass'];

/** 저장된 진행에서 확실히 알 수 있는 방문만 이관한다 (추정 금지) */
export function migrateVisited(c) {
  const v = new Set(['town']);
  if (MAPS[c.map]) v.add(c.map);
  if (c.boss?.fenriKills > 0) v.add('ruins');
  for (const [id, q] of Object.entries(c.quests || {})) {
    const d = QUESTS[id];
    if (d && (d.type === 'kill' || d.type === 'interact') && (q.st === 'done' || (q.n || 0) > 0)) v.add(d.region || regionOfMonster(d.mon) || 'ruins');
  }
  return REGION_ORDER.filter(id => v.has(id)).concat([...v].filter(id => !REGION_ORDER.includes(id)));
}
function regionOfMonster(kind) {
  for (const M of Object.values(MAPS)) if ((M.monsters || []).includes(kind)) return M.id;
  return null;
}

export class Travel {
  constructor(app) {
    this.app = app;
    this.route = new RouteController({ arrival: 5, stuckSeconds: 1.1 });
    this.dest = null; this.cast = null; this.drawT = 0; this.statics = new Map();
    this.mini = $('miniMap'); this.chip = $('navChip'); this.castBar = $('castBar');
    this.mini.onclick = () => this.open();
    $('navCancel').onclick = () => this.stop('취소했어요');
    $('mapClose').onclick = () => this.close();
    $('mapCanvas').addEventListener('click', e => this.pickPoint(e));
    $('mapList').addEventListener('click', e => {
      const b = e.target.closest('[data-dest],[data-travel]');
      if (!b || b.disabled) return;
      if (b.dataset.travel) { this.close(); this.travel(b.dataset.travel); return; }
      const d = this.destinations()[+b.dataset.dest];
      if (d) { this.close(); this.guide(d); }
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.stop(); this.cancelCast(); } });
  }
  get sim() { return this.app.sim; }
  get character() { return this.app.progress.character; }
  get visited() {
    const c = this.character;
    if (!Array.isArray(c.visited)) c.visited = migrateVisited(c);
    return c.visited;
  }
  visit(id) {
    if (!MAPS[id] || this.visited.includes(id)) return;
    this.visited.push(id);
  }

  // ------------------------------------------------ 상태 검사
  /** 귀환·빠른 이동을 막는 이유 (없으면 ''). 실제 live 상태를 읽는다 */
  blocker() {
    const A = this.app, S = this.sim.S, H = this.sim.H;
    if (A.busy || !S.map) return '이동 중이에요';
    if (H.dead) return '쓰러진 상태에서는 이동할 수 없어요';
    if (A.ui.dlg || A.ui.progressPanel || !$('settings').hidden || A.ui.pickerOpen || !$('death').hidden) return '창을 닫은 뒤 이동할 수 있어요';
    if (S.gateClosed || (S.boss && !S.boss.dead)) return '보스전 중에는 이동할 수 없어요';
    if (A.progress.inCombat()) return '근처에 적이 있어요';
    if (S.mons.some(m => !m.dead && m.aggro)) return '적이 쫓아오고 있어요';
    if (S.tGame - (S.lastHurtAt ?? -99) < QUIET_SECONDS) return '최근에 피해를 입었어요';
    if (S.tGame - (S.lastActAt ?? -99) < QUIET_SECONDS) return '전투 직후에는 잠시 기다려 주세요';
    if (H.action || H.shadowAction || !['idle', 'walk'].includes(H.st)) return '동작이 끝난 뒤 이동할 수 있어요';
    return '';
  }
  manual() { const I = this.sim.S.input, K = I.keys || {}; return !!(I.jx || I.jy || Object.values(K).some(Boolean)); }

  // ------------------------------------------------ 길 안내 (안전 지역 전용)
  destinations() {
    const S = this.sim.S, M = S.map, list = [];
    if (!M) return list;
    const goal = this.questGoal();
    for (const o of M.interacts || []) {
      if (o.kind === 'enter') list.push({ label: o.bld.name, kind: '시설', x: o.x, y: o.y, r: o.guideRadius ?? Math.min(22, o.r * .7), quest: goal?.npc === o.bld.npc, mark: 'door' });
      else if (o.kind === 'read') list.push({ label: '이정표', kind: '안내', x: o.x, y: o.y, r: 18, mark: 'sign' });
      else if (o.kind === 'tablet') list.push({ label: '갈라진 석판', kind: '조사', x: o.x, y: o.y, r: 22, mark: 'sign' });
      else if (goal?.targets?.includes(o.id)) list.push({ label: o.label, kind: '의뢰 목표', x: o.x, y: o.y, quest: true, mark: 'sign' });
    }
    for (const n of S.npcs) if (n.talk) list.push({ label: n.name, kind: npcDefinition(n.kind) ? (M.forest ? '의뢰' : '상인·의뢰') : '주민', npc: n, x: n.x, y: n.y, r: 22, quest: goal?.npc === n.kind, mark: 'npc' });
    for (const e of M.exits || []) list.push({ label: e.label || MAPS[e.to]?.name, kind: '출입구 · ' + (MAPS[e.to]?.name || '여행 안내'), exit: e, x: e.x + e.w / 2, y: e.y + e.h / 2, quest: goal?.region === e.to, mark: 'exit' });
    return list.sort((a, b) => (b.quest - a.quest));
  }
  /** 추적 중인 퀘스트의 실제 목적지: 의뢰인 · 보고 대상 · 사냥 지역 */
  questGoal() {
    const P = this.app.progress, t = P?.quest.tracked();
    if (!t) return null;
    if (t.offer || t.s?.st === 'done') return { npc: t.q.giver, label: t.q.title };
    const ready = P.quest.forNpc(t.q.giver).some(o => o.id === t.id && o.kind === 'turnin');
    if (ready) return { npc: t.q.giver, label: t.q.title + ' · 보고' };
    if (t.q.type === 'talk') return { npc: t.q.npc, label: t.q.title };
    if (t.q.type === 'interact') return { region: t.q.region, targets: t.q.targets.filter(id => !t.s.targets?.includes(id)), label: t.q.title };
    if (t.q.type === 'kill') return { region: t.q.region || regionOfMonster(t.q.mon) || 'ruins', label: t.q.title };
    if (t.q.type === 'dispel' || t.q.type === 'collect') return { region: 'ruins', label: t.q.title };
    return { npc: t.q.giver, label: t.q.title };
  }
  guide(d) {
    const S = this.sim.S, M = S.map, H = this.sim.H;
    if (!M.safe) return this.app.ui.toast('길 안내는 마을과 실내에서 쓸 수 있어요. 전투 지역에서는 지도를 참고해 이동하세요.');
    if (H.dead || this.app.busy) return;
    const base = this.sim.heroWalkCache();
    const others = (M.exits || []).filter(e => e !== d.exit);
    // 의도하지 않은 다른 출입구를 지나지 않도록 그 영역을 막힌 곳으로 본다
    const isFree = (x, y) => base(x, y) && !others.some(e => x > e.x - 6 && x < e.x + e.w + 6 && y > e.y - 5 && y < e.y + e.h + 5);
    let goal = { x: d.npc ? d.npc.x : d.x, y: d.npc ? d.npc.y : d.y }, radius = d.r || 0;
    if (d.exit) {   // 출구 사각형 안에서 실제로 설 수 있는 가장 가까운 점
      const e = d.exit; let best = null;
      // 경계에서 6px 이상 안쪽 점을 우선한다 (도착 반경 안에서도 실제로 출구 판정에 들어가도록)
      const inner = (x, y) => Math.min(x - e.x, e.x + e.w - x, y - e.y, e.y + e.h - y) >= 6;
      for (let x = e.x + 2; x < e.x + e.w; x += 3) for (let y = e.y + 2; y < e.y + e.h; y += 3) {
        if (!isFree(x, y)) continue;
        if (!inner(x, y) && best?.inner) continue;
        const dd = Math.hypot(x - H.x, y - H.y), inside = inner(x, y);
        if (!best || (inside && !best.inner) || dd < best.d) best = { x, y, d: dd, inner: inside };
      }
      if (!best) return this.app.ui.toast('출입구까지 갈 수 있는 길을 찾지 못했어요');
      goal = best; radius = 0;
    }
    const r = findRoute({ bounds: M.bounds, isFree, start: { x: H.x, y: H.y }, goal, step: 8, goalRadius: radius, maxNodes: 20000, maxGrid: 60000 });
    if (!r.ok) return this.app.ui.toast(r.reason === 'start-blocked' ? '조금 움직인 뒤 다시 시도해 주세요' : '그곳까지 가는 길을 찾지 못했어요');
    this.cancelCast();
    this.dest = { ...d, goal, radius, rerouted: this.dest?.label === d.label ? this.dest.rerouted : false };
    this.route.set(r.points, M.id);
    this.showChip();
  }
  stop(message) {
    if (this.route.active) this.route.cancel('cancelled');
    this.dest = null; this.sim.S.input.nav = null; this.chip.hidden = true;
    if (message) this.app.ui.toast(message, 1200);
  }
  showChip() {
    this.chip.hidden = !this.dest;
    if (this.dest) $('navLabel').textContent = '길 안내 · ' + this.dest.label;
  }
  stepRoute(dt) {
    const S = this.sim.S, H = this.sim.H;
    if (!this.route.active) { S.input.nav = null; return; }
    if (this.dest?.npc) {   // 움직이는 NPC: 목표가 많이 움직였으면 경로를 다시 만든다 (제한적)
      const n = this.dest.npc;
      if (Math.hypot(n.x - this.dest.goal.x, n.y - this.dest.goal.y) > 40 && !this.dest.rerouted) { this.dest.rerouted = true; this.guide(this.dest); }
    }
    const res = this.route.tick({ x: H.x, y: H.y, mapId: S.map.id, dt, manual: this.manual(), dead: H.dead, paused: S.paused || this.app.busy,
      action: !!(H.action || H.shadowAction) || !['idle', 'walk'].includes(H.st), hidden: document.hidden });
    S.input.nav = res.active ? { jx: res.jx, jy: res.jy } : null;
    if (res.active) return;
    const d = this.dest;
    if (res.reason === 'arrived') {
      this.dest = null; this.chip.hidden = true;
      if (d && !d.exit) this.app.ui.toast(d.label + ' 도착' + (d.mark === 'door' || d.mark === 'npc' ? ' · 상호작용 버튼을 누르세요' : ''), 1600);
    } else if (res.reason === 'stuck' && d && !d.rerouted) { d.rerouted = true; this.guide(d); }
    else if (res.reason === 'stuck') this.stop('길이 막혀 안내를 멈췄어요');
    else { this.dest = null; this.chip.hidden = true; }   // 수동 조작·창 열기·맵 전환 등으로 취소
  }

  // ------------------------------------------------ 귀환 · 빠른 이동 (2초 시전)
  travel(id) {
    const S = this.sim.S;
    if (!MAPS[id]) return;
    if (id === S.map.id) return this.app.ui.toast('이미 이 지역에 있어요. 길 안내를 이용하세요.');
    if (!this.visited.includes(id)) return this.app.ui.toast('아직 방문하지 않은 지역이에요');
    const why = this.blocker();
    if (why) return this.app.ui.toast(why);
    this.stop();
    const H = this.sim.H;
    this.cast = { id, t: 0, x: H.x, y: H.y, map: S.map.id, hurt: S.lastHurtAt, act: S.lastActAt };
    this.castBar.hidden = false;
    $('castLabel').textContent = (id === 'town' ? '마을 귀환' : MAPS[id].name + '(으)로 이동');
    this.app.audio.sfx?.('ui_open', { vol: .5 });
  }
  recall() { this.travel('town'); }
  cancelCast(message) {
    if (!this.cast) return;
    this.cast = null; this.castBar.hidden = true;
    if (message) this.app.ui.toast(message, 1400);
  }
  stepCast(dt) {
    const c = this.cast; if (!c) return;
    const S = this.sim.S, H = this.sim.H;
    if (S.map.id !== c.map || H.dead || this.app.busy) return this.cancelCast('이동이 취소됐어요');
    if (S.paused) return;   // 창이 열려 있으면 진행을 멈춘다 (닫으면 이어서)
    if (this.manual() || Math.hypot(H.x - c.x, H.y - c.y) > 3) return this.cancelCast('움직여서 이동이 취소됐어요');
    if (S.lastHurtAt !== c.hurt) return this.cancelCast('피해를 입어 이동이 취소됐어요');
    if (S.lastActAt !== c.act) return this.cancelCast('공격해서 이동이 취소됐어요');
    c.t += dt;
    $('castFill').style.width = Math.min(100, c.t / CAST_SECONDS * 100) + '%';
    if (c.t < CAST_SECONDS) return;
    const why = this.blocker();   // 완료 시 다시 검사
    this.cancelCast(why || '');
    if (why) return;
    this.app.go(c.id, LANDING[c.id] || null);
  }

  // ------------------------------------------------ 프레임
  tick(dt) {
    this.stepRoute(dt);
    this.stepCast(dt);
    this.drawT -= dt;
    if (this.drawT <= 0) { this.drawT = .12; this.drawMini(); }   // 약 8Hz
  }
  onMap() { this.stop(); this.cancelCast(); this.drawT = 0; }

  // ------------------------------------------------ 그리기
  layout(M, w, h, pad = 4) {
    const [x0, y0, x1, y1] = M.bounds, bw = x1 - x0, bh = (y1 - y0) * ZK;
    const s = Math.min((w - pad * 2) / bw, (h - pad * 2) / bh);
    const ox = (w - bw * s) / 2, oy = (h - bh * s) / 2;
    return { s, p: (x, y) => [ox + (x - x0) * s, oy + (y - y0) * ZK * s], inv: (px, py) => [x0 + (px - ox) / s, y0 + (py - oy) / s / ZK] };
  }
  staticLayer(M, w, h) {
    const key = M.id + (M.forest ? ':forest' : '') + ':' + w + 'x' + h;
    if (this.statics.has(key)) return this.statics.get(key);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'), L = this.layout(M, w, h);
    const [a, b] = L.p(M.bounds[0], M.bounds[1]), [c, d] = L.p(M.bounds[2], M.bounds[3]);
    g.fillStyle = M.safe ? '#26302ccc' : '#2d2526cc'; g.fillRect(a, b, c - a, d - b);
    if (M.forest) {
      const line = (points, color, width) => {
        g.beginPath(); g.strokeStyle = color; g.lineWidth = Math.max(1, width * L.s);
        points.forEach(([x, , z], i) => g[i ? 'lineTo' : 'moveTo'](...L.p(...toL(x, z))));
        g.stroke();
      };
      line(M.forest.water.centerline, '#57959b', 90);
      for (const route of M.forest.routes) line(route.centerline, route.surface === 'bridge' ? '#e0b777' : '#a18c66', 28);
    }
    g.strokeStyle = '#e1d7be40'; g.lineWidth = 1; g.strokeRect(a + .5, b + .5, c - a - 1, d - b - 1);
    g.fillStyle = '#0b0d10d9';
    for (const o of M.colliders) {
      if (o.rx) { const [x, y] = L.p(o.x, o.y); g.beginPath(); g.ellipse(x, y, Math.max(1, o.rx * L.s), Math.max(1, o.ry * ZK * L.s), 0, 0, 6.29); g.fill(); }
      else { const [x, y] = L.p(o.x, o.y); g.fillRect(x, y, Math.max(1, o.w * L.s), Math.max(1, o.h * ZK * L.s)); }
    }
    this.statics.set(key, cv);
    return cv;
  }
  paint(g, w, h, big) {
    const S = this.sim.S, M = S.map, H = this.sim.H;
    if (!M) return;
    g.clearRect(0, 0, w, h);
    g.drawImage(this.staticLayer(M, w, h), 0, 0);
    const L = this.layout(M, w, h), u = big ? 2 : 1, goal = this.questGoal();
    const dot = (x, y, r, fill, stroke) => { const [px, py] = L.p(x, y); g.beginPath(); g.arc(px, py, r, 0, 6.29); g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); } };
    // 출입구 · 문 · 게이트
    for (const e of M.exits || []) {
      const [x, y] = L.p(e.x, e.y), quest = goal?.region === e.to;
      g.fillStyle = quest ? '#f0d48c' : '#e3d2ad'; g.fillRect(x, y, Math.max(3, e.w * L.s), Math.max(3, e.h * ZK * L.s));
      if (big) { g.font = '600 11px "Noto Sans KR",sans-serif'; g.fillStyle = '#eee9df'; g.textAlign = 'center'; g.fillText('→ ' + (MAPS[e.to]?.name || e.label), x + e.w * L.s / 2, y - 4); }
    }
    if (M.gate && S.gateClosed) { const [x, y] = L.p(M.gate.x, M.gate.y); g.fillStyle = '#d0605a'; g.fillRect(x, y, M.gate.w * L.s, Math.max(2, M.gate.h * ZK * L.s)); }
    for (const o of M.interacts || []) {
      const quest = (o.bld && goal?.npc === o.bld.npc) || goal?.targets?.includes(o.id);
      if (o.objective && !quest) continue;
      const [x, y] = L.p(o.x, o.y), r = (quest ? 3 : 2.2) * u;
      g.fillStyle = quest ? '#f0d48c' : '#c8b784'; g.fillRect(x - r, y - r, r * 2, r * 2);
      if (big && o.bld) { g.font = '11px "Noto Sans KR",sans-serif'; g.fillStyle = '#eee9df'; g.textAlign = 'center'; g.fillText(o.bld.name, x, y - 7); }
    }
    for (const n of S.npcs) dot(n.x, n.y, 1.6 * u, goal?.npc === n.kind ? '#f0d48c' : '#b0c4c8');
    for (const m of S.mons) if (!m.dead) dot(m.x, m.y, (m.boss ? 3.4 : 1.7) * u, m.boss ? '#ff5a4a' : '#d0605a');
    // 경로
    if (this.route.active) {
      g.strokeStyle = '#f0d48c'; g.lineWidth = big ? 2 : 1.2; g.setLineDash(big ? [5, 4] : [3, 2]); g.beginPath();
      const [hx, hy] = L.p(H.x, H.y); g.moveTo(hx, hy);
      for (const p of this.route.points.slice(this.route.index)) { const [x, y] = L.p(p.x, p.y); g.lineTo(x, y); }
      g.stroke(); g.setLineDash([]);
    }
    // 나
    const [hx, hy] = L.p(H.x, H.y), [vx, vy] = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] }[H.dir] || [0, -1], k = 3.4 * u;
    g.beginPath(); g.moveTo(hx + vx * k * 1.4, hy + vy * k * 1.4); g.lineTo(hx - vy * k - vx * k * .6, hy + vx * k - vy * k * .6); g.lineTo(hx + vy * k - vx * k * .6, hy - vx * k - vy * k * .6); g.closePath();
    g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = '#101317'; g.lineWidth = 1; g.stroke();
  }
  drawMini() {
    if (!this.sim.S.map || this.mini.hidden) return;
    const cv = this.mini.querySelector('canvas'), g = cv.getContext('2d');
    this.paint(g, cv.width, cv.height, false);
  }

  // ------------------------------------------------ 지역 지도
  get isOpen() { return !$('mapPanel').hidden; }
  open() {
    const A = this.app;
    if (A.busy || !A.sim.S.map || A.sim.H.dead || A.ui.pickerOpen) return;
    A.ui.closeProgress(); A.ui.closeSettings(); A.ui.cancelAim();
    this.stop(); this.cancelCast();
    A.sim.S.paused = true;
    $('mapPanel').hidden = false; A.ui.syncOverlay();
    A.audio.sfx?.('ui_open', { vol: .7 });
    this.render();
  }
  close() {
    if (!this.isOpen) return;
    $('mapPanel').hidden = true; this.app.ui.syncOverlay();
    const A = this.app;
    if (!A.ui.dlg && !A.ui.progressPanel && $('settings').hidden && !A.ui.pickerOpen) A.sim.S.paused = false;
  }
  render() {
    const S = this.sim.S, M = S.map;
    $('mapTitle').textContent = M.name; $('mapCrumb').textContent = (M.sub || '') + (M.safe ? ' · 안전 지역' : ' · 전투 지역');
    const goal = this.questGoal(), dests = this.destinations(), why = this.blocker() || '';
    const rows = dests.map((d, i) => `<button class="itemPick" data-dest="${i}" ${M.safe ? '' : 'disabled'}><span>${d.quest ? '◆ ' : ''}${esc(d.label)}<small>${esc(d.kind)}</small></span><em>${M.safe ? '길 안내' : ''}</em></button>`).join('');
    const regions = REGION_ORDER.concat(Object.keys(MAPS).filter(id => !REGION_ORDER.includes(id))).filter(id => MAPS[id]).map(id => {
      const seen = this.visited.includes(id), here = id === S.map.id;
      const state = here ? '현재 위치' : !seen ? '미방문' : why ? why : '2초 시전';
      return `<button class="itemPick" data-travel="${id}" ${here || !seen || why ? 'disabled' : ''}><span>${goal?.region === id ? '◆ ' : ''}${esc(MAPS[id].name)}<small>${MAPS[id].safe ? '안전' : '전투'} · ${esc(state)}</small></span><em>${here ? '' : seen ? (id === 'town' ? '귀환' : '이동') : '🔒'}</em></button>`;
    }).join('');
    $('mapList').innerHTML = `${goal ? `<p class="sectionNote">추적 중 · ${esc(goal.label)}</p>` : ''}
      <h3>${M.safe ? '목적지' : '이 지역'}</h3>${rows || '<p class="sectionNote">표시할 목적지가 없어요.</p>'}
      ${M.safe ? '' : '<p class="sectionNote">전투 지역에서는 자동 이동을 쓰지 않아요.</p>'}
      <h3>지역 이동 <small>방문한 곳</small></h3>${regions}`;
    const cv = $('mapCanvas'), r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(160, Math.round(r.width * dpr)), h = Math.max(120, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    this.paint(cv.getContext('2d'), w, h, true);
  }
  pickPoint(e) {
    const S = this.sim.S, M = S.map;
    if (!M.safe) return this.app.ui.toast('전투 지역에서는 자동 이동을 쓰지 않아요');
    const cv = $('mapCanvas'), r = cv.getBoundingClientRect();
    const L = this.layout(M, cv.width, cv.height);
    const [x, y] = L.inv((e.clientX - r.left) / r.width * cv.width, (e.clientY - r.top) / r.height * cv.height);
    if (!this.sim.heroWalkCache()(x, y)) return this.app.ui.toast('갈 수 없는 곳이에요');
    this.close();
    this.guide({ label: '지정한 위치', kind: '지점', x, y, r: 6 });
  }
}
export { toL };
