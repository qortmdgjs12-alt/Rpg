/* 공용 셰이더 · 재질 */
import * as THREE from 'three';

export const U = { time: { value: 0 } };   // 모든 애니메이션 셰이더가 공유하는 시간

const NOISE = `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.), f.x), f.y); }`;

/** 움직이는 불꽃 (가산 혼합, HDR 값으로 빛 번짐 유도) */
export function flameMaterial(c1 = '#ffd27a', c2 = '#ff4a10', seed = Math.random() * 10, intensity = 2.2) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uC1: { value: new THREE.Color(c1) }, uC2: { value: new THREE.Color(c2) }, uSeed: { value: seed }, uI: { value: intensity } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `${NOISE}
      uniform float uTime, uSeed, uI; uniform vec3 uC1, uC2; varying vec2 vUv;
      void main(){
        vec2 uv = vUv; float t = uTime + uSeed;
        float n = vnoise(vec2(uv.x * 5. + uSeed, uv.y * 4. - t * 3.6)) * .6 + vnoise(vec2(uv.x * 11., uv.y * 9. - t * 6.5)) * .4;
        float x = (uv.x - .5) * 2.; x += (n - .5) * .5 * uv.y;
        float w = mix(.95, .06, pow(uv.y, .8));
        float shape = 1. - smoothstep(w * .55, w, abs(x));
        float body = shape * (1. - smoothstep(.25, 1., uv.y + (n - .5) * .55));
        body *= smoothstep(0., .12, uv.y);
        float core = body * (1. - smoothstep(.0, .55, uv.y + abs(x) * .7));
        vec3 col = mix(uC2, uC1, clamp(core * 1.8, 0., 1.)) * (body * uI + core * 1.5);
        gl_FragColor = vec4(col, 1.);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

/** 인스턴스 식생(꽃·풀) 흔들림 — Lambert 재질에 정점 셰이더 주입 */
export function swayMaterial(map, amp = .07) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: .5, side: THREE.DoubleSide, emissive: 0x222244, emissiveIntensity: .25 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.time;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz;
        float sw = sin(uTime * 1.7 + ip.x * 1.3 + ip.z * .9) + .5 * sin(uTime * 3.1 + ip.z * 2.1);
        transformed.x += sw * ${amp.toFixed(3)} * uv.y; transformed.z += sw * ${(amp * .5).toFixed(3)} * uv.y;
      #endif`);
  };
  return m;
}

/** 물 반사 셰이더 (Reflector 용) — 잔물결 왜곡 + 마스크 + 색조 */
export const WaterReflectorShader = {
  name: 'HD2DWater',
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    uTime: U.time, tMask: { value: null }, uMaskOn: { value: 0 }, uTint: { value: new THREE.Color('#0b1430') }, uMix: { value: .78 },
    uRipple: { value: .015 }, uAlpha: { value: .92 }, uFreq: { value: 3 }, uGlintColor: { value: new THREE.Color('#8ca6ff') },
    uPixelWater: { value: 0 }, uCenter: { value: new THREE.Vector2(0, 1) },
  },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vUvR; varying vec2 vUv0; varying vec3 vW;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main(){ vUvR = textureMatrix * vec4(position, 1.); vUv0 = uv; vW = (modelMatrix * vec4(position, 1.)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: `${NOISE}
    uniform vec3 color; uniform sampler2D tDiffuse, tMask; uniform float uTime, uMaskOn, uMix, uRipple, uAlpha, uFreq, uPixelWater; uniform vec3 uTint, uGlintColor; uniform vec2 uCenter;
    varying vec4 vUvR; varying vec2 vUv0; varying vec3 vW;
    #include <logdepthbuf_pars_fragment>
    void main(){
      #include <logdepthbuf_fragment>
      vec2 pw = uPixelWater > .5 ? floor(vW.xz * 26.0) / 26.0 : vW.xz;
      vec2 d = vec2(sin(pw.x * uFreq + uTime * 1.7) + sin(pw.y * uFreq * 1.37 - uTime * 1.3), cos(pw.y * uFreq * 1.1 + uTime * 1.5) + sin(pw.x * uFreq * .9 + uTime)) * uRipple;
      vec4 r = texture2DProj(tDiffuse, vec4(vUvR.xy + d * vUvR.w, vUvR.zw));
      float m = uMaskOn > .5 ? texture2D(tMask, vUv0).r : 1.;
      vec3 c = mix(uTint, r.rgb * color, uMix);
      if (uPixelWater > .5) {
        // Round 2: 분수 픽셀 수면 파동(동심원 파문 + 중앙 낙수 포말 + 테두리 잔물결)
        float rad = length(pw - uCenter);
        float wave = sin(rad * 16.0 - uTime * 3.2);
        float ring = step(0.68, wave) * smoothstep(2.15, 0.35, rad);
        float rimFoam = smoothstep(1.88, 2.08, rad) * step(0.35, sin(atan(pw.y - uCenter.y, pw.x - uCenter.x) * 14.0 + uTime * 1.4));
        float splashFoam = (1.0 - smoothstep(0.42, 0.88, rad)) * step(0.25, h21(floor(pw * 26.0 + floor(uTime * 6.0))));
        float sparkle = step(0.84, vnoise(pw * 8.5 + vec2(uTime * .6, -uTime * .4))) * .55;
        c += uGlintColor * (ring * 0.24 + rimFoam * 0.28 + splashFoam * 0.58 + sparkle * 0.32);
        gl_FragColor = vec4(c, m * uAlpha);
      } else {
        float g = vnoise(vW.xz * 6. + vec2(uTime * .7, -uTime * .5)) * vnoise(vW.xz * 4.3 - vec2(uTime * .4, uTime * .6));
        float glint = pow(g, 5.2) * 1.25;
        gl_FragColor = vec4(c + glint * uGlintColor, m * uAlpha);
      }
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/** 대기 입자 (꽃잎·반딧불·불티·재) — CPU 비용 없이 셰이더로 이동 */
export function ambientPoints({ count = 300, box = [26, 10, 22], mode = 'petal', size = 1, colors = ['#c9a0ff', '#e8c8ff', '#9a7ad8'], tex, origin }) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), seed = new Float32Array(count * 4), col = new Float32Array(count * 3);
  const C = colors.map(c => new THREE.Color(c));
  for (let i = 0; i < count; i++) {
    seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    const c = C[i % C.length]; col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4)); g.setAttribute('col', new THREE.BufferAttribute(col, 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const MODES = { petal: 0, firefly: 1, ember: 2, ash: 3, mote: 4 };
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uCenter: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...box) }, uSize: { value: size }, uMode: { value: MODES[mode] }, map: { value: tex }, uOrigin: { value: origin || new THREE.Vector3() }, uPR: { value: 1 } },
    vertexShader: `uniform float uTime, uSize, uMode, uPR; uniform vec3 uCenter, uBox, uOrigin; attribute vec4 seed; attribute vec3 col; varying vec3 vCol; varying float vA, vRot;
      void main(){
        vec3 b = uBox; vec3 p; float a = 1.; float sz = uSize;
        if (uMode < .5) {               // 꽃잎: 바람에 실려 떨어짐
          float fall = uTime * (.35 + seed.x * .35);
          p = vec3(seed.x * b.x + uTime * .55 + sin(uTime * .8 + seed.z * 30.) * 1.4, mod(seed.y * b.y - fall, b.y), seed.z * b.z + cos(uTime * .6 + seed.x * 20.) * .9);
          p.x = mod(p.x - uCenter.x + b.x * .5, b.x) + uCenter.x - b.x * .5; p.z = mod(p.z - uCenter.z + b.z * .5, b.z) + uCenter.z - b.z * .5;
          a = smoothstep(0., .6, p.y) * smoothstep(b.y, b.y - 2., p.y); vRot = uTime * (1. + seed.w * 2.) + seed.w * 6.28;
        } else if (uMode < 1.5) {       // 반딧불: 느린 배회 + 깜빡임
          p = vec3(seed.x * b.x, .4 + seed.y * b.y, seed.z * b.z) + vec3(sin(uTime * .3 + seed.w * 40.) * 1.2, sin(uTime * .5 + seed.x * 30.) * .5, cos(uTime * .27 + seed.y * 50.) * 1.2);
          p.x = mod(p.x - uCenter.x + b.x * .5, b.x) + uCenter.x - b.x * .5; p.z = mod(p.z - uCenter.z + b.z * .5, b.z) + uCenter.z - b.z * .5;
          a = pow(.5 + .5 * sin(uTime * (1.5 + seed.w * 2.) + seed.x * 60.), 3.); vRot = 0.;
        } else if (uMode < 2.5) {       // 불티: 원점에서 솟아오름
          float life = fract(uTime * (.35 + seed.x * .4) + seed.y);
          p = uOrigin + vec3((seed.z - .5) * b.x + sin(life * 8. + seed.w * 20.) * .25 * life, life * b.y, (seed.w - .5) * b.z + cos(life * 7. + seed.z * 20.) * .2 * life);
          a = (1. - life) * smoothstep(0., .08, life); sz *= (1. - life * .6); vRot = 0.;
        } else {                         // 재·먼지: 천천히 떠다님
          float fall = uTime * (.12 + seed.x * .15) * (uMode < 3.5 ? 1. : -.25);
          p = vec3(seed.x * b.x + sin(uTime * .4 + seed.z * 30.) * .8, mod(seed.y * b.y - fall, b.y), seed.z * b.z + cos(uTime * .3 + seed.x * 20.) * .8);
          p.x = mod(p.x - uCenter.x + b.x * .5, b.x) + uCenter.x - b.x * .5; p.z = mod(p.z - uCenter.z + b.z * .5, b.z) + uCenter.z - b.z * .5;
          a = smoothstep(0., 1., p.y) * smoothstep(b.y, b.y - 1.5, p.y) * (.4 + .6 * seed.w); vRot = seed.w * 6.28;
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_PointSize = sz * uPR * (.6 + seed.w * .7) * (260. / -mv.z);
        gl_Position = projectionMatrix * mv; vCol = col; vA = a;
      }`,
    fragmentShader: `uniform sampler2D map; uniform float uMode; varying vec3 vCol; varying float vA, vRot;
      void main(){
        vec2 q = gl_PointCoord - .5; float c = cos(vRot), s = sin(vRot); q = mat2(c, -s, s, c) * q;
        vec4 t = texture2D(map, q + .5);
        float a = t.a * vA; if (a < .01) discard;
        vec3 col = vCol * (uMode > .5 && uMode < 2.5 ? 2.6 : 1.);
        gl_FragColor = vec4(col * (uMode > .5 && uMode < 2.5 ? a : 1.), uMode > .5 && uMode < 2.5 ? a : a * .9);
      }`,
    transparent: true, depthWrite: false,
    blending: mode === 'firefly' || mode === 'ember' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5;
  pts.userData.setCount = n => g.setDrawRange(0, Math.min(count, n));
  pts.userData.max = count;
  return pts;
}

/** 지면 경고(텔레그래프) — 테두리 + 진행도 채움 */
export function teleMaterial(col = '#ff3a2a') {
  return new THREE.ShaderMaterial({
    uniforms: { uP: { value: 0 }, uCol: { value: new THREE.Color(col) }, uRect: { value: 0 }, uTime: U.time },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform float uP, uRect, uTime; uniform vec3 uCol; varying vec2 vUv;
      void main(){
        float a = 0.;
        if (uRect > .5) { float edge = min(min(vUv.x, 1. - vUv.x) * 8., min(vUv.y, 1. - vUv.y) * 2.5); float fill = step(vUv.x, uP);
          a = (1. - smoothstep(0., .25, edge)) * .9 + fill * .32 + .1; }
        else { float r = length(vUv - .5) * 2.; if (r > 1.) discard; float ring = smoothstep(.86, .97, r) * (1. - smoothstep(.97, 1., r));
          a = ring * .95 + step(r, uP) * .3 + .08 + .06 * sin(r * 30. - uTime * 8.) * step(r, uP); }
        gl_FragColor = vec4(uCol * 1.6, a);
      }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
  });
}

// The original golden-angle taps are constant. Emit their offsets once, outside the fragment shader.
const dofTaps = Array.from({ length: 12 }, (_, i) => {
  const angle = i * 2.39996, radius = Math.sqrt(i + .5) * 3 / 3.5;
  const x = (Math.cos(angle) * radius).toFixed(8), y = (Math.sin(angle) * radius).toFixed(8);
  return `acc += texture2D(tDiffuse, vUv + vec2(${x}, ${y}) * px).rgb;`;
}).join('\n          ');

/** 마지막 합성 — 틸트 시프트 심도 + 비네트 + 색보정 + 해방 시 검붉은 가장자리 */
const dofRingHigh = [
  [.56, 0], [.17, .53], [-.45, .33], [-.45, -.33], [.17, -.53],
  [1.18, .26], [.64, 1.02], [-.26, 1.18], [-1.02, .64], [-1.18, -.26], [-.64, -1.02], [.64, -1.02],
];
const dofRingMid = [
  [.85, 0], [.42, .74], [-.42, .74], [-.85, 0], [-.42, -.74], [.42, -.74],
];
const dofTapsHigh = dofRingHigh.map(([x, y]) => `sampleDof(vUv + px * vec2(${x}, ${y}), zC, cocC, acc, wSum, fgAcc, fgW);`).join('\n');
const dofTapsMid = dofRingMid.map(([x, y]) => `sampleDof(vUv + px * vec2(${x}, ${y}), zC, cocC, acc, wSum, fgAcc, fgW);`).join('\n');
const dofTapsFallback = dofRingMid.map(([x, y]) => `acc += texture2D(tDiffuse, vUv + px * vec2(${x}, ${y})).rgb;`).join('\n');

export const GradeShader = {
  name: 'HD2DGrade',
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null }, uUseDepth: { value: 0 }, uDofMode: { value: 2 },
    uRes: { value: new THREE.Vector2(390, 844) }, uNear: { value: .2 }, uFar: { value: 140 },
    uFocusDist: { value: 18 }, uNearBand: { value: 2.8 }, uNearRamp: { value: 6.0 }, uFarBand: { value: 6.0 }, uFarRamp: { value: 14.0 },
    uNearBlur: { value: 1.0 }, uFarBlur: { value: .50 }, uProtectCenterFg: { value: 0 }, uTiltShift: { value: 0 },
    uFocus: { value: .55 }, uBand: { value: .26 }, uBlur: { value: .55 }, uDof: { value: 1 },
    uVig: { value: .55 }, uDark: { value: 0 }, uAwake: { value: 0 }, uLift: { value: new THREE.Vector3(.006, .006, .008) }, uSat: { value: 1.04 }, uVibrance: { value: 0 },
    uShadowTint: { value: new THREE.Vector3(.97, .99, 1.03) }, uHighlightTint: { value: new THREE.Vector3(1.04, 1.0, .94) },
    uFlash: { value: 0 }, uFade: { value: 0 }, uAwakeCol: { value: new THREE.Vector3(.45, .03, .02) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  // v4.5.2 OutputPass 통합 + v4.7.1 실제 깊이 버퍼(tDepth) 기반 전경/중경/후경 피사계 심도(DoF) + v2 틸트시프트 안 A
  fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform float uUseDepth, uDofMode, uNear, uFar, uFocusDist, uNearBand, uNearRamp, uFarBand, uFarRamp, uNearBlur, uFarBlur, uProtectCenterFg, uTiltShift;
    uniform vec2 uRes; uniform float uFocus, uBand, uBlur, uDof, uVig, uDark, uAwake, uSat, uVibrance, uFlash, uFade; uniform vec3 uLift, uShadowTint, uHighlightTint, uAwakeCol; varying vec2 vUv;
    float linearDepth(vec2 uv) {
      float d = texture2D(tDepth, clamp(uv, vec2(0.001), vec2(0.999))).r;
      return (uNear * uFar) / max(1e-4, uFar - d * (uFar - uNear));
    }
    // 음수 = 전경(카메라에 가까움), 0 = 선명한 중경(캐릭터), 양수 = 원경(후경)
    float signedCoc(float z) {
      if (z < uFocusDist - uNearBand) {
        return -smoothstep(0.0, uNearRamp, (uFocusDist - uNearBand) - z) * uNearBlur;
      }
      if (z > uFocusDist + uFarBand) {
        return smoothstep(0.0, uFarRamp, z - (uFocusDist + uFarBand)) * uFarBlur;
      }
      return 0.0;
    }
    void sampleDof(vec2 uv, float zC, float cocC, inout vec3 acc, inout float wSum, inout vec3 fgAcc, inout float fgW) {
      vec2 suv = clamp(uv, vec2(0.001), vec2(0.999));
      float zS = linearDepth(suv);
      float cocS = signedCoc(zS);
      vec3 sCol = texture2D(tDiffuse, suv).rgb;
      // 전경 오브젝트의 광학 보케가 인접 중경 가장자리로 자연스럽게 번지도록 분리 누적
      if (cocS < -0.10 && zS < zC - 0.7) {
        float fw = clamp(-cocS, 0.0, 1.0);
        fgAcc += sCol * fw;
        fgW += fw;
      }
      float w = 0.0;
      if (cocC < -0.03) {
        // 전경 픽셀: 전경끼리 매끄럽게 보케 혼합, 뒤쪽 중경 기여는 낮춰 윤곽 번짐 유지
        w = (zS < uFocusDist - uNearBand * 0.45) ? 1.0 : 0.35;
      } else if (cocC > 0.03) {
        // 후경 픽셀: 중경(선명한 캐릭터)이 후경으로 번지지 않도록 깊이 가중치 제한
        w = (zS > uFocusDist + uFarBand * 0.35) ? 1.0 : 0.06;
      }
      if (w > 0.001) {
        acc += sCol * w;
        wSum += w;
      }
    }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      if (uDof > .5 && uDofMode > .5 && uBlur > .01) {
        if (uUseDepth > .5) {
          float zC = linearDepth(vUv);
          float cocC = signedCoc(zC);
          // 마을 하단 중앙 60% 시야 보호(ART_DIRECTION §4: 하단 중앙 아치 전경 블러 번짐 교정)
          float fgMask = 1.0;
          if (uProtectCenterFg > 0.5) {
            float centerX = 1.0 - smoothstep(0.24, 0.38, abs(vUv.x - 0.5));
            float lowY = 1.0 - smoothstep(0.18, 0.44, vUv.y);
            fgMask = 1.0 - centerX * lowY * 0.88;
            if (cocC < 0.0) cocC *= fgMask;
          }
          float pxRad = 0.0;
          float absC = 0.0;
          if (uTiltShift > 0.5) {
            // Round 2 틸트시프트: 최상단(vUv.y>0.84)·최하단(vUv.y<0.11)만 은은하게 흐림, 중앙 광장·주인공(11~84%) 100% 선명 유지
            float topEnv = smoothstep(0.84, 0.99, vUv.y);
            float botEnv = 1.0 - smoothstep(0.01, 0.11, vUv.y);
            float farDepth = max(max(cocC, 0.0), smoothstep(uFocusDist + 3.0, uFocusDist + uFarBand + 9.0, zC) * max(uFarBlur, 0.52));
            float nearDepth = max(max(-cocC, 0.0), smoothstep(uFocusDist - 1.5, max(1.0, uFocusDist - uNearBand - 4.0), zC) * max(uNearBlur, 0.52));
            cocC = topEnv * farDepth - botEnv * nearDepth * fgMask;
            absC = abs(cocC);
            float scaleFhd = uRes.y / 1080.0;
            float fgMax = (uDofMode > 1.5 ? 3.4 : 2.6) * scaleFhd * fgMask;
            float bgMax = (uDofMode > 1.5 ? 3.2 : 2.4) * scaleFhd;
            pxRad = cocC < -0.01 ? (absC * fgMax) : (cocC > 0.01 ? (absC * bgMax) : 0.0);
          } else {
            absC = abs(cocC);
            float scaleY = uRes.y / 768.0;
            float blurK = clamp(uBlur / 0.34, 0.4, 1.5);
            // 전경은 풍부한 옥토패스 스타일 광학 보케(최대 10.5px), 후경은 완만한 공간감(최대 5.5px)
            float fgMax = (uDofMode > 1.5 ? 10.5 : 6.4) * scaleY * blurK * fgMask;
            float bgMax = (uDofMode > 1.5 ? 5.6 : 3.6) * scaleY * blurK;
            pxRad = cocC < -0.02 ? (absC * fgMax) : (cocC > 0.02 ? (absC * bgMax) : (zC < uFocusDist + 3.5 ? fgMax * 0.42 : 0.0));
          }
          if (pxRad > 0.35) {
            vec2 px = vec2(pxRad) / uRes;
            float centerW = max(0.20, 1.0 - absC * 0.80);
            vec3 acc = c.rgb * centerW;
            float wSum = centerW;
            vec3 fgAcc = vec3(0.0);
            float fgW = 0.0;
            if (uDofMode > 1.5) {
              ${dofTapsHigh}
            } else {
              ${dofTapsMid}
            }
            vec3 col = c.rgb;
            if (absC > 0.02 && wSum > centerW + 0.01) {
              col = mix(col, acc / wSum, clamp(absC * 1.35, 0.0, 1.0));
            }
            // 전경 보케 가장자리 광학 번짐 (틸트시프트 모드에서는 최하단 11% 외곽만 허용)
            if (fgW > 0.05 && cocC >= -0.25 && fgMask > 0.25 && (uTiltShift <= 0.5 || vUv.y < 0.11)) {
              float tapCount = uDofMode > 1.5 ? 12.0 : 6.0;
              float leak = clamp((fgW / tapCount) * 1.10 * fgMask, 0.0, 0.65);
              col = mix(col, fgAcc / fgW, leak);
            }
            c.rgb = col;
          }
        } else {
          // 비깊이 경량 폴백 (WebGL1 등)
          float k = uTiltShift > .5
            ? max(smoothstep(.84, .99, vUv.y), 1.0 - smoothstep(.01, .11, vUv.y)) * uBlur * .78
            : smoothstep(uBand, uBand + .28, abs(vUv.y - uFocus)) * uBlur;
          if (k > .02) {
            vec2 px = k * 2.4 / uRes; vec3 acc = c.rgb;
            ${dofTapsFallback}
            c.rgb = mix(c.rgb, acc / 7., clamp(k * 1.35, 0., 1.));
          }
        }
      }
      float l = dot(c.rgb, vec3(.299, .587, .114));
      float mxC = max(c.r, max(c.g, c.b));
      float mnC = min(c.r, min(c.g, c.b));
      float curS = mxC > 1e-4 ? (mxC - mnC) / mxC : 0.0;
      float effSat = uSat * (1.0 + uVibrance * (1.0 - curS));
      c.rgb = mix(vec3(l), c.rgb, effSat) + uLift;
      float hl = smoothstep(.18, .85, l);   // 스플릿 톤: 밝은 곳은 따뜻하게, 어두운 곳은 차갑게
      c.rgb *= mix(uShadowTint, uHighlightTint, hl);
      vec2 q = vUv - .5; q.x *= uRes.x / uRes.y * 1.6; float v = smoothstep(.35, .95, length(q));
      c.rgb *= 1. - v * .55 * uVig;
      c.rgb = mix(c.rgb, c.rgb * vec3(.6, .35, .32), uDark * .35);
      c.rgb += uAwakeCol * v * v * (uAwake * .14 + uDark * .25);   // 가장자리에만 은은하게 (v4.6.2: 해방 화면 붉은 오버레이 60% 완화)
      c.rgb += vec3(1., .85, .7) * uFlash;
      c.rgb *= 1. - uFade;
      gl_FragColor = c;
      #ifdef GRADE_OUTPUT
      #ifdef ACES_FILMIC_TONE_MAPPING
      gl_FragColor.rgb = ACESFilmicToneMapping( gl_FragColor.rgb );
      #endif
      #ifdef SRGB_TRANSFER
      gl_FragColor = sRGBTransferOETF( gl_FragColor );
      #endif
      #endif
    }`,
};
