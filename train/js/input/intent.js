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

export function bindIntent(stick, controls, stage = null) {
  const keys = new Set();
  const pending = new Set();
  const activeButtons = new Map();
  const knob = stick.querySelector('span');
  let stickPointer = null;
  let touch = { x: 0, y: 0 };

  function movePointer(event) {
    const rect = stick.getBoundingClientRect();
    const x = (event.clientX - rect.left - rect.width / 2) / (rect.width * 0.38);
    const y = (event.clientY - rect.top - rect.height / 2) / (rect.height * 0.38);
    const length = Math.max(1, Math.hypot(x, y));
    touch = { x: x / length, y: y / length };
    knob.style.transform = 'translate(' + touch.x * 23 + 'px,' + touch.y * 23 + 'px)';
  }

  function clearStick() {
    stickPointer = null;
    touch = { x: 0, y: 0 };
    knob.style.transform = '';
  }

  function releaseButton(pointerId) {
    const entry = activeButtons.get(pointerId);
    if (!entry) return;
    entry.button.classList.remove('pressed');
    activeButtons.delete(pointerId);
  }

  function clearAllButtons() {
    for (const entry of activeButtons.values()) entry.button.classList.remove('pressed');
    activeButtons.clear();
  }

  stick.addEventListener('pointerdown', event => {
    if (stickPointer !== null || event.button !== 0) return;
    if (activeButtons.has(event.pointerId)) return;
    stickPointer = event.pointerId;
    stick.setPointerCapture?.(stickPointer);
    movePointer(event);
    event.preventDefault();
  });
  stick.addEventListener('pointermove', event => {
    if (event.pointerId === stickPointer) movePointer(event);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stick.addEventListener(type, event => {
      if (event.pointerId === stickPointer) clearStick();
    });
  }

  // 멀티터치 지원: 조이스틱 포인터와 독립된 pointerId로 액션 버튼을 즉시 트리거한다.
  controls.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.pointerId === stickPointer) return;
    const button = event.target.closest?.('[data-action]');
    const action = button?.dataset.action;
    if (!action) return;
    activeButtons.set(event.pointerId, { button, action });
    button.classList.add('pressed');
    button.setPointerCapture?.(event.pointerId);
    pending.add(action);
    event.preventDefault();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    controls.addEventListener(type, event => releaseButton(event.pointerId));
  }
  // 키보드 접근성(Enter/Space로 버튼 활성화 시 detail === 0)만 click으로 처리해 중복 입력을 막는다.
  controls.addEventListener('click', event => {
    if (event.detail !== 0) return;
    const action = event.target.closest?.('[data-action]')?.dataset.action;
    if (action) pending.add(action);
  });

  // 핀치 줌 및 멀티터치 브라우저 제스처 차단 (select 조작은 허용)
  if (stage) {
    const preventPinch = event => {
      if (event.target.closest?.('select')) return;
      if (event.touches && event.touches.length > 1) event.preventDefault();
    };
    stage.addEventListener('touchstart', preventPinch, { passive: false });
    stage.addEventListener('touchmove', preventPinch, { passive: false });
    stage.addEventListener('gesturestart', event => event.preventDefault(), { passive: false });
  }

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
    clearStick();
    clearAllButtons();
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
    get activeTouchPointers() {
      return (stickPointer !== null ? 1 : 0) + activeButtons.size;
    },
  };
}
