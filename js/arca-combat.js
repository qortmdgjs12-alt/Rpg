'use strict';
/* 아르카 주문 판정. 장판·투사체 데이터만 만들어 렌더러에 전달한다. */
const ARCA_COMBAT = (() => {
  const rangeScale = hero => hero.T ? 1.22 : 1;
  const powerScale = hero => (hero.T ? 1.30 : 1) * (1 + hero.stack * .05);
  const drain = flags => flags.infinite_tome && flags.infinite_tome_s ? 3.85 : 7;
  const cooldown = flags => flags.time_sovereign ? (flags.time_sovereign_s ? .68 : .8) : 1;

  function create(api) {
    const effects = { orbs: [], zones: [], flashes: [] };
    const { hero, world, flags, scaleSkill, stats, damage, moveBody, boxFree, toast, release, dispel } = api;

    function reset() {
      for (const list of Object.values(effects)) list.length = 0;
    }

    // Check the entire path in short steps, including diagonals and locked gates.
    function sweep(x, y, tx, ty, pass) {
      const count = Math.ceil(Math.hypot(tx - x, ty - y) / 2);
      let last = { x, y };
      for (let i = 1; i <= count; i++) {
        const next = { x: x + (tx - x) * i / count, y: y + (ty - y) * i / count };
        if (!pass(next.x, next.y)) return { ...last, clear: false };
        last = next;
      }
      return { ...last, clear: true };
    }
    const clear = (x, y, tx, ty) => sweep(x, y, tx, ty, (px, py) => boxFree(px, py, 1, 1)).clear;
    function face(dx, dy) {
      if (Math.abs(dx) + Math.abs(dy) < .001) return;
      const h = hero();
      h.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'l' : 'r') : (dy < 0 ? 'u' : 'd');
      if (h.dir === 'l' || h.dir === 'r') h.face = h.dir === 'l' ? -1 : 1;
    }

    function aim(key, requested) {
      const h = hero();
      const range = ARCA_DATA.skills[key].range * rangeScale(h);
      let point = requested;
      const [dx, dy] = api.direction(h.dir);
      if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) {
        let distance = range;
        for (const m of world().mons) {
          if (m.dead) continue;
          const d = Math.hypot(m.x - h.x, m.y - h.y);
          if (d < distance && clear(h.x, h.y, m.x, m.y)) { point = m; distance = d; }
        }
        if (!Number.isFinite(point?.x)) point = { x: h.x + dx * (key === 'A' ? range : 65), y: h.y + dy * (key === 'A' ? range : 65) };
      }
      const distance = Math.hypot(point.x - h.x, point.y - h.y);
      const ratio = Math.min(1, range / (distance || 1));
      return sweep(h.x, h.y, h.x + (point.x - h.x) * ratio, h.y + (point.y - h.y) * ratio,
        (x, y) => boxFree(x, y, 1, 1));
    }

    function armCast(state, target) {
      const h = hero();
      h.st = state; h.t = 0; h.hitDone = false;
      h.vx = h.vy = 0; h.arcTarget = target;
      if (target) face(target.x - h.x, target.y - h.y);
    }

    function basic() { armCast('atk', aim('A')); }

    function blinkTarget() {
      const h = hero(), r = ARCA_DATA.skills.W.range;
      let [dx, dy] = api.inputDirection();
      if (Math.hypot(dx, dy) < .15) [dx, dy] = api.direction(h.dir);
      const length = Math.hypot(dx, dy);
      const map = world().map;
      return sweep(h.x, h.y, h.x + dx / length * r, h.y + dy / length * r, (x, y) =>
        boxFree(x, y, 5, 4) && !map.exits.some(e => x > e.x && x < e.x + e.w && y > e.y && y < e.y + e.h + 4));
    }

    const spellCost = (key, build) => (ARCA_DATA.skills[key]?.cost || 0) * (build.infinite_tome ? .8 : 1);
    const canAfford = (key, build = flags()) => hero().tg + 1e-9 >= spellCost(key, build);

    function cast(key, requested) {
      const h = hero(), skill = ARCA_DATA.skills[key], build = flags();
      if (!canAfford(key, build)) { toast('마력이 부족해요'); return; }
      const target = key === 'W' ? blinkTarget() : key === 'Q' ? aim('Q', requested) : null;
      if (key === 'W' && Math.hypot(target.x - h.x, target.y - h.y) < 4) { toast('이 방향으로 도약할 수 없어요'); return; }
      h.tg = Math.max(0, h.tg - spellCost(key, build));
      h.cd[key] = skill.cd * cooldown(build);
      if (key === 'Q') armCast('q', target);
      else if (key === 'W') {
        const start = { x: h.x, y: h.y };
        armCast('blink', target);
        h.x = target.x; h.y = target.y;
        h.inv = Math.max(h.inv, .32);
        effects.flashes.push({ kind: 'blink', ...start, tx: h.x, ty: h.y, t: 0, life: .32 });
      } else {
        armCast('e');
        slowField(h.x, h.y, 4, true);
        if (build.time_sovereign && build.time_sovereign_s) {
          effects.zones.push({ kind: 'timeEcho', x: h.x, y: h.y, radius: 65 * rangeScale(h), life: 3.5, t: 0 });
        }
      }
    }

    function skillMult(key) {
      return ARCA_DATA.skills[key].mult * scaleSkill(key);
    }
    function fire(target) {
      const h = hero();
      let dx = target.x - h.x, dy = target.y - h.y, length = Math.hypot(dx, dy);
      if (length < 1) { [dx, dy] = api.direction(h.dir); length = 1; }
      effects.orbs.push({
        x: h.x, y: h.y, vx: dx / length * 246, vy: dy / length * 246,
        radius: (h.T ? 8 : 6), distance: ARCA_DATA.skills.A.range * rangeScale(h), mult: skillMult('A'),
      });
    }

    function gravity(target) {
      const h = hero(), build = flags(), radius = 41 * rangeScale(h);
      const zone = { x: target.x, y: target.y, radius, t: 0 };
      if (h.T && build.starfall) {
        effects.zones.push({ ...zone, kind: 'meteor', radius: radius * 1.16, life: .60, mult: skillMult('Q') * 1.83, damageAt: .53 });
        if (build.starfall_s) effects.zones.push({
          ...zone, kind: 'echo', radius: radius * .92, life: 1.03, damageAt: .93, mult: skillMult('Q') * .68,
        });
      } else if (build.event_horizon) {
        const pulses = build.event_horizon_s ? 6 : 4;
        effects.zones.push({ ...zone, kind: 'blackhole', life: pulses * .43 + .05, next: .36,
          radius: radius * (build.event_horizon_s ? 1.2 : 1), mult: skillMult('Q') * .39 });
      } else {
        effects.zones.push({ ...zone, kind: 'gravity', life: .56, mult: skillMult('Q'), damageAt: .50 });
        if (build.time_sovereign) effects.zones.push({
          ...zone, kind: 'echo', radius: radius * .82, life: 1.12, damageAt: 1.05, mult: skillMult('Q') * .48,
        });
      }
    }

    // Never influence the mandatory boss transition or its protected entrance.
    function protectedPhase(m) {
      return m.boss && (m.phaseLock || m.invuln > 0 || (m.ai.phase === 1 && m.hp < m.max * .5));
    }
    function within(m, x, y, radius) {
      if (m.dead) return false;
      const contactX = m.bw ? Math.max(m.x - m.bw, Math.min(x, m.x + m.bw)) : m.x;
      const contactY = m.bd ? Math.max(m.y - m.bd, Math.min(y, m.y + m.bd)) : m.y;
      return Math.hypot(contactX - x, contactY - y) <= radius && clear(x, y, contactX, contactY);
    }

    function slowField(x, y, life, breakRage, radius = 65 * rangeScale(hero())) {
      effects.zones.push({ kind: 'time', x, y, radius, life, t: 0 });
      if (breakRage) for (const m of world().mons) {
        if (m.rage && !protectedPhase(m) && within(m, x, y, radius)) dispel(m);
      }
    }

    function tempo(m) {
      if (protectedPhase(m)) return 1;
      const affected = effects.zones.some(z => z.kind === 'time' && within(m, z.x, z.y, z.radius));
      return affected ? (m.boss ? .78 : .55) : 1;
    }

    function action(dt) {
      const h = hero();
      h.t += h.st === 'atk' ? dt * (1 + stats().aspd / 100) : dt;
      h.vx = h.vy = 0;
      if (h.st === 'blink') { if (h.t >= .13) release(); return; }
      if (h.st === 'e') { if (h.t >= .27) release(); return; }
      const orb = h.st === 'atk';
      if (!h.hitDone && h.t >= (orb ? .11 : .18)) {
        h.hitDone = true;
        if (orb) fire(h.arcTarget);
        else gravity(h.arcTarget);
      }
      if (h.t >= (orb ? .36 : .38)) release();
    }

    function tick(dt) {
      const h = hero();
      if (!h.T) h.tg = Math.min(100, h.tg + dt * 4);
      for (const p of effects.orbs) {
        const step = Math.min(dt, p.distance / 246);
        const next = sweep(p.x, p.y, p.x + p.vx * step, p.y + p.vy * step, (x, y) => boxFree(x, y, 1, 1));
        if (api.clearLine && !api.clearLine(p, next)) { p.distance = 0; continue; }
        p.x = next.x; p.y = next.y; p.distance -= step * 246;
        if (!next.clear) { p.distance = 0; continue; }
        const target = world().mons.find(m => !protectedPhase(m) && within(m, p.x, p.y, p.radius + (m.boss ? 0 : 8 * m.scale)));
        if (target) {
          damage(target, p.mult, 1, 45, p.vx / 246, p.vy / 246, true, { magic: true, basic: true });
          p.distance = 0;
          effects.flashes.push({ kind: 'impact', x: p.x, y: p.y, radius: 14, t: 0, life: .23 });
        }
      }
      effects.orbs = effects.orbs.filter(p => p.distance > 0);
      for (const z of effects.zones) {
        z.t += dt;
        if (z.kind === 'timeEcho' && z.t >= z.life) {
          slowField(z.x, z.y, 1.8, false, z.radius);
          continue;
        }
        if (z.kind === 'gravity' || z.kind === 'blackhole') {
          for (const m of world().mons) {
            if (m.boss || !within(m, z.x, z.y, z.radius)) continue;
            const d = Math.hypot(z.x - m.x, z.y - m.y);
            if (d < 7) continue;
            const weight = m.elite ? .45 : 1;
            moveBody(m, (z.x - m.x) / d * 66 * weight * dt, (z.y - m.y) / d * 66 * weight * dt, 6, 4);
          }
        }
        if (z.kind === 'blackhole' && z.t >= z.next && z.next < z.life) {
          z.next += .43;
          explode(z, 1);
        } else if (z.damageAt !== undefined && z.t >= z.damageAt) {
          delete z.damageAt;
          explode(z, z.kind === 'meteor' ? 3 : 2);
        }
      }
      effects.zones = effects.zones.filter(z => z.t < z.life);
      for (const f of effects.flashes) f.t += dt;
      effects.flashes = effects.flashes.filter(f => f.t < f.life);
    }

    function explode(z, power) {
      let resonated = false;
      for (const m of world().mons) {
        if (protectedPhase(m) || !within(m, z.x, z.y, z.radius)) continue;
        const dx = m.x - z.x, dy = m.y - z.y, length = Math.hypot(dx, dy) || 1;
        const hit = damage(m, z.mult, power, z.kind === 'blackhole' ? 0 : 95, dx / length, dy / length, true,
          { magic: true, noStack: resonated });
        resonated = resonated || hit > 0;
      }
      effects.flashes.push({ kind: 'impact', x: z.x, y: z.y, radius: z.radius, meteor: z.kind === 'meteor', t: 0, life: .35 });
    }

    function onHit(opt, regen) {
      if (!opt.magic || opt.noStack) return;
      const h = hero(), build = flags();
      h.stack = Math.min(4, h.stack + 1); h.stackT = 4;
      let mana = h.T ? 1.4 : 3.5;
      if (build.infinite_tome) {
        mana *= 1.75;
        if (h.T && opt.basic && build.infinite_tome_s) mana += 2;
      }
      h.tg = Math.min(100, h.tg + mana * (1 + regen / 100));
    }

    return { effects, reset, aim, basic, cast, canAfford, tick, tempo, action, onHit };
  }

  return { create, powerScale, drain, cooldown, rangeScale };
})();
