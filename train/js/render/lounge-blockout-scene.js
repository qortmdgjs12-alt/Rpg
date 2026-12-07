/**
 * Night Express Phase 1 (WI-P1-05) 라운지 객차 블록아웃 & 외형 X/Y 로더·프리뷰 빌더.
 *
 * - 기본 경로: 실제 Blender 생성 GLB(`assets/train/cars/lounge_blockout.glb` 등)를
 *   Three.js r180 `GLTFLoader`로 직접 읽어 중복 지오메트리 구현 문제를 제거한다.
 * - GLB 미생성(404) 환경에서만 `buildLoungeBlockoutScene(spec)` 폴백 및
 *   Claude Code 독립 검수(`preview-scene.mjs`, `parity-*.mjs`)용 씬을 제공한다.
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

/** 창밖 차가운 청록 설원 배경판 (객차 63노드와 분리된 프리뷰 배경) */
export function buildSnowBackdrop() {
  const backdrop = tagBlockout(new THREE.Group(), 'exterior_snow_backdrop');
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
  return backdrop;
}

function stripBlenderSuffix(name) {
  return (name || '').replace(/\.\d{3}$/, '');
}

/**
 * 실제 Blender 생성 GLB(`lounge_blockout.glb`)를 Three.js GLTFLoader로 로드.
 * - 노드명 규약(`nearwall_upper`, `ref_hero_1.7m`, `.001` 접미사 무시)과 `extras.final`을 해석한다.
 */
export async function loadLoungeBlockoutGlb(glbUrl, options = {}) {
  const { GLTFLoader } = await import('../../../hd2d/vendor/three/addons/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(glbUrl);
  const root = gltf.scene;
  root.name = 'lounge_blockout_glb_root';

  let heroRef = null;
  let nearUpper = null;
  let allFinalFalse = true;

  root.traverse(obj => {
    const base = stripBlenderSuffix(obj.name);
    if (obj.isMesh) {
      obj.castShadow = !base.startsWith('window_glass') && base !== 'floor' && base !== 'carpet_runner';
      obj.receiveShadow = true;
    }
    if (base === 'nearwall_upper') {
      nearUpper = obj;
      obj.visible = options.showNearwallUpper === true;
    }
    if (base === 'ref_hero_1.7m' || base === 'ref_hero_17m') {
      heroRef = obj;
      if (options.heroPos) obj.position.set(options.heroPos[0], options.heroPos[1], options.heroPos[2]);
      obj.visible = options.showHero !== false;
    }
    if (obj !== root && obj.parent === root && obj.userData && 'final' in obj.userData && obj.userData.final !== false) {
      allFinalFalse = false;
    }
  });

  const backdrop = options.includeBackdrop !== false ? buildSnowBackdrop() : tagBlockout(new THREE.Group(), 'exterior_snow_backdrop');
  return {
    source: 'glb',
    glbUrl,
    root,
    backdrop,
    heroRef,
    nearUpper,
    allFinalFalse,
    carNodeCount: root.children.length,
  };
}

/**
 * 실제 외형 GLB 2종(`car_exterior_X_BLOCKOUT.glb`, `car_exterior_Y_BLOCKOUT.glb`) 비교 로더.
 */
export async function loadExteriorComparisonGlb(urlX, urlY) {
  const { GLTFLoader } = await import('../../../hd2d/vendor/three/addons/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  const [gltfX, gltfY] = await Promise.all([loader.loadAsync(urlX), loader.loadAsync(urlY)]);
  const root = tagBlockout(new THREE.Group(), 'exterior_xy_comparison_glb');
  gltfX.scene.position.set(0, 0, -4.2);
  gltfY.scene.position.set(0, 0, 4.2);
  root.add(gltfX.scene);
  root.add(gltfY.scene);

  const railGround = new THREE.Mesh(
    new THREE.PlaneGeometry(50, 26),
    new THREE.MeshStandardMaterial({ color: 0x3b5369, roughness: 0.95 })
  );
  railGround.rotation.x = -Math.PI * 0.5;
  railGround.receiveShadow = true;
  root.add(railGround);
  return { source: 'glb', root };
}

/**
 * GLB 미생성 시 폴백 및 Claude Code 구조 정합 검수용 Three.js 씬 빌더 (63노드 1:1 동일).
 */
export function buildLoungeBlockoutScene(spec, options = {}) {
  const root = tagBlockout(new THREE.Group(), 'lounge_blockout_root');
  const mats = makeMaterials(spec);
  const inter = spec.interior;
  const L = inter.length;
  const W = inter.width;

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

  const { nodes: wallNodes, nearUpper } = buildWallPanelModules(spec, mats, options);
  for (const n of wallNodes) root.add(n);
  for (const n of buildWindowFrameModules(spec, mats)) root.add(n);
  root.add(buildCeilingMoldingModule(spec, mats));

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
      addBox(g, mainM, 0, (sy - 0.05) * 0.5, -0.03, sx - 0.02, sy - 0.05, sz - 0.06);
      addBox(g, accM, 0, sy - 0.025, 0, sx, 0.05, sz);
      addBox(g, accM, 0, 0.15, sz * 0.5 - 0.02, sx - 0.2, 0.04, 0.04);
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

  for (const n of buildBrassChandelierModules(spec, mats)) root.add(n);
  for (const n of buildBrassSconceModules(spec, mats)) root.add(n);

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

  const backdrop = options.includeBackdrop !== false ? buildSnowBackdrop() : tagBlockout(new THREE.Group(), 'exterior_snow_backdrop');
  return { source: 'fallback-spec', root, backdrop, heroRef, nearUpper, carNodeCount: root.children.length };
}

/**
 * 외형 X안 vs Y안 실루엣 비교 폴백 씬 빌더 (AG-8 연결부 지붕 정리 반영).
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
    const mainRoofLen = ext.bodyLength + ext.bulkheadEach * 2;
    const vestX = ext.bodyLength * 0.5 + ext.bulkheadEach + ext.vestibuleEach * 0.5;

    const bodyNode = tagBlockout(new THREE.Group(), `exterior_${key}_body`);
    addBox(bodyNode, mats.mat_panel, 0, ext.floorY + bodyH * 0.5, 0, mainRoofLen, bodyH, ext.width);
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
        addBox(roofNode, mats.mat_prop_atlas, 0, bodyWallTop + yh * 0.5, z0, mainRoofLen, yh, ext.width / rSegs + 0.02);
      }
    }
    const vestRoofH = Math.max(0.18, ext.roofRise * 0.65);
    for (const s of [-1, 1]) {
      addBox(roofNode, mats.mat_prop_atlas, s * vestX, bodyWallTop - 0.15 + vestRoofH * 0.5, 0, ext.vestibuleEach, vestRoofH, ext.width * 0.78);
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
