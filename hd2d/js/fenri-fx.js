import * as THREE from 'three';
import { PX, ZK } from './maps.js';

const WARM = '#ff865b', ICE = '#73d7ff', PALE = '#bceaff';
const ICE_SPARKS = ['#f1fdff', PALE, '#5485b6'];
const DUST = ['#f8d6a5', '#c18655', '#7e5150'];
const icy = area => area.kind === 'frost' || area.kind === 'spikes' || area.kind === 'leap' || area.phaseLock;

function surface(fx, area) {
  const rect = area.shape === 'rect';
  const cols = area.edge.length - 1;
  const rows = 7;
  const count = (cols + 1) * (rows + 1);
  const positions = new Float32Array(count * 3), uvs = new Float32Array(count * 2);
  const perimeter = new Float32Array(count), indices = new Uint16Array(cols * rows * 6);
  const { map } = fx.W;
  const ux = Math.cos(area.ang), uy = Math.sin(area.ang);
  let face = 0;
  for (let i = 0; i <= rows; i++) {
    const v = i / rows;
    for (let j = 0; j <= cols; j++) {
      const dx = (area.edge[j].x - area.x) * v, dy = (area.edge[j].y - area.y) * v;
      const X = (area.x + dx) * PX, Z = (area.y + dy) * PX * ZK;
      const k = i * (cols + 1) + j;
      positions[k * 3] = X;
      positions[k * 3 + 1] = map.heightAt(X, Z) + .044;
      positions[k * 3 + 2] = Z;
      perimeter[k] = v;
      uvs[k * 2] = rect ? (dx * ux + dy * uy) / area.len : v;
      uvs[k * 2 + 1] = rect ? .5 + (dy * ux - dx * uy) / area.w : j / cols;
      if (!i || !j) continue;
      indices[face++] = k;
      indices[face++] = k - 1;
      indices[face++] = k - cols - 2;
      indices[face++] = k;
      indices[face++] = k - cols - 2;
      indices[face++] = k - cols - 1;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('perimeter', new THREE.BufferAttribute(perimeter, 1));
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  return g;
}

function groundMaterial(area) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tint: { value: new THREE.Color(icy(area) ? ICE : WARM) },
      progress: { value: 0 },
      trail: { value: 0 },
      display: { value: 0 },
      opacity: { value: 1 },
      hasSides: { value: Number(area.shape !== 'circle') },
      strip: { value: Number(area.shape === 'rect') },
    },
    side: THREE.DoubleSide,
    forceSinglePass: true,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float perimeter;
      varying vec2 local;
      varying float boundary;
      void main() {
        local = uv;
        boundary = perimeter;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 local;
      varying float boundary;
      uniform vec3 tint;
      uniform float progress, trail, display, opacity, hasSides, strip;
      void main() {
        float u = local.x;
        float row = min(local.y, 1. - local.y);
        float edge = max(smoothstep(.967, .995, boundary), hasSides * (1. - smoothstep(.008, .029, row)));
        edge = max(edge, strip * (1. - smoothstep(.008, .018, u)));
        float wave = 1. - smoothstep(.016, .055, abs(u - progress));
        float fill = 1. - smoothstep(progress - .025, progress + .025, u);
        float hatch = smoothstep(.67, .83, fract(u * 13. - local.y * 9.));
        float arrow = strip * smoothstep(.01, .035, row) * (1. - smoothstep(.18, .27, row));
        float chevrons = 1. - smoothstep(.055, .15, abs(fract(u * 6. + row * 1.45 - progress) - .5));
        float alpha = .105 + edge * .67 + .035 * hatch + fill * .19 + wave * .16 + arrow * chevrons * .13;
        if (display > .5) alpha = .035 + edge * .31 + wave * .5;
        if (display > 1.5) alpha = .18 + edge * .32 + wave * .47;
        vec3 color = mix(tint, vec3(1., .95, .88), edge * .23 + wave * .24);
        gl_FragColor = vec4(color, min(alpha * opacity, .96));
        #include <colorspace_fragment>
      }`,
  });
}

function iceShards() {
  const positions = [], colors = [];
  for (const [x, z, width, height, bend] of [[0, 0, .19, 1.23, .11], [.36, -.08, .12, .8, .23], [-.3, .15, .15, .91, -.2]]) {
    const tip = [x + bend, height, z - .15];
    const vertex = i => [x + Math.cos(i * Math.PI / 2) * width, 0, z + Math.sin(i * Math.PI / 2) * width];
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Color(['#c8f6ff', '#64b9e4', '#34638d', '#8dd7f2'][i]);
      positions.push(...vertex(i + 1), ...vertex(i), ...tip);
      for (let j = 0; j < 3; j++) colors.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return g;
}

export class FenriFX {
  constructor(fx) {
    this.fx = fx;
    this.warnings = new Map();
  }

  ground(area) {
    const mesh = new THREE.Mesh(surface(this.fx, area), groundMaterial(area));
    mesh.renderOrder = 4;
    this.fx.root.add(mesh);
    return mesh;
  }

  clear() {
    for (const mesh of this.warnings.values()) this.fx.release(mesh);
    this.warnings.clear();
  }

  update(S, view) {
    const boss = S.boss;
    const actor = boss && view.actors.get(boss.id);
    if (actor) actor.tiltG.position.y = boss.leapHeight * PX;
    if (!boss && !this.warnings.size) return;
    for (const area of S.teles) {
      if (!area.fenri) continue;
      let mesh = this.warnings.get(area);
      if (!mesh) this.warnings.set(area, mesh = this.ground(area));
      const u = mesh.material.uniforms;
      u.display.value = Number(!!area.travel);
      u.progress.value = area.progress ?? Math.min(1, area.t / area.dur);
      u.trail.value = area.trail ?? 0;
      u.display.value = area.travel && area.shape === 'rect' ? 2 : 0;
      u.opacity.value = area.travel && area.kind === 'leap' ? .77 : 1;
    }
    for (const [area, mesh] of this.warnings) {
      if (S.teles.includes(area)) continue;
      this.fx.release(mesh);
      this.warnings.delete(area);
    }
  }

  event(e) {
    const fx = this.fx;
    switch (e.type) {
      case 'bossSpawn': {
        const p = fx.wpos(e.x, e.y);
        fx.ring(p, .28, 1.7, ['#f5b483', '#8a5a58'], .52, { hdr: .9 });
        fx.dust(p, 11, { col: '#79636e', big: 1.25 });
        return true;
      }
      case 'bossPhase':
      case 'fenriBreak': {
        const p = fx.wpos(e.x, e.y);
        fx.ring(p, .42, e.type === 'bossPhase' ? 2.15 : 1.65, ICE_SPARKS, .49, { hdr: .9 });
        fx.sparks(p, 0, 1, 8, ICE_SPARKS, 2.5);
        return true;
      }
      case 'fenriLaunch':
      case 'fenriChargeEnd':
        fx.dust(fx.wpos(e.x, e.y), e.type === 'fenriLaunch' ? 5 : 9, { col: '#9b8276' });
        return true;
      case 'fenriImpact':
        this.impact(e.area);
        return true;
      default:
        return false;
    }
  }

  impact(area) {
    const fx = this.fx, { x, y, kind } = area;
    const mesh = this.warnings.get(area) ?? this.ground(area);
    this.warnings.delete(area);
    const u = mesh.material.uniforms;
    u.display.value = 2;
    u.progress.value = 0;
    u.tint.value.set(icy(area) ? PALE : '#ffca91');
    const stopped = fx.reduced ? .68 : 1;
    fx.item(mesh, kind === 'frost' ? .40 : .31, k => {
      u.progress.value = k;
      u.opacity.value = stopped * (1 - k);
    });

    const p = fx.wpos(x, y);
    if (kind === 'bite') {
      fx.sprite(fx.wpos(x, y, 21), fx.fangTex, 1.3, '#ffe2ba', .16, { grow: .22, hdr: 1.25 });
    } else if (kind === 'spikes') {
      if (!this.ice) {
        this.ice = iceShards();
        fx.sharedGeometry.add(this.ice);
      }
      const ice = new THREE.Mesh(this.ice, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, forceSinglePass: true }));
      ice.position.copy(p);
      ice.rotation.y = x * .37 + y * .27;
      fx.item(ice, .49, k => {
        ice.scale.set(1, Math.max(.001, Math.min(1, k * 11) * (1 - Math.max(0, k - .67) * 2)), 1);
        ice.material.opacity = 1 - Math.max(0, k - .56) / .44;
      });
      fx.sparks(p, .2, 1, 7, ICE_SPARKS, 2.7);
    } else if (kind === 'frost') {
      const edge = area.edge[Math.floor(area.edge.length / 2)];
      const core = fx.wpos((x + edge.x) / 2, (y + edge.y) / 2, 3);
      fx.sparks(core, Math.cos(area.ang), Math.sin(area.ang) * ZK, 10, ICE_SPARKS, 3.8);
      fx.dust(core, 6, { col: '#a3d4e8', big: 1.03 });
    } else {
      const cold = kind === 'leap' || area.phaseLock;
      fx.dust(p, kind === 'leap' ? 11 : 6, { col: cold ? '#a4b6c8' : '#9b8276', big: 1.3 });
      fx.sparks(p, 0, 1, 7, cold ? ICE_SPARKS : DUST, 2.5);
    }
  }
}
