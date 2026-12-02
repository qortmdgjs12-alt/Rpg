/* =========================================================
   HD-2D 모바일 UX · 인앱 브라우저 뷰포트 · FPS/디버그 표시 모듈
   - visualViewport + safe-area-inset + 화면 회전 좌표 동기화
   - 세로/가로 반응형 클래스(mobile-land, short-land, short-port)
   - 일반 플레이 기본 숨김 / 간단 FPS / 상세 디버그 분리
   ========================================================= */

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * 실제 보이는 뷰포트 크기와 오프셋을 반환한다.
 * iOS Safari / 카카오톡 인앱 브라우저(WKWebView)는 동적 툴바와 회전 직후
 * innerWidth/Height 가 늦게 갱신되거나 visualViewport.offsetTop/Left 가 어긋날 수 있다.
 */
export function readViewport() {
  const vv = window.visualViewport;
  const de = document.documentElement;
  let w = vv && vv.width;
  let h = vv && vv.height;
  if (!w || !h) {
    w = window.innerWidth || de.clientWidth || 390;
    h = window.innerHeight || de.clientHeight || 844;
  }
  const ox = vv ? Math.max(0, Math.round(vv.offsetLeft || 0)) : 0;
  const oy = vv ? Math.max(0, Math.round(vv.offsetTop || 0)) : 0;
  return {
    w: Math.max(1, Math.round(w)),
    h: Math.max(1, Math.round(h)),
    ox,
    oy,
    scale: vv && vv.scale ? vv.scale : 1,
  };
}

/**
 * 회전·툴바 변화 후 #wrap 위치/크기를 visualViewport 에 정확히 맞춘다.
 * iOS 인앱 브라우저의 잔여 스크롤 오프셋으로 인한 화면 잘림을 방지한다.
 */
export function syncWrapToViewport(wrap, vp, rotated) {
  if (!wrap) return;
  wrap.style.left = vp.ox + 'px';
  wrap.style.top = vp.oy + 'px';
  wrap.style.width = vp.w + 'px';
  wrap.style.height = vp.h + 'px';
  if (rotated || window.scrollX !== 0 || window.scrollY !== 0) {
    try { window.scrollTo(0, 0); } catch (_) { /* ignore */ }
  }
}

/**
 * 화면 방향·높이·포인터에 따라 모바일 반응형 클래스를 갱신한다.
 * 데스크톱 PC(예: 1366×768)에는 mobile-land 를 적용하지 않는다.
 */
export function syncResponsiveClasses(body, vp, land) {
  if (!body) return;
  const isPc = body.classList.contains('pc');
  const mobileLand = land && (vp.h <= 480 || (!isPc && vp.w <= 1024));
  const shortLand = mobileLand && vp.h <= 340;
  const shortPort = !land && vp.h <= 700;
  body.classList.toggle('mobile-land', mobileLand);
  body.classList.toggle('short-land', shortLand);
  body.classList.toggle('short-port', shortPort);
}

/**
 * 조이스틱 시각 크기에 맞춘 최대 이동 반경(논리 px)을 계산한다.
 */
export function joyMaxRadius(joyEl, knobEl) {
  const jw = joyEl && joyEl.offsetWidth ? joyEl.offsetWidth : 116;
  const kw = knobEl && knobEl.offsetWidth ? knobEl.offsetWidth : 48;
  return Math.max(22, Math.round((jw - kw) * 0.58));
}

/**
 * FPS / 디버그 정보창의 기본값 계산.
 * 일반 플레이에서는 기본 숨김, 테스트 모드(?lab=1)에서는 간단 FPS 기본 표시.
 */
export function resolveFpsDefaults(savedSettings, isLab, searchParams) {
  const hasSavedFps = savedSettings && typeof savedSettings.fps === 'boolean';
  const hasSavedDetail = savedSettings && typeof savedSettings.fpsDetail === 'boolean';
  const urlFps = searchParams?.get('fps');
  const urlDebug = searchParams?.get('debug');
  const fps = urlFps === '1' ? true : urlFps === '0' ? false : hasSavedFps ? savedSettings.fps : !!isLab;
  const fpsDetail = urlDebug === '1' ? true : urlDebug === '0' ? false : hasSavedDetail ? savedSettings.fpsDetail : false;
  return { fps, fpsDetail };
}

/**
 * 간단 FPS 배지와 상세 디버그 정보를 분리해 렌더링한다.
 */
export function renderFpsBox(el, st, eng, app) {
  if (!el || !st) return;
  const detail = !!app.save?.settings?.fpsDetail;
  el.classList.toggle('detail', detail);
  const cls = st.avgFps < 30 ? 'bad' : st.avgFps < 50 ? 'mid' : 'ok';
  const fpsNum = st.avgFps.toFixed(0);
  const msNum = st.avgMs.toFixed(1);

  if (!detail) {
    el.innerHTML =
      `<div class="fps-bar">` +
        `<button type="button" class="fps-pill" data-fps-act="toggle-detail" aria-label="상세 디버그 정보 펼치기">` +
          `<b class="${cls}">${fpsNum}</b><span>FPS</span><small>${msNum}ms</small><i class="fps-chev" aria-hidden="true">▾</i>` +
        `</button>` +
      `</div>`;
    return;
  }

  const q = eng.q;
  const r = eng.renderer.info.render;
  const p = app.performanceStats ? app.performanceStats() : null;
  const qualityLabel = esc(app.save.settings.preset === 'custom' ? '사용자' : q.label);

  let extra = '';
  if (p) {
    extra =
      `<div class="fps-row">p95 ${st.p95Ms.toFixed(1)}ms · 자동 ${p.renderScale.toFixed(2)}× · 월드 ${p.worlds}</div>` +
      `<div class="fps-row">Geo ${p.geometries} · Tex ${p.textures} · RT ${p.renderTargets}</div>` +
      `<div class="fps-row">입자 ${p.particles} · FX ${p.effects} · ${(p.estimatedBytes / 1048576).toFixed(1)}MiB</div>`;
  }

  el.innerHTML =
    `<div class="fps-head">` +
      `<button type="button" class="fps-pill" data-fps-act="toggle-detail" aria-label="상세 디버그 정보 접기">` +
        `<b class="${cls}">${fpsNum}</b><span>FPS</span><small>1% ${st.low1Fps.toFixed(0)} · ${msNum}ms</small><i class="fps-chev" aria-hidden="true">▴</i>` +
      `</button>` +
      `<button type="button" class="fps-close" data-fps-act="close" aria-label="FPS 표시 숨기기">×</button>` +
    `</div>` +
    `<div class="fps-detail-body">` +
      `<div class="fps-row">DC ${r.calls} · ${(r.triangles / 1000).toFixed(0)}k tri · ${qualityLabel} ${eng.pixelRatio.toFixed(2)}x</div>` +
      extra +
    `</div>`;
}

/**
 * #fpsBox 클릭 이벤트 위임: 펼치기/접기 또는 숨기기.
 */
export function bindFpsBoxActions(el, app) {
  if (!el || el._fpsActionsBound) return;
  el._fpsActionsBound = true;
  el.onclick = e => {
    const btn = e.target.closest?.('[data-fps-act]');
    const act = btn ? btn.dataset.fpsAct : 'toggle-detail';
    e.stopPropagation();
    if (act === 'close') {
      app.toggleFps(false);
    } else if (act === 'toggle-detail') {
      const next = !app.save.settings.fpsDetail;
      app.save.settings.fpsDetail = next;
      app.persist();
      const st = app.engine?.stats?.(120);
      if (st) renderFpsBox(el, st, app.engine, app);
      else el.classList.toggle('detail', next);
    }
  };
}
