const movement = new Map([
  ['KeyA', [-1, 0]], ['ArrowLeft', [-1, 0]], ['KeyD', [1, 0]], ['ArrowRight', [1, 0]],
  ['KeyW', [0, -1]], ['ArrowUp', [0, -1]], ['KeyS', [0, 1]], ['ArrowDown', [0, 1]],
]);
const actions = new Map([
  ['Space', 'attack'], ['ShiftLeft', 'dodge'], ['ShiftRight', 'dodge'],
  ['KeyQ', 'parry'], ['KeyE', 'skill'], ['KeyR', 'heal'],
]);
export const EMPTY_INTENT = Object.freeze({
  move: Object.freeze({ x: 0, y: 0 }), attack: false, dodge: false, parry: false, skill: false, heal: false,
});

export function bindIntent(stick, controls) {
  const keys = new Set();
  const pending = new Set();
  const knob = stick.querySelector('span');
  let pointer = null;
  let touch = { x: 0, y: 0 };

  function movePointer(event) {
    const rect = stick.getBoundingClientRect();
    const x = (event.clientX - rect.left - rect.width / 2) / (rect.width * 0.38);
    const y = (event.clientY - rect.top - rect.height / 2) / (rect.height * 0.38);
    const length = Math.max(1, Math.hypot(x, y));
    touch = { x: x / length, y: y / length };
    knob.style.transform = 'translate(' + touch.x * 23 + 'px,' + touch.y * 23 + 'px)';
  }

  function clearPointer() {
    pointer = null;
    touch = { x: 0, y: 0 };
    knob.style.transform = '';
  }

  stick.addEventListener('pointerdown', event => {
    if (pointer !== null || event.button !== 0) return;
    pointer = event.pointerId;
    stick.setPointerCapture(pointer);
    movePointer(event);
  });
  stick.addEventListener('pointermove', event => {
    if (event.pointerId === pointer) movePointer(event);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stick.addEventListener(type, event => {
      if (event.pointerId === pointer) clearPointer();
    });
  }

  controls.addEventListener('click', event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action) pending.add(action);
  });
  window.addEventListener('keydown', event => {
    if (event.target.closest?.('select, button, input, textarea, [contenteditable]')) return;
    if (movement.has(event.code)) keys.add(event.code);
    else if (actions.has(event.code)) {
      if (!event.repeat) pending.add(actions.get(event.code));
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  window.addEventListener('blur', () => {
    keys.clear();
    pending.clear();
    clearPointer();
  });

  return {
    consume() {
      let x = touch.x;
      let y = touch.y;
      for (const key of keys) {
        const [dx, dy] = movement.get(key);
        x += dx;
        y += dy;
      }
      const length = Math.max(1, Math.hypot(x, y));
      const intent = { ...EMPTY_INTENT, move: { x: x / length, y: y / length } };
      for (const action of pending) intent[action] = true;
      pending.clear();
      return intent;
    },
  };
}
