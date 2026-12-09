/**
 * 보스 조우 진행기: 등장 컷신(intro) → 전투(fight) → 승리(victory).
 * 보스·컷신은 데이터(JSON)만 받는다. DOM·Three.js 독립, 고정 틱.
 *  - 컷신 중 보스는 dormant(행동·피해 없음). 종료/스킵 시 `encounter_handoff {endState}`를 한 번만 낸다.
 *  - 호출자(전투 시뮬)는 handoff의 endState로 영웅 위치·객차·카메라 모드를 적용하고, 매 틱 step(hero)를 부른다.
 *  - 보스 피해는 hitBoss(), 영웅 피해는 반환 이벤트 `boss_hit_hero`를 호출자가 적용한다.
 */
import { createBoss } from './boss.js';
import { msToOffsetTicks, normalizeBossSpec } from './boss-spec.js';
import { createCutscenePlayer, resolveCutsceneTrack } from './cutscene.js';

export function createBossEncounter({ boss: bossRaw, intro: introRaw = null, seed, reducedMotion = false, library = {} }) {
  const spec = normalizeBossSpec(bossRaw);
  const track = introRaw ? resolveCutsceneTrack(introRaw, { reducedMotion, library }) : null;
  if (track) {
    const end = track.endState;
    const heroSpawn = spec.arena.spawns.hero;
    if (end.bossPhase && end.bossPhase !== spec.phases[0].id) {
      throw new Error('intro endState.bossPhase must be the first phase: ' + end.bossPhase);
    }
    if (end.heroPos.x !== heroSpawn.x || end.heroPos.z !== heroSpawn.z) {
      throw new Error('intro endState.heroPos must equal the arena hero spawn');
    }
  }
  const boss = createBoss(spec, { seed, dormant: true });
  const player = track ? createCutscenePlayer(track) : null;
  const S = { phase: 'idle', tick: 0, handoff: null, inputLock: 'none' };
  let pending = [];

  function beginFight(endState, ev) {
    boss.activate({ invulnerableTicks: msToOffsetTicks(endState?.invulnerableMs ?? 0) });
    S.phase = 'fight';
    S.inputLock = 'none';
    S.handoff = endState ?? null;
    ev.push({ type: 'encounter_handoff', endState: endState ?? null });
  }

  function consumeCutscene(events, ev) {
    for (const e of events) {
      ev.push(e);
      if (e.type === 'cutscene_end') beginFight(e.endState, ev);
    }
  }

  function start() {
    const ev = [];
    if (S.phase !== 'idle') return ev;
    if (player) {
      S.phase = 'intro';
      S.inputLock = track.inputLock;
      ev.push(...player.start());
    } else {
      beginFight(null, ev);
    }
    return ev;
  }

  function skipIntro() {
    const ev = [];
    if (S.phase !== 'intro') return ev;
    consumeCutscene(player.skip(), ev);
    return ev;
  }

  function step(hero) {
    S.tick += 1;
    const ev = pending;
    pending = [];
    if (S.phase === 'intro') {
      consumeCutscene(player.step(), ev);
    } else if (S.phase === 'fight') {
      for (const e of boss.step({ hero })) {
        ev.push(e);
        if (e.type === 'boss_defeated') S.phase = 'victory';
      }
    }
    return ev;
  }

  /** 영웅이 보스를 타격. 이벤트는 다음 step() 반환값에 합쳐진다. */
  function hitBoss(amount, opts) {
    if (S.phase !== 'fight') return { dealt: 0, blocked: true };
    const result = boss.applyDamage(amount, opts);
    for (const e of result.events) {
      pending.push(e);
      if (e.type === 'boss_defeated') S.phase = 'victory';
    }
    return { dealt: result.dealt, blocked: result.blocked };
  }

  return { S, spec, boss, player, start, step, skipIntro, hitBoss };
}
