export const DT = 1 / 60;

export function createClock(step) {
  let carry = 0;
  let tick = 0;
  function advance(seconds) {
    carry += Math.min(Math.max(seconds, 0), 0.25);
    while (carry + 1e-10 >= DT) {
      carry -= DT;
      tick += 1;
      step(DT, tick);
    }
    carry = Math.max(carry, 0);
  }
  return {
    advance,
    get tick() { return tick; },
    get carry() { return carry; },
    get alpha() { return Math.min(1, Math.max(0, carry / DT)); },
  };
}

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
