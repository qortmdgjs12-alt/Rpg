'use strict';
/* Room coordinates are half-resolution pixels of the supplied 704×528 artwork. */
const INTERIORS = (() => {
  const rooms = {
    chief: {
      entry: 176, npc: [176, 144, '#77608d'],
      floor: [23, 87, 329, 216],
      obstacles: [[24,87,127,102], [22,99,80,144], [128,83,218,131], [207,85,312,112],
        [254,143,329,197], [22,171,57,206], [23,202,117,216]],
      chest: [69, 180, { gold: 75, mats: { iron: 3 } }],
      effects: [['fire', 51, 122, 23], ['candle', 125, 80, 9], ['candle', 251, 84, 9],
        ['moon', 326, 73, 142, 163]],
      sound: [175, 0],
    },
    smith: {
      entry: 176, npc: [211, 157, '#985733'],
      floor: [24, 91, 329, 238],
      obstacles: [[24,91,103,126], [108,91,132,119], [155,92,223,130], [224,56,286,135],
        [291,86,327,129], [24,143,132,186], [24,191,79,233], [271,154,326,230]],
      effects: [['fire', 256, 77, 30], ['fire', 311, 101, 9], ['candle', 59, 160, 10],
        ['moon', 75, 47, 112, 158]],
      sound: [265, 0],
    },
    shop: {
      entry: 168, npc: [206, 141, '#966b51'],
      floor: [20, 99, 332, 218],
      obstacles: [[20,99,134,106], [171,93,311,122], [43,126,103,165],
        [244,147,310,184], [20,184,58,218], [23,203,106,218], [245,201,329,218]],
      effects: [['candle', 194, 43, 9], ['candle', 314, 69, 9], ['crystal', 89, 126, 11],
        ['moon', 145, 58, 90, 172]],
      sound: [460, 147],
    },
    alch: {
      entry: 174, npc: [205, 170, '#765590'],
      floor: [18, 89, 332, 224],
      obstacles: [[18,89,112,108], [112,82,222,94], [269,83,331,104], [204,107,321,164],
        [18,123,47,176], [47,150,101,191], [20,199,48,224], [261,178,332,224]],
      chest: [106, 200, { gold: 55, mats: { elixir: 1, ess: 1 } }],
      effects: [['fire', 57, 89, 18], ['pot', 234, 104, 13], ['crystal', 74, 153, 19],
        ['crystal', 329, 64, 15], ['candle', 197, 57, 8], ['moon', 187, 44, 96, 155]],
      sound: [620, 175],
    },
    guild: {
      entry: 176, npc: [176, 137, '#496b97'],
      floor: [22, 95, 330, 221],
      obstacles: [[22,95,103,122], [128,84,220,122], [236,86,300,120],
        [273,111,330,165], [22,130,96,173], [23,182,75,215]],
      chest: [284, 177, { item: { base: 'wraps', rar: 2, lv: 4 } }],
      effects: [['candle', 173, 28, 26], ['candle', 67, 166, 11], ['candle', 44, 196, 11],
        ['crystal', 337, 127, 12], ['moon', 296, 40, 232, 149]],
      sound: [335, 110],
    },
  };
  const width = 352, height = 264;
  const inside = (x, y, [left, top, right, bottom]) =>
    x >= left && x < right && y >= top && y < bottom;

  function map(id) {
    const room = Object.hasOwn(rooms, id) && rooms[id];
    const background = room && ASSETS.get('scene.' + id);
    if (!background || background.src !== 'file') return null;
    const [nx, ny, color] = room.npc;
    const npc = { id, x: nx, y: ny, color };
    const floor = [room.floor, [room.entry - 20, room.floor[3] - 1, room.entry + 20, height]];
    const obstacles = [...room.obstacles, [nx - 7, ny - 8, nx + 7, ny + 2]];
    const nodes = [];
    if (room.chest) {
      const [x, y, reward] = room.chest;
      nodes.push({ type: 'chest', id: 'interior_' + id + '_cache', x, y, hidden: true, reward });
      obstacles.push([x + 1, y + 5, x + 17, y + 13]);
    }
    return {
      id: 'interior_' + id, room: id, npc, name: DATA.npcs[id].bld, safe: true,
      w: width, h: height, background: background.img, respawn: [room.entry, 241],
      exit: { x: room.entry, y: 258 }, props: [], doors: [], exits: [], spawns: [], lights: [], nodes,
      blocked: (x, y) => !floor.some(rect => inside(x, y, rect)) || obstacles.some(rect => inside(x, y, rect)),
      effects: room.effects,
    };
  }

  function drawNpc(ctx, npc, mark) {
    const sprite = ASSETS.get('npc.sprite.' + npc.id);
    const image = sprite.img;
    const { x, y, color } = npc;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(8,6,12,.52)';
    ctx.beginPath(); ctx.ellipse(0, 0, 11, 3, 0, 0, Math.PI * 2); ctx.fill();
    if (image) {
      const height = 42;
      const scale = height / image.naturalHeight;
      const [px, py] = sprite.e.pivot || [image.naturalWidth / 2, image.naturalHeight];
      ctx.drawImage(image, -px * scale, -py * scale, image.naturalWidth * scale, height);
    } else {
      ctx.fillStyle = '#16131e'; ctx.fillRect(-8, -4, 16, 4);
      ctx.fillStyle = '#223047'; ctx.fillRect(-10, -25, 20, 23);
      ctx.fillStyle = color; ctx.fillRect(-8, -24, 16, 20);
      ctx.fillStyle = '#b58c62'; ctx.fillRect(-5, -34, 10, 10);
      ctx.fillStyle = '#352735'; ctx.fillRect(-6, -36, 12, 5);
      ctx.fillStyle = '#eac98b'; ctx.fillRect(-8, -15, 16, 2);
    }
    if (mark) {
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 2;
      ctx.strokeStyle = '#171124'; ctx.strokeText(mark, 0, -44);
      ctx.fillStyle = mark === '?' ? '#afe1a1' : '#ffda88'; ctx.fillText(mark, 0, -44);
    }
    ctx.restore();
  }

  function drawEffects(ctx, effects, time, lowFx) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const [kind, x, y, size, targetY] of effects) {
      const pulse = .75 + .16 * Math.sin(time * 4 + x) + .09 * Math.sin(time * 9 + y);
      if (kind === 'moon') {
        const light = ctx.createLinearGradient(x, y, size, targetY);
        light.addColorStop(0, 'rgba(119,152,244,.14)');
        light.addColorStop(1, 'rgba(119,152,244,0)');
        ctx.fillStyle = light;
        ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y);
        ctx.lineTo(size + 26, targetY); ctx.lineTo(size - 22, targetY); ctx.fill();
        continue;
      }
      const rgb = kind === 'fire' || kind === 'candle' ? '255,145,69' : '179,106,255';
      const glow = ctx.createRadialGradient(x, y, 0, x, y, size * 1.6);
      glow.addColorStop(0, `rgba(${rgb},${.22 * pulse})`);
      glow.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(x - size * 1.6, y - size * 1.6, size * 3.2, size * 3.2);
      if (lowFx || (kind !== 'fire' && kind !== 'pot')) continue;
      for (let i = 0; i < 6; i++) {
        const age = (time * (kind === 'fire' ? 1.4 : .7) + i / 6) % 1;
        const dx = Math.sin(i * 2.4 + age * 3) * size * .45;
        ctx.fillStyle = `rgba(${rgb},${(1 - age) * .58})`;
        ctx.fillRect(x + dx, y + 4 - age * size * 1.35, kind === 'fire' ? 2 : 1.5, kind === 'fire' ? 4 : 1.5);
      }
    }
    ctx.restore();
  }

  let audio, noise, ambience, playing, desired;
  function syncSound(room) {
    desired = room;
    if (!audio || audio.state !== 'running' || playing === desired) return;
    const now = audio.currentTime;
    if (ambience) {
      const previous = ambience;
      previous.gain.gain.cancelScheduledValues(now);
      previous.gain.gain.setTargetAtTime(0, now, .12);
      previous.sources[0].onended = () => previous.gain.disconnect();
      for (const source of previous.sources) source.stop(now + .7);
      ambience = null;
    }
    playing = desired;
    if (!room) return;
    const [filterHz, tone] = rooms[room].sound;
    const gain = audio.createGain();
    gain.gain.value = 0;
    gain.connect(audio.destination);
    gain.gain.linearRampToValueAtTime(.055, now + .6);
    const bed = audio.createBufferSource();
    bed.buffer = noise; bed.loop = true;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = filterHz;
    bed.connect(filter).connect(gain);
    bed.start();
    const sources = [bed];
    if (tone) {
      const hum = audio.createOscillator(), level = audio.createGain();
      hum.frequency.value = tone; level.gain.value = .09;
      hum.connect(level).connect(gain); hum.start(); sources.push(hum);
    }
    ambience = { gain, sources };
  }

  function unlockSound() {
    if (!audio) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      audio = new Audio();
      noise = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        const swell = .7 + .25 * Math.sin(i / audio.sampleRate * Math.PI * 2);
        samples[i] = (Math.random() * 2 - 1) * swell;
      }
    }
    if (audio.state !== 'running') audio.resume().then(() => syncSound(desired)).catch(() => {});
    else syncSound(desired);
  }

  return { map, drawNpc, drawEffects, syncSound, unlockSound };
})();
