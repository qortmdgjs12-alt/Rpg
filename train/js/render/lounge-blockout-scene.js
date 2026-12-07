/**
 * Night Express Phase 1 (WI-P1-05) 라운지 객차 블록아웃 & 외형 X/Y 비교 Three.js r180 프리뷰 빌더.
 *
 * - 단일 사양 JSON(train/tools/blender/lounge_blockout_spec.json)과 5대 독립 모듈
 *   (train/js/render/modules/lounge-kit-modules.js)을 소비하여
 *   Blender 제작 스크립트(build_lounge_blockout.py)와 1:1 노드명·피벗·치수·재질 구조를 유지한다.
 * - 모든 블록아웃 노드는 userData.final = false를 표기한다 (최종 그래픽 증거 아님).
 */
import * as THREE from '../../../hd2d/vendor/three/three.module.min.js';
import {
  archY,
  tagBlockout,
  addBox,
  addCyl,
  buildWindowFrameModules,
  buildWallPanelModules,
  buildCeilingMoldingModule,
  buildVelvetSeatingModule,
  buildBrassChandelierModules,
  buildBrassSconceModules,
} from './modules/lounge-kit-modules.js';

export { archY };

function makeMaterials(spec) {
  const mats = {};
  for (const [name, cfg] of Object.entries(spec.materials)) {
    const isGlass = (cfg.opacity ?? 1) < 1;
    const mat = new THREE.MeshStandardMaterial({
      name,
      color: new THREE.Color(cfg.color),
      roughness: cfg.roughness ?? 0.7,
      metalness: cfg.metalness ?? 0.0,
      transparent: isGlass,
      opacity: cfg.opacity ?? 1.0,
      depthWrite: !isGlass,
      side: isGlass ? THREE.DoubleSide : THREE.FrontSide,
    });
    if (cfg.emissive) {
      mat.emissive = new THREE.Color(cfg.emissive);
      mat.emissiveIntensity = cfg.emissiveIntensity ?? 2.0;
    }
    mats[name] = mat;
  }
  return mats;
}

/**
 * 라운지 객차 내부 블록아웃 + 창밖 설원 배경 구성 (Blender GLB와 노드 트리 1:1 동일).
 */
export function buildLoungeBlockoutScene(spec, options = {}) {
  const root = tagBlockout(new THREE.Group(), 'lounge_blockout_root');
  const mats = makeMaterials(spec);
  const inter = spec.interior;
  const L = inter.length;
  const W = inter.width;

  // 1) 바닥 & 카펫 러너
  const floorGeo = new THREE.PlaneGeometry(L, W, 20, 6);
  floorGeo.rotateX(-Math.PI * 0.5);
  const floor = tagBlockout(new THREE.Mesh(floorGeo, mats.mat_wood_floor), 'floor');
  floor.receiveShadow = true;
  root.add(floor);

  const cr = inter.carpetRunner;
  const carpet = tagBlockout(new THREE.Group(), 'carpet_runner');
  const crCenterX = (cr.xMin + cr.xMax) * 0.5;
  const crLen = cr.xMax - cr.xMin;
  addBox(carpet, mats.mat_carpet_runner, crCenterX, cr.thickness * 0.5, 0, crLen, cr.thickness, cr.width, false, true);
  for (const s of [-1, 1]) {
    addBox(carpet, mats.mat_brass, crCenterX, cr.thickness + 0.002, s * (cr.width * 0.5 - 0.04), crLen, 0.004, 0.04, false, true);
  }
  root.add(carpet);

  // 2) 독립 모듈 1·2·3: 벽면 패널/절개벽/연결문, 창틀/창유리, 아치형 천장/코니스
  const { nodes: wallNodes, nearUpper } = buildWallPanelModules(spec, mats, options);
  for (const n of wallNodes) root.add(n);
  for (const n of buildWindowFrameModules(spec, mats)) root.add(n);
  root.add(buildCeilingMoldingModule(spec, mats));

  // 3) §3 가구·소품 프록시 (벨벳 소파군은 독립 모듈 4 사용)
  for (const p of spec.props) {
    if (p.module === 'prop_velvet_sofa') {
      root.add(buildVelvetSeatingModule(p, mats));
      continue;
    }

    const [px, py, pz] = p.pos;
    const g = tagBlockout(new THREE.Group(), p.id);
    g.position.set(px, py, pz);
    const mainM = mats[p.material];
    const accM = mats[p.accent || p.material];

    if (p.kind === 'stool') {
      addCyl(g, accM, 0, p.height * 0.42, 0, p.diameter * 0.18, p.height * 0.84, 12);
      addCyl(g, mainM, 0, p.height - 0.06, 0, p.diameter * 0.5, 0.12, 16);
    } else if (p.kind === 'barcounter') {
      const [sx, sy, sz] = p.size;
      addBox(g, mainM, 0, sy * 0.5, 0, sx, sy, sz);
      addBox(g, accM, 0, sy + 0.02, 0, sx + 0.04, 0.04, sz + 0.04);
      addBox(g, accM, 0, 0.15, sz * 0.5 + 0.05, sx - 0.2, 0.04, 0.04);
    } else if (p.kind === 'round_table') {
      const r = p.diameter * 0.5;
      addCyl(g, mainM, 0, p.height - 0.04, 0, r, 0.08, 18);
      addCyl(g, mats.mat_brass, 0, (p.height - 0.08) * 0.5, 0, 0.06, p.height - 0.08, 10);
      addCyl(g, mats.mat_brass, 0, 0.03, 0, r * 0.5, 0.06, 14);
      addCyl(g, accM, 0, p.height + 0.14, 0, 0.10, 0.26, 12, 'Y', false, false);
    } else if (p.kind === 'piano') {
      const [sx, sy, sz] = p.size;
      addBox(g, mainM, 0, sy * 0.5, -0.08, sx, sy, sz - 0.16);
      addBox(g, accM, 0, 0.72, sz * 0.5 - 0.12, sx - 0.04, 0.12, 0.24);
    } else if (p.kind === 'plant') {
      const r = p.diameter * 0.5;
      addCyl(g, accM, 0, p.height * 0.28, 0, r * 0.65, p.height * 0.56, 12);
      addCyl(g, mainM, 0, p.height * 0.72, 0, r, p.height * 0.48, 12);
    } else if (p.kind === 'floorlamp') {
      const r = p.diameter * 0.5;
      addCyl(g, mainM, 0, 0.03, 0, r * 0.8, 0.06, 12);
      addCyl(g, mainM, 0, p.height * 0.45, 0, 0.028, p.height * 0.9, 8);
      addCyl(g, accM, 0, p.height - 0.16, 0, r, 0.32, 12, 'Y', false, false);
    } else {
      const [sx, sy, sz] = p.size;
      addBox(g, mainM, 0, sy * 0.5, 0, sx, sy, sz);
    }
    root.add(g);
  }

  // 4) 벽 부착물: 커튼 ×6, 벽시계 ×1
  for (const c of spec.wallAttachments.curtains) {
    const g = tagBlockout(new THREE.Group(), c.id);
    g.position.set(c.x, c.yMin, c.z);
    const ch = c.yMax - c.yMin;
    for (const s of [-1, 1]) {
      addBox(g, mats.mat_velvet, s * (c.windowWidth * 0.5 + 0.11), ch * 0.5, 0, 0.22, ch, 0.10);
    }
    addBox(g, mats.mat_brass, 0, ch + 0.04, 0, c.windowWidth + 0.48, 0.07, 0.10);
    root.add(g);
  }

  const clk = spec.wallAttachments.clock;
  const gClk = tagBlockout(new THREE.Group(), clk.id);
  gClk.position.set(clk.x, clk.y, clk.z);
  addCyl(gClk, mats.mat_brass, 0, 0, 0, clk.diameter * 0.5, clk.depth, 16, 'Z', false, false);
  root.add(gClk);

  // 5) 독립 모듈 5: 천장 조명(메인 샹들리에 1, 보조 2, 펜던트 3) & 벽등 ×4
  for (const n of buildBrassChandelierModules(spec, mats)) root.add(n);
  for (const n of buildBrassSconceModules(spec, mats)) root.add(n);

  // 6) 레퍼런스: ref_hero_1.7m & ref_ruler_x (Blender GLB와 동일 63노드 구조)
  const heroCfg = spec.references.hero;
  const heroPos = options.heroPos || heroCfg.pos;
  const heroRef = tagBlockout(new THREE.Group(), heroCfg.id);
  heroRef.position.set(heroPos[0], heroPos[1], heroPos[2]);
  addCyl(heroRef, mats.mat_ref_hero, 0, heroCfg.height * 0.5, 0, heroCfg.diameter * 0.5, heroCfg.height, 16, 'Y', true, false);
  addBox(heroRef, mats.mat_emissive_warm, 0, heroCfg.height - 0.25, heroCfg.diameter * 0.48, 0.22, 0.10, 0.08, false, false);
  heroRef.visible = options.showHero !== false;
  root.add(heroRef);

  const rul = spec.references.ruler;
  const ruler = tagBlockout(new THREE.Group(), rul.id);
  addBox(ruler, mats.mat_ref_ruler, 0, 0.015, rul.z, rul.xMax - rul.xMin, 0.03, 0.05, false, false);
  for (let x = rul.xMin; x <= rul.xMax + 1e-4; x += rul.step) {
    const h = Math.abs(x % 2) < 1e-4 ? 0.14 : 0.08;
    addBox(ruler, mats.mat_ref_ruler, x, h * 0.5, rul.z, 0.04, h, 0.08, false, false);
  }
  root.add(ruler);

  // 선택적 NPC 프록시 (기본 OFF -> GLB와 정확히 63개 노드 일치)
  if (options.showNpcRefs === true) {
    for (const npc of spec.references.npcs) {
      const ng = tagBlockout(new THREE.Group(), npc.id);
      ng.position.set(npc.pos[0], npc.pos[1], npc.pos[2]);
      addCyl(ng, mats.mat_ceiling, 0, npc.height * 0.5, 0, npc.diameter * 0.5, npc.height, 12, 'Y', true, false);
      root.add(ng);
    }
  }

  // 창밖 설원 배경판 (프리뷰 대비 확인용, 별도 루트 반환으로 객차 63노드와 분리)
  const backdrop = tagBlockout(new THREE.Group(), 'exterior_snow_backdrop');
  if (options.includeBackdrop !== false) {
    const snowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 26),
      new THREE.MeshStandardMaterial({ color: 0x486985, roughness: 0.95 })
    );
    snowPlane.rotation.x = -Math.PI * 0.5;
    snowPlane.position.set(0, -0.8, -14);
    backdrop.add(snowPlane);

    const skyPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 28),
      new THREE.MeshBasicMaterial({ color: 0x162b3d })
    );
    skyPlane.position.set(0, 8.5, -24);
    backdrop.add(skyPlane);

    const treeMat = new THREE.MeshStandardMaterial({ color: 0x102533, roughness: 0.9 });
    const coneGeo = new THREE.ConeGeometry(1.1, 4.6, 7);
    for (let i = -14; i <= 14; i += 2.3) {
      const t = new THREE.Mesh(coneGeo, treeMat);
      t.position.set(i * 1.4, 1.5, -7.5 - Math.abs(Math.sin(i * 1.7)) * 6.0);
      backdrop.add(t);
    }
  }

  return { root, backdrop, heroRef, nearUpper, carNodeCount: root.children.length };
}

/**
 * 외형 X안 vs Y안 실루엣 비교 프록시 씬 빌더 (Blender 외형 GLB와 1:1 동일 구조).
 */
export function buildExteriorComparisonScene(spec) {
  const root = tagBlockout(new THREE.Group(), 'exterior_xy_comparison');
  const mats = makeMaterials(spec);

  const offsets = { X: -4.2, Y: 4.2 };
  for (const key of ['X', 'Y']) {
    const ext = spec.exteriors[key];
    const g = tagBlockout(new THREE.Group(), ext.id);
    g.position.set(0, 0, offsets[key]);

    const bodyWallTop = ext.height - ext.roofRise;
    const bodyH = bodyWallTop - ext.floorY;

    const bodyNode = tagBlockout(new THREE.Group(), `exterior_${key}_body`);
    addBox(bodyNode, mats.mat_panel, 0, ext.floorY + bodyH * 0.5, 0, ext.bodyLength + ext.bulkheadEach * 2, bodyH, ext.width);
    const vestX = ext.bodyLength * 0.5 + ext.bulkheadEach + ext.vestibuleEach * 0.5;
    for (const s of [-1, 1]) {
      addBox(bodyNode, mats.mat_prop_atlas, s * vestX, ext.floorY + (bodyH - 0.15) * 0.5, 0, ext.vestibuleEach, bodyH - 0.15, ext.width * 0.78);
    }
    g.add(bodyNode);

    const roofNode = tagBlockout(new THREE.Group(), `exterior_${key}_roof`);
    const rSegs = 12;
    for (let i = 0; i < rSegs; i++) {
      const z0 = -ext.width * 0.5 + (ext.width * (i + 0.5)) / rSegs;
      const yh = archY(z0, ext.width, bodyWallTop, ext.height) - bodyWallTop;
      if (yh > 0.01) {
        addBox(roofNode, mats.mat_prop_atlas, 0, bodyWallTop + yh * 0.5, z0, ext.length, yh, ext.width / rSegs + 0.02);
      }
    }
    g.add(roofNode);

    const winNode = tagBlockout(new THREE.Group(), `exterior_${key}_windows`);
    for (const bx of ext.windowBaysX) {
      for (const s of [-1, 1]) {
        addBox(winNode, mats.mat_emissive_warm, bx, ext.floorY + ext.windowSillRelY + ext.windowHeight * 0.5, s * (ext.width * 0.5 + 0.02), ext.windowWidth, ext.windowHeight, 0.04, false, false);
      }
    }
    g.add(winNode);

    const bogieNode = tagBlockout(new THREE.Group(), `exterior_${key}_bogies`);
    addBox(bogieNode, mats.mat_prop_atlas, 0, ext.floorY - 0.25, 0, ext.length - 1.0, 0.5, ext.width * 0.72);
    const wr = ext.wheelDia * 0.5;
    for (const bx of ext.bogieX) {
      for (const dx of [-1.1, 1.1]) {
        for (const sz of [-0.85, 0.85]) {
          addCyl(bogieNode, mats.mat_brass, bx + dx, wr, sz, wr, 0.16, 16, 'Z');
        }
      }
    }
    g.add(bogieNode);

    root.add(g);
  }

  const railGround = new THREE.Mesh(
    new THREE.PlaneGeometry(50, 26),
    new THREE.MeshStandardMaterial({ color: 0x3b5369, roughness: 0.95 })
  );
  railGround.rotation.x = -Math.PI * 0.5;
  railGround.receiveShadow = true;
  root.add(railGround);

  return root;
}
