// 단일 GLB(소품) 예산 측정 — 삼각형, 드로콜(프리미티브), 재질 등급(Standard/Physical), 텍스처 크기·비압축 GPU 메모리.
// 의존성 없는 Node 22 ESM. 트라이얼 GLB 두 점을 같은 기준으로 비교하기 위한 도구(Claude Code 소유).
//
//   node train/tools/review/glb-budget.mjs <a.glb> [b.glb ...] [--json out.json] [--md]
//        [--gpu-mb 6] [--tris 1400] [--draws 3]
//
// 종료코드: 0 전 항목 통과 · 1 예산 초과 있음 · 2 사용법/읽기 오류. 예산 기본값은 모두 시험값이다.
// GPU 메모리 = 고유 이미지마다 RGBA8 전체 밉 체인 합계(디코드 후 업로드 기준). KTX2는 압축 포맷이라
// 메모리를 추정하지 않고 파일 바이트를 쓰며 `ktx2:true`로 표시한다(미측정).
import { statSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { readGlbFile } from './glb.mjs';

const PHYSICAL_EXT = new Set([
  'KHR_materials_sheen', 'KHR_materials_clearcoat', 'KHR_materials_transmission', 'KHR_materials_volume',
  'KHR_materials_specular', 'KHR_materials_ior', 'KHR_materials_iridescence', 'KHR_materials_anisotropy',
  'KHR_materials_dispersion', 'KHR_materials_diffuse_transmission',
]);
const SLOTS = ['baseColorTexture', 'metallicRoughnessTexture', 'normalTexture', 'occlusionTexture', 'emissiveTexture'];

export function imageDims(bytes, mime) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), fmt: 'png' };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) { o++; continue; }
      const m = b[o + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: b.readUInt16BE(o + 7), h: b.readUInt16BE(o + 5), fmt: 'jpeg' };
      o += 2 + b.readUInt16BE(o + 2);
    }
  }
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const k = b.toString('ascii', 12, 16);
    if (k === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3), fmt: 'webp' };
    if (k === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, fmt: 'webp' };
    if (k === 'VP8L') { const v = b.readUInt32LE(21); return { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff), fmt: 'webp' }; }
  }
  if (b.length > 28 && b[0] === 0xab && b.toString('ascii', 1, 5) === 'KTX ') return { w: b.readUInt32LE(20), h: b.readUInt32LE(24), fmt: 'ktx2' };
  return { w: 0, h: 0, fmt: mime || 'unknown' };
}

/** RGBA8 + 전체 밉 체인(1×1까지)의 바이트 수. */
export function rgba8MipBytes(w, h) {
  let total = 0;
  for (;;) {
    total += w * h * 4;
    if (w === 1 && h === 1) break;
    w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
  }
  return total;
}

export function measureGlb(path) {
  const { json: j, bin } = readGlbFile(path);
  const view = (i) => { const v = j.bufferViews[i]; return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
  let tris = 0; let prims = 0; const uvSets = new Set(); const attrs = new Set();
  const usedMeshes = new Set((j.nodes || []).filter((n) => n.mesh !== undefined).map((n) => n.mesh));
  for (const mi of usedMeshes) {
    for (const p of j.meshes[mi].primitives) {
      prims++;
      const idx = p.indices !== undefined ? j.accessors[p.indices].count : j.accessors[p.attributes.POSITION].count;
      tris += Math.floor(idx / 3);
      for (const a of Object.keys(p.attributes)) { attrs.add(a); if (a.startsWith('TEXCOORD_')) uvSets.add(a); }
    }
  }
  const images = (j.images || []).map((im, i) => {
    const raw = im.bufferView !== undefined ? view(im.bufferView) : null;
    const d = raw ? imageDims(raw, im.mimeType) : { w: 0, h: 0, fmt: im.uri ? 'external' : 'unknown' };
    const compressed = d.fmt === 'ktx2';
    return {
      index: i, name: im.name || `image_${i}`, fmt: d.fmt, w: d.w, h: d.h, encodedBytes: raw ? raw.byteLength : 0,
      gpuBytes: compressed || !d.w ? (raw ? raw.byteLength : 0) : rgba8MipBytes(d.w, d.h), ktx2: compressed, usedBy: [],
    };
  });
  const textureSource = (ti) => {
    const t = j.textures[ti]; const ext = t.extensions || {};
    return t.source ?? ext.KHR_texture_basisu?.source ?? ext.EXT_texture_webp?.source;
  };
  const materials = (j.materials || []).map((m, mi) => {
    const exts = Object.keys(m.extensions || {});
    const slots = {};
    const pbr = m.pbrMetallicRoughness || {};
    const refs = { baseColorTexture: pbr.baseColorTexture, metallicRoughnessTexture: pbr.metallicRoughnessTexture, normalTexture: m.normalTexture, occlusionTexture: m.occlusionTexture, emissiveTexture: m.emissiveTexture };
    for (const s of SLOTS) {
      const r = refs[s]; if (!r) continue;
      const src = textureSource(r.index); const im = images[src];
      slots[s] = { image: im?.name, size: im ? `${im.w}×${im.h}` : '?', texCoord: r.texCoord || 0 };
      if (im) im.usedBy.push(`${m.name || mi}.${s}`);
    }
    const unlit = exts.includes('KHR_materials_unlit');
    const physicalExt = exts.filter((e) => PHYSICAL_EXT.has(e));
    return {
      name: m.name || `material_${mi}`, three: unlit ? 'MeshBasicMaterial' : physicalExt.length ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial',
      physicalExt, extensions: exts, doubleSided: !!m.doubleSided, alphaMode: m.alphaMode || 'OPAQUE', slots,
    };
  });
  const gpuBytes = images.reduce((a, i) => a + i.gpuBytes, 0);
  const node0 = (j.nodes || []).find((n) => n.mesh !== undefined);
  return {
    file: basename(path), fileBytes: statSync(path).size, tris, drawCallsPerInstance: prims, nodes: (j.nodes || []).length,
    meshNodeName: node0?.name, extras: node0?.extras || null,
    attributes: [...attrs].sort(), uvSets: [...uvSets].sort(),
    extensionsUsed: j.extensionsUsed || [], extensionsRequired: j.extensionsRequired || [],
    materials, images, textureCount: images.length, gpuBytes, gpuMiB: gpuBytes / 1048576,
    compressedTextures: images.some((i) => i.ktx2), requiresPhysical: materials.some((m) => m.three === 'MeshPhysicalMaterial'),
  };
}

export function judge(r, opt) {
  const checks = [
    ['tris', r.tris <= opt.tris, `${r.tris} / ≤${opt.tris} tris`],
    ['draws', r.drawCallsPerInstance <= opt.draws, `${r.drawCallsPerInstance} / ≤${opt.draws} 프리미티브(드로콜/개체)`],
    ['gpu', r.compressedTextures ? null : r.gpuMiB <= opt.gpuMb, `${r.gpuMiB.toFixed(2)} MiB / ≤${opt.gpuMb} MiB (비압축 RGBA8+밉${r.compressedTextures ? ', KTX2 포함: 미측정' : ''})`],
    ['standard', !r.requiresPhysical, r.requiresPhysical ? `MeshPhysicalMaterial 필요: ${[...new Set(r.materials.flatMap((m) => m.physicalExt))].join(', ')}` : '전 재질 MeshStandardMaterial'],
    ['uv1', r.uvSets.includes('TEXCOORD_1') ? true : null, r.uvSets.includes('TEXCOORD_1') ? 'UV1(라이트맵) 있음' : 'UV1 없음(라이트맵 합치기 불가)'],
  ];
  return checks.map(([id, ok, msg]) => ({ id, status: ok === null ? 'na' : ok ? 'pass' : 'fail', msg }));
}

function cli() {
  const args = process.argv.slice(2);
  const files = []; const opt = { gpuMb: 6, tris: 1400, draws: 3 }; let jsonOut = null; let md = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--json') jsonOut = args[++i];
    else if (a === '--md') md = true;
    else if (a === '--gpu-mb') opt.gpuMb = Number(args[++i]);
    else if (a === '--tris') opt.tris = Number(args[++i]);
    else if (a === '--draws') opt.draws = Number(args[++i]);
    else if (a.startsWith('--')) { console.error(`알 수 없는 옵션 ${a}`); process.exit(2); }
    else files.push(a);
  }
  if (!files.length) { console.error('사용법: node glb-budget.mjs <a.glb> [b.glb …] [--json out] [--md] [--gpu-mb 6] [--tris 1400] [--draws 3]'); process.exit(2); }
  const out = []; let failed = false;
  for (const f of files) {
    let r;
    try { r = measureGlb(f); } catch (e) { console.error(`${f}: ${e.message}`); process.exit(2); }
    r.verdicts = judge(r, opt); out.push(r);
    if (r.verdicts.some((v) => v.status === 'fail')) failed = true;
    console.log(`\n== ${r.file}  (${(r.fileBytes / 1048576).toFixed(2)} MB 파일, tris ${r.tris}, 프리미티브 ${r.drawCallsPerInstance}, 텍스처 ${r.textureCount}장, ${r.gpuMiB.toFixed(2)} MiB)`);
    for (const m of r.materials) console.log(`  재질 ${m.name.padEnd(14)} → ${m.three}${m.physicalExt.length ? ` (${m.physicalExt.join(', ')})` : ''}`);
    for (const i of r.images) console.log(`  텍스처 ${i.name.padEnd(26)} ${String(i.w).padStart(4)}×${String(i.h).padEnd(4)} ${i.fmt.padEnd(4)} 인코딩 ${(i.encodedBytes / 1024).toFixed(0).padStart(5)} KiB  GPU ${(i.gpuBytes / 1048576).toFixed(2)} MiB  ← ${i.usedBy.join(', ')}`);
    for (const v of r.verdicts) console.log(`  ${v.status.toUpperCase().padEnd(4)} ${v.id.padEnd(9)} ${v.msg}`);
  }
  if (md) {
    console.log('\n| 파일 | tris | 프리미티브 | 재질 등급 | 텍스처 수 | 비압축 GPU MiB | UV |\n| --- | ---: | ---: | --- | ---: | ---: | --- |');
    for (const r of out) console.log(`| ${r.file} | ${r.tris} | ${r.drawCallsPerInstance} | ${[...new Set(r.materials.map((m) => m.three.replace('Material', '').replace('Mesh', '')))].join('+')} | ${r.textureCount} | ${r.gpuMiB.toFixed(2)} | ${r.uvSets.join(',')} |`);
  }
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ options: opt, results: out }, null, 1));
  process.exit(failed ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) cli();
