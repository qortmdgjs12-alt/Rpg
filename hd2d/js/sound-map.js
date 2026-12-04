/* =========================================================
   v4.4 사운드 연결 — 기존 sim 이벤트를 음원에 매핑한다 (판정·타이밍 변경 없음)
   원칙: 한 이벤트에는 한 소리. 파일이 준비되면 파일, 아니면 그 자리에서만 기존 합성음.
   ========================================================= */
const JOB_SFX = {
  hanma: ['punch_left', 'punch_right', 'clap', 'collapse', 'charge', 'charge_impact', 'barrage', 'heartbeat', 'awakening_blast', 'dodge'],
  ironblood: ['sword_swing', 'sword_hit', 'parry', 'charge', 'iron_awake', 'dodge'],
  arca: ['mana_bolt', 'gravity', 'blink', 'time_warp', 'arca_awake', 'dodge'],
  heukyeong: ['dagger', 'shadow_step', 'shadow_awake', 'dodge'],
};
const SYSTEM_SFX = ['ui_click', 'ui_open', 'loot', 'legendary', 'levelup', 'quest_complete', 'forge', 'heal', 'death', 'wolf_roar'];
/** 지역 → BGM. 보스가 살아 있으면 boss */
export function musicFor(app) {
  const S = app.sim?.S, map = S?.map;
  if (!map) return null;
  if (map.id === 'ruins') return S.boss && !S.boss.dead && !app.sim.H.dead ? 'boss' : 'ruins';
  if (map.region) return 'ruins';   // v4.4.5 사냥터: 기존 전투 지역 곡 (지역별 신규 곡은 아직 없음)
  if (map.id === 'town') return 'village';
  return 'interior';
}

export class SoundDirector {
  constructor(app) { this.app = app; this.A = app.audio; this.dashSeen = null; }
  preloadJob(id) { this.A.preload([...SYSTEM_SFX, ...(JOB_SFX[id] || [])]); }
  /** 파일 효과음이 막 나갔다면(80ms) 같은 순간의 일반 타격 합성음은 생략 — 겹침 방지 */
  recent() { return performance.now() - this.A.lastFile < 80; }
  event(e) {
    const A = this.A, app = this.app, job = app.sim.job.id, H = app.sim.H;
    const play = (id, fallback, o = {}) => A.sfx(id, { fallback, ...o });
    switch (e.type) {
      // ---------- 공통 전투
      case 'hit':
        if (e.meleeBeat) return;   // 귀왕 연타는 fist 이벤트가 담당 (기존과 같음)
        if (job === 'ironblood' && !e.magic) return play('sword_hit', () => A.hit(e.power, e.crit), { vol: .8 });
        if (!this.recent()) A.hit(e.power, e.crit);
        return;
      case 'roar': return play('wolf_roar', () => A.roar(), { vol: .9 });
      case 'bossSpawn': return play('wolf_roar', () => A.roar());
      case 'fenriLaunch':
        return play('charge', () => A.whoosh(), { vol: .70, rate: e.kind === 'leap' ? .8 : 1 });
      case 'fenriImpact':
        if (e.area.kind === 'roar') return play('wolf_roar', () => A.roar(), { vol: .87, rate: e.phase === 3 ? .83 : .97 });
        if (e.area.kind === 'frost' || e.area.kind === 'spikes') return play('mana_bolt', () => A.whoosh(), { vol: .54, rate: e.area.kind === 'frost' ? .7 : 1.28 });
        if (e.area.kind === 'leap') return play('collapse', () => A.quake(), { vol: .8 });
        return play('wolf_bite', () => A.whoosh(), { vol: .72 });
      case 'dash':
        if (e.skill && job === 'ironblood') return play('charge', () => A.whoosh());
        return play('dodge', () => A.whoosh(), { vol: .8 });
      case 'awake':
        if (!e.on) return;
        if (job === 'ironblood') return play('iron_awake', () => A.awake());
        if (job === 'arca') return play('arca_awake', () => A.awake());
        if (job === 'heukyeong') return play('shadow_awake', () => A.awake());
        if (job === 'hanma') return;   // 귀왕 각성은 혈염폭발 착지음(awakening_blast)으로 한 번만
        return A.awake();
      // ---------- 철혈
      case 'ironSlash': return play('sword_swing', () => A.whoosh(), { rate: e.heavy ? .9 : 1 });
      case 'blade': return play('sword_swing', () => A.whoosh(), { rate: .82 });
      case 'guard': return play('sword_hit', () => A.clang(), { vol: .55, rate: .8 });
      case 'parry': return play('parry', () => A.clang());
      // ---------- 아르카 (본편 ARCA_COMBAT 주문 시작 이벤트)
      case 'swing': if (e.job === 'arca') play('mana_bolt', () => A.whoosh(), { vol: .8 }); return;
      case 'skill':
        if (e.job !== 'arca') return;
        if (e.k === 'Q') return play('gravity', () => A.quake());
        if (e.k === 'W') return play('blink', () => A.whoosh());
        if (e.k === 'E') return play('time_warp', () => A.whoosh());
        return;
      // ---------- 흑영
      case 'shadowFx':
        if (e.kind === 'slash') return play('dagger', () => A.whoosh(), { vol: .85 });
        if (e.kind === 'ambush') return play('dagger', () => A.whoosh(), { rate: .82, vol: 1 });
        if (e.kind === 'smoke' || e.kind === 'domain') return play('shadow_step', () => A.whoosh(), { vol: .8 });
        if (e.kind === 'clone' && H.shadowAction?.key === 'W' && this.dashSeen !== H.shadowAction) { this.dashSeen = H.shadowAction; return play('shadow_step', () => A.whoosh()); }
        return;
      // ---------- 귀왕
      case 'fist':
        if (job !== 'hanma') return A.fist(e.hand, e.heavy);
        if (H.action?.key === 'E') return play('barrage', () => A.fist(e.hand, e.heavy), { vol: .9, gap: .02 });   // 사방멸격 연속 타격
        if (e.heavy) return play('clap', () => A.fist(e.hand, true));                                              // 폭쇄연격 마지막 박수
        return play(e.hand > 0 ? 'punch_right' : 'punch_left', () => A.fist(e.hand, false), { gap: .02 });         // 3연타·5연타 개별 타격
      case 'berserkWindup':
        if (e.key === 'W') return play('charge', () => A.whoosh());
        if (e.key === 'R') return play('heartbeat', () => A.whoosh());                                             // 컷인 심장박동 (BGM 감쇠는 duck)
        return;
      case 'berserkDash': return play('charge', () => A.whoosh(), { gap: .12, rate: 1 + e.stage * .06 });           // 귀신삼격 돌진 1·2·3단
      case 'berserkImpact':
        if (e.kind === 'gal') return play('collapse', () => A.fist(0, true));                                       // 붕괴타격 정권 + 지면 파괴
        if (e.kind === 'charge') return play('charge_impact', null, { gap: .06 });                                   // 귀신삼격 충돌
        if (e.kind === 'wall') return play('charge_impact', () => A.quake(), { rate: .85 });
        if (e.kind === 'stomp') return play('collapse', () => A.quake(), { vol: .85, rate: 1.12 });                  // 사방멸격 마지막 충격파
        if (e.kind === 'launch') return play('charge', () => A.quake(), { rate: .78 });
        if (e.kind === 'meteor') return play('awakening_blast', () => A.quake());                                    // 혈염폭발 착지 1회
        return;
      case 'colBurst':   // 붕괴타격 균열 — collapse 파일이 지면 파괴음을 포함. 파일이 없을 때만 기존 합성음
        if (e.i === 0 && !A.sfxCache.get('collapse')) A.quake();
        return;
      // ---------- 시스템
      case 'heal': return play('heal', null, { vol: .8 });
      case 'death': return play('death');
      case 'loot': return e.legend ? play('legendary') : play('loot', null, { vol: .8 });
      case 'banner':
        if (e.title === '퀘스트 완료') return play('quest_complete');
        if (/^Lv\. ?\d+/.test(e.title || '')) return play('levelup');
        return;
    }
  }
}
