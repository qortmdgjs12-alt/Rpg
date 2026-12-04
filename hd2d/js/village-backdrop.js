/* =========================================================
   달빛 마을 v2 원경 — 회청 황혼 하늘 그라데이션 · 2겹 산맥/침엽수 카드 · 비충돌 3D 성탑 실루엣
   - ART_DIRECTION v2.0 §3, ASSET_CONTRACT §12.4 준수
   - 충돌·이동 경로 없음, 성탑 로우폴리 합계 ≤ 8,000 tris
   ========================================================= */
import * as THREE from 'three';

/** 회청 황혼 하늘 그라데이션 돔 (#365275 → #1A2738, 하단 안개색 #2A3B4F 자연 연결) */
function createDuskSkyDome() {
  const geo = new THREE.SphereGeometry(148, 24, 16);
  const mat = new THREE.ShaderMaterial({
    name: 'VillageDuskSky',
    uniforms: {
      uZenith: { value: new THREE.Color('#273b56') },
      uMidSky: { value: new THREE.Color('#365275') },
      uHorizon: { value: new THREE.Color('#223246') },
      uLow: { value: new THREE.Color('#1a2738') },
      uMoonDir: { value: new THREE.Vector3(-0.24, 0.56, -0.79).normalize() },
    },
    vertexShader: `varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform vec3 uZenith, uMidSky, uHorizon, uLow, uMoonDir;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.25, 1.0);
        vec3 col = mix(uLow, uHorizon, smoothstep(-0.18, 0.04, h));
        col = mix(col, uMidSky, smoothstep(0.03, 0.28, h));
        col = mix(col, uZenith, smoothstep(0.28, 0.80, h));
        // 은은한 황혼 구름 띠 (상단 대기 질감)
        vec2 cuv = vec2(atan(d.x, -d.z) * 2.2, h * 9.0);
        float cl = noise(cuv) * 0.65 + noise(cuv * 2.3 + 4.1) * 0.35;
        float band = smoothstep(0.03, 0.16, h) * (1.0 - smoothstep(0.24, 0.52, h));
        col += vec3(0.035, 0.048, 0.070) * smoothstep(0.42, 0.78, cl) * band;
        // 북서쪽 황혼 달빛 확산
        float mg = pow(max(0.0, dot(d, uMoonDir)), 14.0);
        col += vec3(0.09, 0.12, 0.17) * mg;
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

/** 절차적 산맥·침엽수 능선 알파 카드 텍스처 (2겹 원경 레이어용) */
function ridgeTexture({ kind = 'mountain', colorTop = '#2a3d52', colorBot = '#1a2636', seed = 1 }) {
  const W = 512, H = 192;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, colorTop); grad.addColorStop(1, colorBot);
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(0, H);
  for (let i = 0; i <= W; i += 2) {
    const t = i / W;
    const a = t * Math.PI * 2;
    let y;
    if (kind === 'mountain') {
      const p1 = Math.sin(a * 3 + seed) * 26 + Math.sin(a * 7 + seed * 2.1) * 14 + Math.cos(a * 13 + seed * 0.7) * 6;
      const saddle = Math.exp(-Math.pow((t - 0.5) * 6.5, 2)) * 18; // 중앙 성탑 뒤 능선 살짝 낮춤
      y = H * 0.44 - p1 + saddle;
    } else {
      // 침엽수 톱니 수림 실루엣
      const base = H * 0.52 - Math.sin(a * 4 + seed) * 16 - Math.cos(a * 9 + seed * 1.4) * 9;
      const pine = ((i * 7 + seed * 13) % 14) < 7 ? -((i * 7 + seed * 13) % 7) * 3.8 : -(13 - ((i * 7 + seed * 13) % 14)) * 3.8;
      y = base + pine;
    }
    g.lineTo(i, Math.max(8, Math.min(H - 12, y)));
  }
  g.lineTo(W, H); g.closePath(); g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** 2겹 원경 산맥·침엽수림 알파 카드 링 (비충돌) */
function createRidgeLayers() {
  const group = new THREE.Group();
  group.name = 'village_ridge_cards';
  const specs = [
    // 원경 산맥 (바깥 겹 — 성탑 첨탑 뒤 황혼 하늘이 드러나도록 높이 조절)
    { r: 96, h: 24, y: -1.8, arc: Math.PI * 1.38, rotY: Math.PI * 0.31, tex: ridgeTexture({ kind: 'mountain', colorTop: '#2d4158', colorBot: '#1b2839', seed: 1.7 }), rep: 2 },
    // 근경 침엽수림 능선 (안쪽 겹 — 성채 기단 아래 계곡 수림대)
    { r: 64, h: 15, y: -5.2, arc: Math.PI * 1.44, rotY: Math.PI * 0.28, tex: ridgeTexture({ kind: 'conifer', colorTop: '#1d2c3c', colorBot: '#131d29', seed: 4.3 }), rep: 3 },
  ];
  for (const s of specs) {
    s.tex.repeat.set(s.rep, 1);
    // 열린 원통 호 — 북·서·동 원경 감싸기 (카메라 쪽 남측은 비워 시야 차단 방지)
    const geo = new THREE.CylinderGeometry(s.r, s.r, s.h, 40, 1, true, Math.PI - s.arc / 2, s.arc);
    const mat = new THREE.MeshBasicMaterial({
      map: s.tex,
      transparent: false,
      alphaTest: 0.45,
      side: THREE.BackSide,
      fog: true,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(-18, s.y, -18);
    m.rotation.y = 0;
    m.castShadow = false;
    m.receiveShadow = false;
    group.add(m);
  }
  return group;
}

/** 비충돌 3D 로우폴리 성탑·성문·성벽 실루엣 (≤ 8,000 tris, 실측 ~1,650 tris) */
function createDistantCastle() {
  const G = new THREE.Group();
  G.name = 'village_distant_castle';
  // 북서 원경 축(-28.5, -11.2, -72): 20° 카메라 시야선 상단 10~40% 대역에 쌍둥이 성탑·첨탑이 황혼 하늘을 배경으로 걸리도록 배치
  G.position.set(-28.5, -11.2, -72.0);
  G.scale.setScalar(0.86);
  G.rotation.y = 0.04;

  const stoneMain = new THREE.MeshStandardMaterial({ color: 0x48556a, roughness: 0.90, metalness: 0.04 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x333e50, roughness: 0.94, metalness: 0.04 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2a3648, roughness: 0.82, metalness: 0.06 });
  const bannerMat = new THREE.MeshStandardMaterial({ color: 0x2c384c, roughness: 0.9 });
  const emberMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e0a55c') });
  const torchMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#cf823e') });

  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    if (rz) m.rotation.z = rz;
    m.castShadow = false;
    m.receiveShadow = false;
    G.add(m);
    return m;
  };

  // 성채 암반 기단
  add(new THREE.BoxGeometry(36, 3.2, 12), stoneDark, 0, 1.4, -1.5);

  // 중앙 성문동 + 성문 아치 개구부
  add(new THREE.BoxGeometry(10.5, 5.6, 5.2), stoneMain, 0, 5.5, 0);
  add(new THREE.BoxGeometry(3.2, 3.4, 5.4), stoneDark, 0, 4.2, 0.1);
  add(new THREE.CylinderGeometry(1.6, 1.6, 5.4, 10, 1, false, 0, Math.PI), stoneDark, 0, 5.9, 0.1, Math.PI / 2, 0, Math.PI / 2);
  add(new THREE.SphereGeometry(0.22, 6, 5), emberMat, 0, 5.1, 2.55);
  for (const sx of [-2.35, 2.35]) {
    add(new THREE.SphereGeometry(0.19, 6, 5), torchMat, sx, 4.3, 2.75);
    add(new THREE.BoxGeometry(0.85, 2.0, 0.08), bannerMat, sx * 1.15, 6.8, 2.68);
  }
  for (let i = -4; i <= 4; i += 2) {
    add(new THREE.BoxGeometry(1.1, 0.80, 0.65), stoneMain, i * 1.05, 8.65, 2.3);
  }

  // 좌·우 쌍둥이 원형 성탑 (총 2기)
  const addTower = (tx, tz, r, h, hasSpire = false) => {
    add(new THREE.CylinderGeometry(r, r * 1.08, h, 14), stoneMain, tx, 2.8 + h / 2, tz);
    add(new THREE.CylinderGeometry(r * 1.18, r * 1.06, 1.15, 14), stoneDark, tx, 2.8 + h + 0.45, tz);
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      add(new THREE.BoxGeometry(0.72, 0.78, 0.58), stoneMain, tx + Math.cos(ang) * r * 1.1, 2.8 + h + 1.35, tz + Math.sin(ang) * r * 1.1, 0, -ang);
    }
    if (hasSpire) {
      add(new THREE.ConeGeometry(r * 1.05, 3.6, 12), roofMat, tx, 2.8 + h + 2.8, tz);
    }
    for (const wy of [0.55, 0.78]) {
      add(new THREE.BoxGeometry(0.32, 0.78, 0.14), emberMat, tx, 2.8 + h * wy, tz + r + 0.04);
    }
  };
  addTower(-6.4, 0.4, 2.35, 7.8, false);
  addTower(6.4, 0.4, 2.35, 7.6, false);
  addTower(0.0, -4.4, 2.55, 9.4, true);

  // 좌·우 외곽 성벽 + 보조 모서리 망루
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(9.5, 4.8, 3.2), stoneMain, sx * 12.6, 5.0, -0.8);
    for (let j = 0; j < 4; j++) {
      add(new THREE.BoxGeometry(1.0, 0.75, 0.55), stoneMain, sx * (9.2 + j * 2.2), 7.75, 0.65);
    }
    addTower(sx * 16.8, -0.6, 1.85, 6.4, false);
  }

  return G;
}

/** 달빛 마을 v2 원경 전체 구축 — 하늘 그라데이션 + 2겹 산맥/수림 카드 + 비충돌 3D 성탑 실루엣 */
export function buildVillageBackdrop(W) {
  const skyDome = createDuskSkyDome();
  const ridges = createRidgeLayers();
  const castle = createDistantCastle();
  W.scene.add(skyDome, ridges, castle);
  W.backdrop = { skyDome, ridges, castle };
  return W.backdrop;
}
