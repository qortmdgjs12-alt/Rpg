import { SpriteActor } from '../../../hd2d/js/sprites.js';
import { configureHD } from '../../../hd2d/js/sprite-hd.js';
import { PX } from '../../../hd2d/js/maps.js';
import { Vector3 } from 'three';

const frame = 96;
// The neutral side-facing idle frame has 67 opaque rows at the material alpha cutoff.
const standingScale = 1.7 / (67 * PX);
const rows = {
  idle: { d: 0, u: 1, s: 2, count: 4, fps: 4 },
  walk: { d: 3, u: 4, s: 5, count: 6, fps: 10 },
  attack: { d: 6, u: 7, s: 8, count: 4, fps: 14 },
  skill: { d: 9, u: 9, s: 9, count: 5, fps: 14 },
  dodge: { d: 10, u: 10, s: 10, count: 3, fps: 14 },
};

export async function loadStandIn() {
  // The spike keeps the source sheet at native resolution, including during fixed captures.
  configureHD({ on: false });
  const image = new Image();
  image.src = new URL('../../../assets/external/ironblood_sheet.png', import.meta.url).href;
  await image.decode();
  const actor = new SpriteActor(image, { tilt: 0, blob: 0, shadow: false, scale: standingScale });
  const alphaBoxes = new Map();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = frame;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  let current;

  function draw(state, time) {
    const { player, action, actionTime } = state;
    const side = player.dir === 'l' || player.dir === 'r';
    const active = rows[action];
    const row = active ?? rows[player.moving ? 'walk' : 'idle'];
    const index = Math.floor((active ? actionTime : time) * row.fps);
    const column = active ? Math.min(index, row.count - 1) : index % row.count;
    actor.root.position.set(player.x, 0.035, player.z);
    current = { sx: column * frame, sy: row[side ? 's' : player.dir] * frame,
      sw: frame, sh: frame, px: 48, py: 90 };
    actor.setFrame(current, side && player.dir === 'l');
  }

  function corners() {
    if (!actor.root.visible || !context || !current) return [];
    const { sx, sy } = current;
    const key = sx + ':' + sy;
    if (!alphaBoxes.has(key)) {
      context.clearRect(0, 0, frame, frame);
      context.drawImage(image, sx, sy, frame, frame, 0, 0, frame, frame);
      const data = context.getImageData(0, 0, frame, frame).data;
      let l = frame, r = 0, t = frame, b = 0;
      for (let y = 0; y < frame; y++) {
        for (let x = 0; x < frame; x++) {
          if (data[(y * frame + x) * 4 + 3] < 128) continue;
          l = Math.min(l, x); r = Math.max(r, x + 1);
          t = Math.min(t, y); b = Math.max(b, y + 1);
        }
      }
      alphaBoxes.set(key, r > l && b > t ? [[l, t], [r, t], [r, b], [l, b]] : []);
    }
    actor.mesh.updateWorldMatrix(true, false);
    return alphaBoxes.get(key).map(([x, y]) => new Vector3(x / frame, 1 - y / frame, 0)
      .applyMatrix4(actor.mesh.matrixWorld));
  }

  return { root: actor.root, draw, corners };
}
