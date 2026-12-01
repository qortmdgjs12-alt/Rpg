/* =========================================================
   2D 픽셀 스프라이트를 3D 공간에 세우는 액터
   - 발 기준점(pivot)을 지면에 고정, 카메라 쪽으로 약간 기울인 빌보드
   - 실루엣 그림자(알파 컷 깊이 재질) + 발밑 원형 그림자
   - 가려졌을 때 보이는 실루엣 패스 (GreaterDepth)
   ========================================================= */
import * as THREE from 'three';
import { PX } from './maps.js';
import { radial } from './textures.js';

const planeGeo = (() => { const g = new THREE.PlaneGeometry(1, 1); g.translate(.5, .5, 0); return g; })();
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
let blobMat = null;
const baseTex = new Map();
export function baseTexture(img) {
  let t = baseTex.get(img);
  if (!t) { t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; baseTex.set(img, t); }
  return t;
}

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
    this.texture = baseTexture(image).clone();   // 같은 시트는 GPU 업로드를 공유한다 (Source 공유)
    this.iw = image.width; this.ih = image.height;
    this.mat = new THREE.MeshLambertMaterial({ map: this.texture, alphaTest: .5, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: this.texture, emissiveIntensity: o.emissive ?? .24 });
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
      const r = (o.blob || .5) * 1.8; this.blob.scale.set(r, 1, r * .55); this.blob.position.y = .03; this.root.add(this.blob);
    }
    this.flash = 0; this.alpha = 1;
  }
  /** f: { sx, sy, sw, sh, px, py } (ASSETS.frame 형식) */
  setFrame(f, flip) {
    if (!f) return;
    if (f.img && f.img !== this.texture.image) { this.swapImage(f.img); }
    const t = this.texture, k = PX * this.scale;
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
    if (!t) { t = baseTexture(img).clone(); this.texCache.set(img, t); }
    this.texture = t; this.mat.map = t; this.mat.emissiveMap = t; this.mesh.customDepthMaterial.map = t;
    if (this.silMat) this.silMat.uniforms.map.value = t;
    this.iw = img.width; this.ih = img.height;
  }
  update(dt) {
    if (this.flash > 0) { this.flash -= dt; this.mat.emissiveIntensity = 2.2; } else this.mat.emissiveIntensity = this.baseEmissive ?? .24;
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
