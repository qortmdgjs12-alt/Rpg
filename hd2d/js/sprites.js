/* =========================================================
   2D 픽셀 스프라이트를 3D 공간에 세우는 액터
   - 발 기준점(pivot)을 지면에 고정, 카메라 쪽으로 약간 기울인 빌보드
   - 실루엣 그림자(알파 컷 깊이 재질) + 발밑 원형 그림자
   - 가려졌을 때 보이는 실루엣 패스 (GreaterDepth)
   ========================================================= */
import * as THREE from 'three';
import { PX } from './maps.js';
import { radial } from './textures.js';
import { hdImage, hdFrame, resolveHD } from './sprite-hd.js';

/* v4.5.2 또렷한 텍셀 샘플링: 텍셀 안쪽은 중심 색 그대로(도트 유지), 텍셀 경계만 화면 1px 폭으로 이어 붙인다 (블러 아님).
   비정수 배율·기울어진 빌보드에서 생기는 계단·깜빡임을 줄인다. 선형 필터 텍스처와 함께 쓴다. */
const CRISP = `vec2 crispUv(sampler2D t, vec2 uv) { vec2 s = vec2(textureSize(t, 0)); vec2 p = uv * s; vec2 i = floor(p + .5); vec2 f = p - i;
  vec2 w = max(fwidth(p), vec2(1e-4)); return (i + clamp(f / w, -.5, .5)) / s; }`;
function crispMaterial(m) {
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', CRISP + '\nvoid main() {')
      .replace('#include <map_fragment>', '#ifdef USE_MAP\n vec4 sampledDiffuseColor = texture2D( map, crispUv( map, vMapUv ) );\n diffuseColor *= sampledDiffuseColor;\n#endif')
      .replace('#include <emissivemap_fragment>', '#ifdef USE_EMISSIVEMAP\n vec4 emissiveColor = texture2D( emissiveMap, crispUv( emissiveMap, vEmissiveMapUv ) );\n totalEmissiveRadiance *= emissiveColor.rgb;\n#endif');
  };
  m.customProgramCacheKey = () => 'crisp-sprite';
  return m;
}
const spriteTexture = img => { const t = baseTexture(img).clone(); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; };
/** 맵별 스프라이트 자체 발광 (낮을수록 주변 광원 색·명암을 더 받는다) */
export const spriteLook = { emissive: .24 };

const planeGeo = (() => { const g = new THREE.PlaneGeometry(1, 1); g.translate(.5, .5, 0); return g; })();
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
let blobMat = null;
const baseTex = new Map();
export function baseTexture(img) {
  let t = baseTex.get(img);
  if (!t) { t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; baseTex.set(img, t); }
  return t;
}
export function releaseBaseTexture(img) {
  const t = baseTex.get(img);
  if (!t) return;
  baseTex.delete(img);
  t.dispose();
}
export function cachedBaseTextures() { return baseTex.values(); }

const SIL_VS = `uniform vec4 uFrame; varying vec2 vUv; void main(){ vUv = uFrame.xy + uv * uFrame.zw; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`;
const SIL_FS = `uniform sampler2D map; uniform vec3 color; uniform float opacity; uniform float readable; varying vec2 vUv; void main(){ vec4 t = texture2D(map, vUv); if (t.a < .5) discard; gl_FragColor = vec4(mix(color, t.rgb * .8 + color * .22, readable), opacity); }`;

export class SpriteActor {
  /**
   * @param {HTMLImageElement|HTMLCanvasElement} image  스프라이트 시트
   * @param {object} o  { tilt: 기울기(rad), shadow: 실시간 그림자, silhouette: 가림 실루엣 색, blob: 발밑 그림자 반경(m), scale }
   */
  constructor(image, o = {}) {
    this.root = new THREE.Group();
    this.tiltG = new THREE.Group(); this.root.add(this.tiltG);
    this.flipG = new THREE.Group(); this.tiltG.add(this.flipG);
    this.tiltG.rotation.x = o.tilt ?? -0.26;
    this.scale = o.scale || 1;
    this.sdImage = image;
    this.texture = spriteTexture(image);   // 같은 시트는 GPU 업로드를 공유한다 (Source 공유)
    this.iw = image.width; this.ih = image.height;
    this.mat = crispMaterial(new THREE.MeshLambertMaterial({ map: this.texture, alphaTest: .5, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: this.texture, emissiveIntensity: o.emissive ?? .24 }));
    this.ownEmissive = o.emissive;
    this.mesh = new THREE.Mesh(planeGeo, this.mat);
    this.mesh.castShadow = o.shadow !== false;
    this.mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.texture, alphaTest: .5, side: THREE.DoubleSide });
    this.flipG.add(this.mesh);
    if (o.silhouette) {
      this.silMat = new THREE.ShaderMaterial({ uniforms: { map: { value: this.texture }, uFrame: { value: new THREE.Vector4(0, 0, 1, 1) }, color: { value: new THREE.Color(o.silhouette) }, opacity: { value: o.readable ? .88 : .38 }, readable: { value: o.readable ? 1 : 0 } },
        vertexShader: SIL_VS, fragmentShader: SIL_FS, transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -40 });
      this.sil = new THREE.Mesh(planeGeo, this.silMat); this.sil.renderOrder = 20; this.flipG.add(this.sil);
    }
    if (o.blob !== 0) {
      blobMat = blobMat || new THREE.MeshBasicMaterial({ map: radial('rgba(4,2,0,.82)', 'rgba(4,2,0,0)'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      this.blob = new THREE.Mesh(blobGeo, blobMat); this.blob.renderOrder = 1;
      this.setBlob(o.blob || .5); this.blob.position.y = .03; this.root.add(this.blob);
    }
    this.flash = 0; this.alpha = 1;
  }
  setBlob(radius) {
    if (!this.blob || this._blobR === radius) return;
    this._blobR = radius;
    const r = radius * 1.8;
    this.blob.scale.set(r, 1, r * .55);
  }
  /** f: { sx, sy, sw, sh, px, py } (ASSETS.frame 형식) */
  setFrame(f, flip) {
    if (!f) return;
    if (f.img) this.sdImage = f.img;
    // v4.5.2 / v4.6.2: 단일·분할 2× HD 시트가 준비되면 해당 파트로 교체, 프레임 좌표는 2배·월드 크기는 그대로(res)
    let img = this.sdImage;
    const hd = resolveHD(img, f);
    if (hd) { f = hd.frame; img = hd.img; }
    if (img !== this.texture.image) this.swapImage(img);
    const t = this.texture, k = PX * this.scale / (f.res || 1);
    t.repeat.set(f.sw / this.iw, f.sh / this.ih);
    t.offset.set(f.sx / this.iw, 1 - (f.sy + f.sh) / this.ih);
    this.mesh.scale.set(f.sw * k, f.sh * k, 1);
    this.mesh.position.set(-f.px * k, -(f.sh - f.py) * k, 0);
    this.flipG.scale.x = flip ? -1 : 1;
    if (this.sil) { this.sil.scale.copy(this.mesh.scale); this.sil.position.copy(this.mesh.position); this.silMat.uniforms.uFrame.value.set(t.offset.x, t.offset.y, t.repeat.x, t.repeat.y); }
    this.fw = f.sw * k;
  }
  /** 프레임 이미지가 바뀌면(철혈 무기 합성 캔버스 등) 액터별로 캐시한 텍스처로 교체 — 재업로드·해제 반복 방지 */
  swapImage(img) {
    this.texCache = this.texCache || new Map([[this.texture.image, this.texture]]);
    let t = this.texCache.get(img);
    if (!t) { t = spriteTexture(img); this.texCache.set(img, t); }
    this.texture = t; this.mat.map = t; this.mat.emissiveMap = t; this.mesh.customDepthMaterial.map = t;
    if (this.silMat) this.silMat.uniforms.map.value = t;
    this.iw = img.width; this.ih = img.height;
  }
  update(dt) {
    if (this.flash > 0) { this.flash -= dt; this.mat.emissiveIntensity = 2.2; } else this.mat.emissiveIntensity = this.baseEmissive ?? this.ownEmissive ?? spriteLook.emissive;
    if (this.tint) this.mat.color.copy(this.tint); else this.mat.color.setRGB(1, 1, 1);
  }
  setOpacity(a) {
    if (a === this.alpha) return; this.alpha = a;
    const tr = a < .999; this.mat.transparent = tr; this.mat.opacity = a; this.mat.depthWrite = !tr; this.mat.needsUpdate = true;
    if (this.blob) this.blob.visible = a > .2;
  }
  dispose() {
    this.mat.dispose();
    this.mesh.customDepthMaterial.dispose();
    this.silMat?.dispose();
    if (this.texCache) for (const t of this.texCache.values()) t.dispose();
    else this.texture.dispose();
    this.root.removeFromParent();
  }
}
