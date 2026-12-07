// Night Express lounge-car review checks (Claude Code owned). Pure functions over a node table + truth spec.
const strip = n => n.replace(/\.\d{3}$/, '');
const R = (id, status, msg, extra = {}) => ({ id, status, msg, ...extra }); // status: pass | fail | warn | skip

export function indexNodes(table) {
  const m = new Map();
  for (const r of table) { const k = strip(r.name); if (!m.has(k)) m.set(k, r); }
  return m;
}
const size = b => [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
const ctr = b => [(b.max[0] + b.min[0]) / 2, (b.max[1] + b.min[1]) / 2, (b.max[2] + b.min[2]) / 2];
const tolDim = (spec, v) => Math.max(Math.abs(v) * spec.tolerance.dimPct, spec.tolerance.dimAbsMin);

export function checkRequiredNodes(spec, idx) {
  const need = [...Object.keys(spec.shell), ...spec.props.map(p => p.id), ...spec.wallAttachments.map(p => p.id), ...spec.ceilingLights.map(p => p.id), spec.references.hero.id];
  const missing = need.filter(n => !idx.has(n));
  const out = [R('nodes.required', missing.length ? 'fail' : 'pass', missing.length ? `missing ${missing.length}: ${missing.join(', ')}` : `all ${need.length} required nodes present`, { severity: 'error' })];
  const wn = spec.windows.bays.flatMap((_, i) => [`window_frame_${i + 1}`, `window_glass_${i + 1}`]);
  const known = new Set([...need, ...wn, spec.references.ruler.id]);
  const extra = [...idx.keys()].filter(n => !known.has(n) && /^(prop_|ref_|window_|nearwall|wall_|door_|floor|ceiling)/.test(n));
  out.push(R('nodes.unexpected', extra.length ? 'warn' : 'pass', extra.length ? `unlisted nodes: ${extra.join(', ')}` : 'no unlisted nodes', { severity: 'warn' }));
  return out;
}

export function checkCounts(spec, idx) {
  const names = [...idx.keys()];
  const bad = [];
  for (const [k, n] of Object.entries(spec.counts)) {
    if (k === 'lightsTotal') continue;
    const c = names.filter(x => x === k || new RegExp('^' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '_\\d+$').test(x)).length;
    if (c !== n) bad.push(`${k}: ${c}/${n}`);
  }
  const lights = names.filter(x => /^prop_(chandelier|pendant)/.test(x)).length;
  if (lights !== spec.counts.lightsTotal) bad.push(`lightsTotal(chandelier+pendant): ${lights}/${spec.counts.lightsTotal}`);
  return [R('counts', bad.length ? 'fail' : 'pass', bad.length ? bad.join('; ') : `counts match (chandelier 1 + small 2 + pendant 3 = ${spec.counts.lightsTotal})`, { severity: 'error' })];
}

export function checkShell(spec, idx) {
  const out = [];
  const bad = [];
  for (const [id, exp] of Object.entries(spec.shell)) {
    const n = idx.get(id);
    if (!n || !n.bbox) continue;
    for (const [side, ref] of [['min', exp.min], ['max', exp.max]]) {
      ref.forEach((v, a) => {
        if (v === null) return;
        const d = Math.abs(n.bbox[side][a] - v);
        if (d > tolDim(spec, v) + (a === 1 && id === 'ceiling' ? 0 : 0)) bad.push(`${id}.${side}[${'xyz'[a]}] ${n.bbox[side][a].toFixed(3)} vs ${v} (Δ${d.toFixed(3)})`);
      });
    }
  }
  out.push(R('dims.shell', bad.length ? 'fail' : 'pass', bad.length ? bad.join('; ') : `shell bboxes within ±${spec.tolerance.dimPct * 100}% (min ${spec.tolerance.dimAbsMin} m)`, { severity: 'error' }));
  // interior envelope / origin / axis
  const floor = idx.get('floor');
  if (floor?.bbox) {
    const s = size(floor.bbox), c = ctr(floor.bbox);
    const L = spec.interior.length, W = spec.interior.width;
    const axisOk = Math.abs(s[0] - L) <= tolDim(spec, L) && Math.abs(s[2] - W) <= tolDim(spec, W);
    const swapped = Math.abs(s[2] - L) <= tolDim(spec, L) && Math.abs(s[0] - W) <= tolDim(spec, W);
    const originOk = Math.abs(c[0]) <= 0.05 && Math.abs(c[2]) <= 0.05 && Math.abs(floor.bbox.max[1]) <= 0.03;
    out.push(R('axis.length', axisOk ? 'pass' : 'fail', axisOk ? `floor ${s[0].toFixed(2)}×${s[2].toFixed(2)} m, length along +X` : swapped ? 'length runs along Z (axis swapped; expected X)' : `floor ${s[0].toFixed(2)}×${s[2].toFixed(2)} m != ${L}×${W}`, { severity: 'error' }));
    out.push(R('origin.floorCenter', originOk ? 'pass' : 'fail', originOk ? 'origin at interior floor centre, floor top at y=0' : `floor centre (${c.map(v => v.toFixed(2)).join(', ')}) top y=${floor.bbox.max[1].toFixed(3)}`, { severity: 'error' }));
    const nl = idx.get('nearwall_low');
    if (nl?.bbox) {
      const camSide = ctr(nl.bbox)[2] > 0;
      out.push(R('axis.camera+Z', camSide ? 'pass' : 'fail', camSide ? 'cutaway near wall on +Z (camera side)' : 'near wall is on −Z (mirrored?)', { severity: 'error' }));
    }
  }
  const nu = idx.get('nearwall_upper'), nl = idx.get('nearwall_low');
  if (nu && nl) {
    const okH = Math.abs(nl.bbox.max[1] - 0.35) <= 0.03 && Math.abs(nu.bbox.min[1] - 0.35) <= 0.03;
    out.push(R('cutaway.structure', okH ? 'pass' : 'fail', okH ? 'nearwall_low (≤0.35 m) and nearwall_upper are separate nodes' : 'near wall split height != 0.35 m', { severity: 'error' }));
  }
  return out;
}

export function checkWindows(spec, idx) {
  const W = spec.windows, bad = [], miss = [];
  W.bays.forEach((bx, i) => {
    for (const kind of ['window_frame', 'window_glass']) {
      const n = idx.get(`${kind}_${i + 1}`);
      if (!n?.bbox) { miss.push(`${kind}_${i + 1}`); continue; }
      const c = ctr(n.bbox), s = size(n.bbox);
      if (Math.abs(c[0] - bx) > 0.15) bad.push(`${kind}_${i + 1} x=${c[0].toFixed(2)} vs bay ${bx}`);
      if (kind === 'window_frame' && (Math.abs(s[0] - W.width) > 0.15 || Math.abs(s[1] - W.height) > 0.15 || Math.abs(n.bbox.min[1] - W.sill) > 0.1)) bad.push(`window_frame_${i + 1} ${s[0].toFixed(2)}×${s[1].toFixed(2)} sill ${n.bbox.min[1].toFixed(2)} vs ${W.width}×${W.height} sill ${W.sill}`);
    }
  });
  const all = [...miss.map(m => `${m} missing`), ...bad];
  return [R('windows.bays', all.length ? 'fail' : 'pass', all.length ? all.join('; ') : `${W.bays.length} window frame+glass pairs on bays ${W.bays.join(',')}`, { severity: 'error' })];
}

export function checkProps(spec, idx) {
  const bad = [];
  for (const p of spec.props) {
    const n = idx.get(p.id);
    if (!n?.bbox) continue;
    const b = n.bbox, s = size(b), c = ctr(b), tol = spec.tolerance.position;
    if (Math.abs(c[0] - p.x) > tol || Math.abs(c[2] - p.z) > tol) bad.push(`${p.id} pos (${c[0].toFixed(2)},${c[2].toFixed(2)}) vs (${p.x},${p.z})`);
    const ex = spec.tolerance.propSizeAbs;
    if (Math.abs(s[0] - p.sx) > Math.max(ex, p.sx * spec.tolerance.dimPct) || Math.abs(s[2] - p.sz) > Math.max(ex, p.sz * spec.tolerance.dimPct)) bad.push(`${p.id} footprint ${s[0].toFixed(2)}×${s[2].toFixed(2)} vs ${p.sx}×${p.sz}`);
    if (s[1] < p.h[0] - ex || s[1] > p.h[1] + ex) bad.push(`${p.id} height ${s[1].toFixed(2)} not in [${p.h}]`);
    if (Math.abs(b.min[1] - p.base) > 0.05) bad.push(`${p.id} base y ${b.min[1].toFixed(2)} vs ${p.base}`);
  }
  return [R('furniture.position', bad.length ? 'fail' : 'pass', bad.length ? bad.join('; ') : `${spec.props.length} props within ±${spec.tolerance.position} m / size / height / base`, { severity: 'error' })];
}

export function checkWallAttachments(spec, idx) {
  const bad = [];
  for (const w of spec.wallAttachments) {
    const n = idx.get(w.id);
    if (!n?.bbox) continue;
    const c = ctr(n.bbox);
    const d = Math.max(Math.abs(c[0] - w.cx), Math.abs(c[1] - w.cy), Math.abs(c[2] - w.cz));
    if (d > (w.tol ?? spec.tolerance.position)) bad.push(`${w.id} centre (${c.map(v => v.toFixed(2))}) vs (${w.cx},${w.cy},${w.cz}) Δ${d.toFixed(2)}`);
  }
  return [R('furniture.wallAttach', bad.length ? 'fail' : 'pass', bad.length ? bad.join('; ') : `${spec.wallAttachments.length} curtains/sconces/clock at spec positions`, { severity: 'error' })];
}

export function checkLights(spec, idx) {
  const bad = [];
  for (const l of spec.ceilingLights) {
    const n = idx.get(l.id);
    if (!n?.bbox) continue;
    const c = ctr(n.bbox), s = size(n.bbox);
    if (Math.abs(c[0] - l.x) > 0.1 || Math.abs(c[2] - l.z) > 0.1) bad.push(`${l.id} xz (${c[0].toFixed(2)},${c[2].toFixed(2)}) vs (${l.x},${l.z})`);
    if (Math.abs(Math.max(s[0], s[2]) - l.d) > Math.max(0.03, l.d * 0.1)) bad.push(`${l.id} Ø${Math.max(s[0], s[2]).toFixed(2)} vs ${l.d}`);
    if (n.bbox.min[1] < l.minY - 0.05) bad.push(`${l.id} hangs down to y=${n.bbox.min[1].toFixed(2)} (< ${l.minY})`);
  }
  return [R('lights.chandelierPendant', bad.length ? 'fail' : 'pass', bad.length ? bad.join('; ') : `${spec.ceilingLights.length} ceiling lights (chandelier 1 + small 2 + pendant 3) placed, diameters and drop heights ok`, { severity: 'error' })];
}

export function checkReferences(spec, idx) {
  const n = idx.get(spec.references.hero.id);
  if (!n?.bbox) return [R('ref.hero', 'fail', 'ref_hero missing', { severity: 'error' })];
  const h = size(n.bbox)[1];
  const ok = Math.abs(h - spec.references.hero.height) <= spec.references.hero.height * spec.tolerance.dimPct;
  return [R('ref.hero', ok ? 'pass' : 'fail', `ref hero height ${h.toFixed(3)} m (expected ${spec.references.hero.height} ±2%)`, { severity: 'error' })];
}

export function checkFinalFlag(table, glb, kind) {
  const flags = [];
  const scan = (e, where) => { if (e && Object.prototype.hasOwnProperty.call(e, 'final')) flags.push([where, e.final]); };
  scan(glb.json.asset?.extras, 'asset');
  scan(glb.json.scenes?.[0]?.extras, 'scene');
  table.forEach(r => scan(r.extras, r.name));
  const falses = flags.filter(f => f[1] === false).length;
  const trues = flags.filter(f => f[1] === true).length;
  if (kind === 'blockout') {
    if (!flags.length) return [R('final.flag', 'fail', 'no final:false marker found (blockout must be marked non-final)', { severity: 'error' })];
    return [R('final.flag', trues ? 'fail' : 'pass', trues ? `${trues} nodes claim final:true in a blockout` : `final:false on ${falses} nodes/scene`, { severity: 'error' })];
  }
  return [R('final.flag', falses ? 'fail' : 'pass', falses ? `${falses} nodes still final:false in a final asset` : 'no final:false markers left', { severity: 'error' })];
}

export function checkNormals(table, spec) {
  const out = [];
  const floor = table.find(r => strip(r.name) === 'floor'), ceil = table.find(r => strip(r.name) === 'ceiling');
  if (floor && floor.faceUp !== null) out.push(R('normals.floorUp', floor.faceUp > 0 ? 'pass' : 'fail', floor.faceUp > 0 ? 'floor triangles face +Y' : `floor winding faces down (Σny=${floor.faceUp.toFixed(1)}) — culled from above`, { severity: 'error' }));
  if (ceil && ceil.faceUp !== null) out.push(R('normals.ceilingDown', ceil.faceUp < 0 ? 'pass' : 'warn', ceil.faceUp < 0 ? 'ceiling inner faces point down' : `ceiling winding faces up (Σny=${ceil.faceUp.toFixed(1)}) — invisible from the cabin`, { severity: 'warn' }));
  return out;
}

const rectOf = (b, r = 0) => ({ x0: b.min[0] - r, x1: b.max[0] + r, z0: b.min[2] - r, z1: b.max[2] + r });
const ov = (a, b, e = 0.01) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > e && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > e;

export function checkCollisions(spec, idx) {
  const items = spec.props.map(p => ({ p, n: idx.get(p.id) })).filter(i => i.n?.bbox);
  const pairs = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    const key = [a.p.id, b.p.id].sort().join('|');
    if (spec.allowedOverlaps.includes(key)) continue;
    if (a.n.bbox.max[1] <= b.n.bbox.min[1] + 1e-3 || b.n.bbox.max[1] <= a.n.bbox.min[1] + 1e-3) continue; // vertically disjoint
    if (ov(rectOf(a.n.bbox), rectOf(b.n.bbox), 0.03)) pairs.push(key.replace('|', ' ↔ '));
  }
  const L = spec.interior.length / 2, W = spec.interior.width / 2, outside = [];
  for (const { p, n } of items) {
    const b = n.bbox;
    if (b.min[0] < -L - 0.03 || b.max[0] > L + 0.03 || b.min[2] < -W - 0.03 || b.max[2] > W + 0.03) outside.push(p.id);
  }
  const wallAtt = [];
  for (const w of spec.wallAttachments) {
    for (const { p, n } of items) {
      const a = idx.get(w.id); if (!a?.bbox) continue;
      if (ov(rectOf(a.bbox), rectOf(n.bbox), 0.005) && a.bbox.min[1] < n.bbox.max[1] && a.bbox.max[1] > n.bbox.min[1]) wallAtt.push(`${w.id} ↔ ${p.id}`);
    }
  }
  return [
    R('collision.furniture', pairs.length ? 'fail' : 'pass', pairs.length ? `overlapping props: ${pairs.join('; ')}` : 'no furniture overlaps (XZ+Y)', { severity: 'error' }),
    R('collision.envelope', outside.length ? 'fail' : 'pass', outside.length ? `outside interior: ${outside.join(', ')}` : 'all props inside the interior envelope', { severity: 'error' }),
    R('collision.wallAttach', wallAtt.length ? 'fail' : 'pass', wallAtt.length ? `wall items intersect furniture: ${wallAtt.join('; ')}` : 'sconces/clock/curtains clear of furniture', { severity: 'error' }),
  ];
}

export function checkPassage(spec, idx) {
  const P = spec.passage, r = P.heroRadius, L = spec.interior.length / 2, W = spec.interior.width / 2;
  const obst = spec.props.filter(p => p.collision).map(p => idx.get(p.id)).filter(n => n?.bbox).map(n => rectOf(n.bbox));
  // largest clear z-span per x column (walls included)
  let minSpan = Infinity, atX = 0;
  for (let x = -L + 0.4; x <= L - 0.4 + 1e-9; x += 0.05) {
    const iv = obst.filter(o => x >= o.x0 && x <= o.x1).map(o => [o.z0, o.z1]).sort((a, b) => a[0] - b[0]);
    let cur = -W, best = 0;
    for (const [a, b] of iv) { best = Math.max(best, a - cur); cur = Math.max(cur, b); }
    best = Math.max(best, W - cur);
    if (best < minSpan) { minSpan = best; atX = x; }
  }
  // grid reachability for a circle of hero radius from spawn to exit
  const cell = 0.05, nx = Math.round((2 * L) / cell), nz = Math.round((2 * W) / cell);
  const blocked = (x, z) => x < -L + r || x > L - r || z < -W + r || z > W - r || obst.some(o => x > o.x0 - r && x < o.x1 + r && z > o.z0 - r && z < o.z1 + r);
  const toCell = (x, z) => [Math.round((x + L) / cell), Math.round((z + W) / cell)];
  const seen = new Uint8Array(nx * nz + nx + nz + 4);
  const q = [toCell(...P.spawn)];
  const sp = q[0];
  const startBlocked = blocked(P.spawn[0], P.spawn[1]);
  let reached = false;
  if (!startBlocked) {
    seen[sp[1] * (nx + 1) + sp[0]] = 1;
    while (q.length) {
      const [i, j] = q.pop();
      const x = -L + i * cell;
      if (x >= P.exitX - r - 1e-6) { reached = true; break; }
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a > nx || b > nz) continue;
        const k = b * (nx + 1) + a;
        if (seen[k]) continue;
        if (blocked(-L + a * cell, -W + b * cell)) continue;
        seen[k] = 1; q.push([a, b]);
      }
    }
  }
  const out = [R('passage.reachable', reached ? 'pass' : 'fail', reached ? `hero (r=${r}) can walk spawn(${P.spawn}) → exit x≥${P.exitX - r}` : startBlocked ? 'spawn point is inside an obstacle' : 'no walkable route for the hero between spawn and exit', { severity: 'error' })];
  out.push(R('passage.minAisle', minSpan >= P.minAisle ? 'pass' : 'warn', `narrowest clear Z span ${minSpan.toFixed(2)} m at x=${atX.toFixed(2)} (target ≥ ${P.minAisle})`, { severity: 'warn' }));
  // occlusion rule
  const occ = [];
  for (const p of spec.props) {
    const n = idx.get(p.id); if (!n?.bbox) continue;
    if (ctr(n.bbox)[2] > P.occlusionZ && n.bbox.max[1] > P.occlusionMaxH + 0.03) occ.push(`${p.id} h=${n.bbox.max[1].toFixed(2)}`);
  }
  out.push(R('occlusion.nearSide', occ.length ? 'fail' : 'pass', occ.length ? `objects at z>${P.occlusionZ} taller than ${P.occlusionMaxH} m: ${occ.join(', ')}` : `everything at z>${P.occlusionZ} is ≤${P.occlusionMaxH} m`, { severity: 'error' }));
  // capture positions clear of obstacles
  const hits = [];
  for (const [k, [x, z]] of Object.entries(spec.capturePositions)) if (blocked(x, z)) hits.push(`${k}(${x},${z})`);
  out.push(R('capture.heroPositions', hits.length ? 'fail' : 'pass', hits.length ? `hero placed inside furniture at ${hits.join(', ')}` : 'all capture hero positions are on free floor', { severity: 'error' }));
  return out;
}

export function checkBudget(spec, table, kind) {
  const shellNames = new Set(Object.keys(spec.shell));
  let shell = 0, props = 0, total = 0;
  for (const r of table) {
    if (!r.hasMesh) continue;
    const n = strip(r.name);
    total += r.tris;
    if (shellNames.has(n) || /^window_/.test(n)) shell += r.tris; else if (!/^ref_/.test(n)) props += r.tris;
  }
  const B = spec.budgets;
  const over = [];
  if (shell > B.shellTris) over.push(`shell ${Math.round(shell)} > ${B.shellTris}`);
  if (props > B.propsTris) over.push(`props ${Math.round(props)} > ${B.propsTris}`);
  if (total > B.totalTris) over.push(`total ${Math.round(total)} > ${B.totalTris}`);
  const enforced = kind === 'final';
  return [R('budget.triangles', over.length ? (enforced ? 'fail' : 'warn') : 'pass', `tris shell ${Math.round(shell)} / props ${Math.round(props)} / total ${Math.round(total)}` + (over.length ? ` — over budget: ${over.join('; ')}${enforced ? '' : ' (not enforced for blockout)'}` : ' — within budget'), { severity: enforced ? 'error' : 'warn', tris: { shell, props, total } })];
}

export function checkUv2(table, kind) {
  if (kind !== 'final') return [R('lightmap.uv2', 'skip', 'UV2 (lightmap) is only required for final assets', { severity: 'warn' })];
  const miss = table.filter(r => r.hasMesh && !r.uv1 && !/^(ref_|window_glass)/.test(r.name)).map(r => r.name);
  return [R('lightmap.uv2', miss.length ? 'fail' : 'pass', miss.length ? `no TEXCOORD_1 on: ${miss.slice(0, 12).join(', ')}${miss.length > 12 ? '…' : ''}` : 'all meshes have a 2nd UV set', { severity: 'error' })];
}

export function runAll(spec, glb, table, { kind = 'blockout', normalNodes = true } = {}) {
  const idx = indexNodes(table);
  const nodesRes = checkRequiredNodes(spec, idx);
  const res = [...nodesRes, ...checkCounts(spec, idx), ...checkShell(spec, idx), ...checkWindows(spec, idx), ...checkProps(spec, idx), ...checkWallAttachments(spec, idx), ...checkLights(spec, idx), ...checkReferences(spec, idx), ...checkFinalFlag(table, glb, kind), ...checkCollisions(spec, idx), ...checkPassage(spec, idx), ...checkBudget(spec, table, kind), ...checkUv2(table, kind)];
  if (normalNodes) res.push(...checkNormals(table, spec));
  return res;
}
