const url = file => new URL('../../assets/hd2d/v44/intro/' + file, import.meta.url).href;
const DRAGON_ART = null; // Set to a transparent artwork filename when provided.
const DURATION = 30;
const SCENES = [
  { at: 0, image: "kingdom.webp", text: "오래전, 대륙은 하나의 왕관 아래 평화를 누렸다." },
  { at: 5, image: "darkness.webp", text: "그러나 심연에서 깨어난 고대의 용이 하늘을 불태웠다.", dragon: "fly" },
  { at: 11, image: "hero.webp", text: "모든 희망이 사라질 때, 이름 없는 용사가 검을 들었다." },
  { at: 17, image: "battle.webp", text: "용사는 마지막 일격으로 용을 쓰러뜨렸다. 그러나 심연은 사라지지 않았다.", dragon: "fall" },
  { at: 23, image: "ruins.webp", text: "오랜 세월이 흐른 지금, 다시 어둠이 움직인다. 이제 너의 이야기가 시작된다." },
];

export function openIntro(audio, onFinish) {
  const intro = document.getElementById('opening');
  const scene = document.getElementById('openingScene');
  const dragon = document.getElementById('openingDragon');
  const caption = document.getElementById('openingCaption');
  const start = document.getElementById('openingStart');
  const skip = document.getElementById('openingSkip');
  let frame, started, current = -1;

  intro.hidden = false;
  start.focus();
  audio.selectMusic(null);
  if (DRAGON_ART) {
    dragon.src = url(DRAGON_ART);
    dragon.onerror = () => { dragon.hidden = true; };
  }

  function finish() {
    if (intro.hidden) return;
    cancelAnimationFrame(frame);
    intro.hidden = true;
    dragon.hidden = true;
    audio.selectMusic(null);
    onFinish();
  }

  function tick(now) {
    const elapsed = Math.max(0, (now - started) / 1000);
    if (elapsed >= DURATION) return finish();
    const index = SCENES.findLastIndex(s => s.at <= elapsed);
    if (index !== current) {
      current = index;
      const cue = SCENES[index];
      scene.src = url(cue.image);
      caption.textContent = cue.text;
      dragon.hidden = !DRAGON_ART || !cue.dragon || (dragon.complete && !dragon.naturalWidth);
      dragon.dataset.motion = cue.dragon || '';
    }
    frame = requestAnimationFrame(tick);
  }

  start.onclick = () => {
    start.hidden = true;
    skip.focus();
    // Start the existing music player inside the same user gesture.
    audio.selectMusic('intro');
    audio.unlock();
    started = performance.now();
    frame = requestAnimationFrame(tick);
  };
  skip.onclick = finish;
}
