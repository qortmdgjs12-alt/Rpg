/**
 * CutsceneTrack(JSON, schemaVersion 1) 재생기. DOM·Three.js 독립, 고정 틱 구동.
 * 규칙(BOSS_CONTRACT_DRAFT §5):
 *   1. 트랙은 경과 틱으로만 평가한다(실시간 프레임율과 무관).
 *   2. 컷신은 게임 상태를 직접 바꾸지 않는다. 종료 시 `cutscene_end`로 endState를 **한 번만** 넘긴다.
 *   3. 스킵과 정상 종료는 같은 `cutscene_end`(endState + finalSample)를 낸다.
 * 카메라 rig 이름은 렌더 계층이 해석한다. 이 모듈은 {from, to, u}만 샘플링한다.
 */
import { DT } from './clock.js';
import { msToOffsetTicks, msToTicks } from './boss-spec.js';

const MS_PER_TICK = DT * 1000;
const LANES = ['actors', 'fx', 'audio', 'text'];
const EASE = {
  linear: p => p,
  smooth: p => p * p * (3 - 2 * p),
  easeOut: p => 1 - (1 - p) * (1 - p),
  easeIn: p => p * p,
};

function fail(raw, message) {
  throw new Error('CutsceneTrack ' + (raw?.id ?? '?') + ': ' + message);
}

export function normalizeCutsceneTrack(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('CutsceneTrack must be an object');
  if (raw.schemaVersion !== 1) fail(raw, 'schemaVersion must be 1');
  if (typeof raw.id !== 'string' || !raw.id) fail(raw, 'requires id');
  if (!(raw.durationMs > 0)) fail(raw, 'durationMs must be > 0');
  const durationTicks = msToTicks(raw.durationMs);
  const at = (ms, label) => {
    if (!Number.isFinite(ms) || ms < 0 || ms > raw.durationMs) fail(raw, label + ' tMs out of range: ' + ms);
    return msToOffsetTicks(ms);
  };
  const shots = (raw.shots ?? []).map(s => {
    if ((s.method === 'video' || s.method === 'hybrid') && (!s.videoRef || !s.fallback)) fail(raw, 'shot ' + s.id + ' video/hybrid needs videoRef and fallback');
    if (!(s.endMs > s.startMs)) fail(raw, 'shot ' + s.id + ' needs startMs < endMs');
    return { id: s.id, startTick: at(s.startMs, 'shot'), endTick: at(s.endMs, 'shot'), method: s.method ?? 'realtime' };
  });
  const tracks = raw.tracks ?? {};
  const camera = (tracks.camera ?? []).map(k => ({ tick: at(k.tMs, 'camera'), rig: k.rig, ease: k.ease ?? 'linear' }));
  camera.sort((a, b) => a.tick - b.tick);
  if (camera.length && camera[0].tick !== 0) fail(raw, 'camera track must start at 0');
  const screen = (tracks.screen ?? []).map(o => ({ tick: at(o.tMs, 'screen'), op: o.op, durationTicks: msToTicks(o.durationMs ?? 1) }));
  screen.sort((a, b) => a.tick - b.tick);
  for (const o of screen) if (!['letterbox', 'fadeToBlack', 'fadeFromBlack', 'flash'].includes(o.op)) fail(raw, 'unknown screen op ' + o.op);
  const cues = [];
  for (const lane of LANES) {
    for (const entry of tracks[lane] ?? []) cues.push({ tick: at(entry.tMs, lane), lane, entry });
  }
  for (const k of camera) cues.push({ tick: k.tick, lane: 'camera', entry: { rig: k.rig, ease: k.ease } });
  for (const o of screen) cues.push({ tick: o.tick, lane: 'screen', entry: { op: o.op, durationMs: Math.round(o.durationTicks * MS_PER_TICK) } });
  cues.sort((a, b) => a.tick - b.tick);
  const end = raw.endState;
  if (!end || typeof end.carId !== 'string' || !Number.isFinite(end.heroPos?.x) || !Number.isFinite(end.heroPos?.z)) {
    fail(raw, 'endState requires carId and heroPos {x,z}');
  }
  return Object.freeze({
    schemaVersion: 1,
    id: raw.id,
    durationTicks,
    skippable: raw.skippable !== false,
    skipAfterTicks: msToOffsetTicks(raw.skipAfterMs ?? 0),
    inputLock: raw.inputLock ?? 'full',
    shots,
    camera,
    screen,
    cues,
    endState: Object.freeze(JSON.parse(JSON.stringify(end))),
    rigProfiles: raw.rigProfiles ?? {},
    reducedMotion: raw.reducedMotion ?? null,
  });
}

/** 접근성: 대체 트랙이 있으면 그것을, 없으면 흔들림·플래시를 제거한 사본을 쓴다. */
export function resolveCutsceneTrack(raw, { reducedMotion = false, library = {} } = {}) {
  if (!reducedMotion) return normalizeCutsceneTrack(raw);
  const replacement = raw.reducedMotion?.replaceTrack && library[raw.reducedMotion.replaceTrack];
  if (replacement) return normalizeCutsceneTrack(replacement);
  const stripped = JSON.parse(JSON.stringify(raw));
  stripped.tracks.fx = (stripped.tracks.fx ?? []).filter(f => !/shake/.test(f.fxId));
  stripped.tracks.screen = (stripped.tracks.screen ?? []).filter(o => o.op !== 'flash');
  stripped.tracks.camera = (stripped.tracks.camera ?? []).map(k => ({ ...k, shake: undefined }));
  return normalizeCutsceneTrack(stripped);
}

function cameraAt(camera, tick) {
  if (!camera.length) return { from: null, to: null, u: 1 };
  let i = 0;
  while (i + 1 < camera.length && camera[i + 1].tick <= tick) i += 1;
  const a = camera[i];
  const b = camera[i + 1];
  if (!b) return { from: a.rig, to: a.rig, u: 1 };
  if (b.ease === 'cut' || b.rig === a.rig) return { from: a.rig, to: b.rig, u: b.rig === a.rig ? 1 : 0 };
  const span = Math.max(1, b.tick - a.tick);
  const p = Math.min(1, Math.max(0, (tick - a.tick) / span));
  return { from: a.rig, to: b.rig, u: (EASE[b.ease] ?? EASE.linear)(p) };
}

function screenAt(screen, tick) {
  let letterbox = 0;
  let fade = 0;
  let flash = 0;
  let lbIndex = 0;
  for (const o of screen) {
    const p = Math.min(1, Math.max(0, (tick - o.tick) / o.durationTicks));
    const started = tick >= o.tick;
    if (o.op === 'letterbox') {
      const from = lbIndex % 2 === 0 ? 0 : 1;
      if (started) letterbox = from + ((1 - from) - from) * p;
      lbIndex += 1;
    } else if (o.op === 'fadeToBlack' && started) {
      fade = p;
    } else if (o.op === 'fadeFromBlack' && started) {
      fade = 1 - p;
    } else if (o.op === 'flash' && started) {
      flash = Math.max(flash, 1 - p);
    }
  }
  return { letterbox, fade, flash };
}

/** 틱 t에서의 연속 상태(카메라 구간·화면 효과·샷). 순수 함수. */
export function sampleCutscene(track, tick) {
  const shot = track.shots.find(s => tick >= s.startTick && tick < s.endTick) ?? null;
  return {
    tick,
    tMs: Math.round(tick * MS_PER_TICK),
    shot: shot ? shot.id : null,
    camera: cameraAt(track.camera, tick),
    screen: screenAt(track.screen, tick),
  };
}

export function createCutscenePlayer(track) {
  let t = 0;
  let started = false;
  let done = false;
  let cueIndex = 0;

  function finish(skipped) {
    done = true;
    return {
      type: 'cutscene_end',
      trackId: track.id,
      skipped,
      endState: track.endState,
      finalSample: sampleCutscene(track, track.durationTicks),
    };
  }

  function start() {
    if (started) return [];
    started = true;
    return [{ type: 'cutscene_start', trackId: track.id, inputLock: track.inputLock, skippable: track.skippable, durationTicks: track.durationTicks }];
  }

  function step() {
    if (!started || done) return [];
    const ev = [];
    while (cueIndex < track.cues.length && track.cues[cueIndex].tick <= t) {
      const { lane, entry } = track.cues[cueIndex];
      ev.push({ type: 'cutscene_cue', trackId: track.id, lane, tick: t, ...entry });
      cueIndex += 1;
    }
    t += 1;
    if (t >= track.durationTicks) {
      // 종료 틱에 걸린 큐(예: 마지막 카메라 키)도 정상 종료에서는 발사한다
      while (cueIndex < track.cues.length && track.cues[cueIndex].tick <= t) {
        const { lane, entry } = track.cues[cueIndex];
        ev.push({ type: 'cutscene_cue', trackId: track.id, lane, tick: t, ...entry });
        cueIndex += 1;
      }
      ev.push(finish(false));
    }
    return ev;
  }

  function skip() {
    if (!started || done || !track.skippable || t < track.skipAfterTicks) return [];
    return [finish(true)];
  }

  return {
    track,
    start,
    step,
    skip,
    sample: () => sampleCutscene(track, t),
    get tick() { return t; },
    get done() { return done; },
    get canSkip() { return started && !done && track.skippable && t >= track.skipAfterTicks; },
  };
}
