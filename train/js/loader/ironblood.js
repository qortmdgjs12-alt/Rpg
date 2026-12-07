import { SpriteActor } from '../../../hd2d/js/sprites.js';
import { configureHD } from '../../../hd2d/js/sprite-hd.js';

const frame = 96;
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
  const actor = new SpriteActor(image, { tilt: 0, blob: 0, shadow: false, scale: 1.1 });

  function draw(state, time) {
    const { player, action, actionTime } = state;
    const side = player.dir === 'l' || player.dir === 'r';
    const active = rows[action];
    const row = active ?? rows[player.moving ? 'walk' : 'idle'];
    const index = Math.floor((active ? actionTime : time) * row.fps);
    const column = active ? Math.min(index, row.count - 1) : index % row.count;
    actor.root.position.set(player.x, 0.035, player.z);
    actor.setFrame({ sx: column * frame, sy: row[side ? 's' : player.dir] * frame,
      sw: frame, sh: frame, px: 48, py: 90 }, side && player.dir === 'l');
  }
  return { root: actor.root, draw };
}
