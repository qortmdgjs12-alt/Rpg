'use strict';
/* =========================================================
   에셋 관리자 — manifest.json 기반
   각 항목: file(외부 교체용) → temp(현재 임시/생성 에셋) → fallback(코드 대체)
   ========================================================= */
const ASSETS = (() => {
  const IMG = {};          // key -> {img, src:'file'|'temp'|'fallback', rect, atlas, grid}
  const cache = {};        // path -> Promise<HTMLImageElement|null>
  let M = null, ATLAS = {};
  const assetUrl = (path, version) => 'assets/' + path + (version ? (path.includes('?') ? '&' : '?') + 'v=' + encodeURIComponent(version) : '');
  const loadImg = p => cache[p] || (cache[p] = new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = p; }));
  const loadJson = (p, force) => fetch(p, force ? { cache: 'no-store' } : undefined).then(r => r.ok ? r.json() : null).catch(() => null);

  let assetVersion;
  async function loadEntry(k) {
    const e = M.images[k], url = path => assetUrl(path, assetVersion);
    let img = null, src = null;
    if (e.file && M.probeExternal !== false) {
      const path = url(e.file);
      img = await loadImg(path);
      if (img) src = 'file';
      else if (e.deferred) delete cache[path]; // Allow a retry after a temporary failure.
    }
    if (!img && e.temp) { img = await loadImg(url(e.temp)); if (img) src = 'temp'; }
    let atlas = null;
    if (src === 'temp' && e.atlas) atlas = ATLAS[url(e.atlas)] || (ATLAS[url(e.atlas)] = await loadJson(url(e.atlas)));
    IMG[k] = { img, src: src || 'fallback', rect: src === 'temp' ? e.rect : null, atlas, grid: src === 'file' ? resolveGrid(e.grid) : null, e };
  }
  async function loadDeferred(group) {
    const keys = Object.keys(M.images).filter(k => M.images[k].deferred === group && IMG[k]?.src !== 'file');
    await Promise.all(keys.map(loadEntry));
  }
  async function load(onProgress, { version } = {}) {
    assetVersion = version;
    M = await loadJson(assetUrl('manifest.json', version), !!version);
    if (!M) throw new Error('manifest.json 을 불러오지 못했습니다');
    const keys = Object.keys(M.images).filter(k => !M.images[k].deferred);
    let done = 0;
    await Promise.all(keys.map(async k => {
      await loadEntry(k);
      done++; onProgress && onProgress(done / keys.length);
    }));
    // fallbacks that need other images
    for (const k of keys) {
      const o = IMG[k];
      if (o.img) continue;
      const fb = o.e.fallback || (o.e.alias ? 'alias:' + o.e.alias : null);
      if (fb && fb.startsWith('alias:')) { const t = IMG[fb.slice(6)]; if (t && t.img) Object.assign(o, { img: t.img, rect: t.rect, atlas: t.atlas, grid: t.grid, src: 'alias' }); }
      else if (fb === 'textTile') { o.img = textTile(k); o.src = 'fallback'; }
      else if (fb === 'nameCard') { o.img = nameCard(o.e.label || k); o.src = 'fallback'; }
    }
    return IMG;
  }
  function resolveGrid(g) { return typeof g === 'string' ? M.images[g].grid : g; }
  function textTile(k) {
    const id = k.split('.').pop(), m = DATA.mats[id] || { short: '?', col: '#888' };
    const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d');
    x.fillStyle = '#16171d'; x.fillRect(0, 0, 48, 48); x.strokeStyle = m.col; x.lineWidth = 2; x.strokeRect(3, 3, 42, 42);
    x.fillStyle = m.col; x.font = 'bold 14px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(m.short, 24, 25);
    return c;
  }
  function nameCard(label) {
    const c = document.createElement('canvas'); c.width = 240; c.height = 300; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 300); g.addColorStop(0, '#1a1b22'); g.addColorStop(1, '#0c0c10'); x.fillStyle = g; x.fillRect(0, 0, 240, 300);
    x.strokeStyle = '#3a3d46'; x.strokeRect(6.5, 6.5, 227, 287);
    x.fillStyle = '#6a6e78'; x.font = '13px sans-serif'; x.textAlign = 'center'; x.fillText('초상화 준비 중', 120, 140); x.fillStyle = '#c7c0ad'; x.font = 'bold 16px sans-serif'; x.fillText(label, 120, 166);
    return c;
  }
  // --- public ---
  const get = k => IMG[k] || { img: null, src: 'missing' };
  const isTemp = k => { const o = get(k); return o.src !== 'file'; };
  /** sprite frame lookup.  sheet: 'hero' | 'wolf' | 'boss.fenri'.  anim: logical name.  Returns null if unavailable. */
  function frame(sheet, anim, t, opts = {}) {
    const o = get(sheet); if (!o.img) return null;
    if (o.grid) {
      const a = o.grid.anims[anim] || o.grid.anims[opts.alt] || Object.values(o.grid.anims)[0];
      const n = a.frames;
      const index = opts.index ?? Math.floor(t * a.fps);
      const i = a.loop === false || opts.index != null ? Math.min(n - 1, index) : index % n;
      const [fw, fh] = o.grid.frame;
      return { img: o.img, sx: i * fw, sy: a.row * fh, sw: fw, sh: fh, px: o.grid.pivot[0], py: o.grid.pivot[1], external: true };
    }
    if (o.atlas) {
      const list = o.atlas.anims[opts.atlasName || anim]; if (!list) return null;
      const fps = opts.fps || 6, n = list.length, i = opts.index != null ? Math.min(n - 1, opts.index) : (opts.once ? Math.min(n - 1, Math.floor(t * fps)) : Math.floor(t * fps) % n);
      const r = o.atlas.rects[list[i]];
      return { img: o.img, sx: r[0], sy: r[1], sw: r[2], sh: r[3], px: opts.px, py: opts.py };
    }
    return null;
  }
  /** draw a single (non-sheet) image into a DOM <img>/<canvas> host as data: url (for UI) */
  const urls = {};
  function url(k) {
    if (urls[k]) return urls[k];
    const o = get(k); if (!o.img) return '';
    if (!o.rect && o.img.src && !(o.img instanceof HTMLCanvasElement)) return (urls[k] = o.img.src);
    const c = document.createElement('canvas'); const r = o.rect || [0, 0, o.img.width, o.img.height];
    c.width = r[2]; c.height = r[3]; c.getContext('2d').drawImage(o.img, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
    return (urls[k] = c.toDataURL());
  }
  function report() { return Object.entries(IMG).map(([k, o]) => ({ key: k, src: o.src })); }
  return { load, loadDeferred, get, frame, url, isTemp, report };
})();
