import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blobTexture, glowTexture, stoneTexture, woodTexture } from './textures.js';

const glow = glowTexture();
const blob = blobTexture();

export function standard(color: number, opts: { emissive?: number; emissiveIntensity?: number; roughness?: number; metalness?: number } = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.92,
    metalness: opts.metalness ?? 0.04,
    flatShading: true,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
  });
}

/** 平滑着色材质：用于人物、布料等需要圆润过渡的模型。 */
export function smooth(color: number, opts: { emissive?: number; emissiveIntensity?: number; roughness?: number; metalness?: number } = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.78,
    metalness: opts.metalness ?? 0.06,
    flatShading: false,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
  });
}

export function box(w: number, h: number, d: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export function shadowBlob(radius: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.85 }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.02;
  mesh.renderOrder = 1;
  return mesh;
}

export function flameSprite(scale: number, tint = 0xffb055): THREE.Sprite {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: tint, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sprite.scale.setScalar(scale);
  return sprite;
}

function sphere(radius: number, material: THREE.Material, widthSeg = 18, heightSeg = 14): THREE.Mesh {
  return new THREE.Mesh(new THREE.SphereGeometry(radius, widthSeg, heightSeg), material);
}

function capsule(radius: number, length: number, material: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 8, 14), material);
}

function tube(radiusTop: number, radiusBottom: number, height: number, material: THREE.Material, segments = 14): THREE.Mesh {
  return new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material);
}

function cone(radius: number, height: number, material: THREE.Material, segments = 12): THREE.Mesh {
  return new THREE.Mesh(new THREE.ConeGeometry(radius, height, segments), material);
}

function collectMaterials(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const list: THREE.MeshStandardMaterial[] = [];
  root.traverse(child => {
    if (child instanceof THREE.Mesh) {
      const material = child.material;
      // 只收集本身不发光的材质，避免受击闪光把眼睛/宝石的自发光覆盖掉
      if (material instanceof THREE.MeshStandardMaterial && material.emissive.getHex() === 0) list.push(material);
    }
  });
  return list;
}

/* ------------------------------------------------------------------ 场景道具 */

/** 把多个几何体按变换合并成一个，降低 draw call（栅栏/枯树这种成片静态物件）。 */
function mergeParts(parts: Array<{ geometry: THREE.BufferGeometry; position: THREE.Vector3; rotation?: THREE.Euler; scale?: THREE.Vector3 }>, material: THREE.Material): THREE.Mesh {
  const merged: THREE.BufferGeometry[] = [];
  for (const part of parts) {
    const matrix = new THREE.Matrix4().compose(
      part.position,
      new THREE.Quaternion().setFromEuler(part.rotation ?? new THREE.Euler()),
      part.scale ?? new THREE.Vector3(1, 1, 1),
    );
    merged.push(part.geometry.applyMatrix4(matrix));
  }
  const geometry = mergeGeometries(merged, false) ?? new THREE.BufferGeometry();
  merged.forEach(item => item.dispose());
  return new THREE.Mesh(geometry, material);
}

/** 木栅栏：一段墙板（尖顶原木 + 横向加固木），几何体已合并为单次绘制。 */
export function palisade(length: number, height = 2.9): THREE.Mesh {
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTexture(1), color: 0x8f7050, roughness: 0.94 });
  const parts: Array<{ geometry: THREE.BufferGeometry; position: THREE.Vector3; rotation?: THREE.Euler }> = [];
  const count = Math.max(2, Math.round(length / 0.44));
  for (let i = 0; i < count; i += 1) {
    const h = height * (0.9 + Math.random() * 0.16);
    const x = -length / 2 + (i + 0.5) * (length / count);
    const z = (Math.random() - 0.5) * 0.06;
    const tilt = (Math.random() - 0.5) * 0.05;
    parts.push({ geometry: new THREE.CylinderGeometry(0.16, 0.18, h, 7), position: new THREE.Vector3(x, h / 2, z), rotation: new THREE.Euler(0, 0, tilt) });
    parts.push({ geometry: new THREE.ConeGeometry(0.16, 0.22, 7), position: new THREE.Vector3(x, h + 0.06, z), rotation: new THREE.Euler(0, 0, tilt) });
  }
  for (const y of [height * 0.32, height * 0.72]) {
    parts.push({ geometry: new THREE.BoxGeometry(length, 0.14, 0.12), position: new THREE.Vector3(0, y, 0.16) });
  }
  return mergeParts(parts, woodMat);
}

export function tent(): THREE.Group {
  const group = new THREE.Group();
  const fabric = smooth(0x4a3a2c, { roughness: 0.95 });
  const fabricDark = smooth(0x33261d, { roughness: 0.96 });
  const wood = standard(0x2e2118);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.45, 1.6, 10, 1, true), fabric);
  body.position.y = 0.8;
  body.material.side = THREE.DoubleSide;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.75, 2.2, 10), fabricDark);
  roof.position.y = 2.5;
  const trim = new THREE.Mesh(new THREE.TorusGeometry(2.07, 0.06, 6, 12), fabricDark);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 1.58;
  const pole = tube(0.05, 0.06, 3.8, wood, 8);
  pole.position.y = 2.1;
  const door = box(1.05, 1.5, 0.08, fabricDark);
  door.position.set(0, 0.76, 2.18);
  door.rotation.x = -0.08;
  const flap = box(0.55, 1.35, 0.06, fabric);
  flap.position.set(0.55, 0.72, 2.3);
  flap.rotation.set(-0.12, 0.5, 0);
  group.add(body, roof, trim, pole, door, flap, shadowBlob(2.6));
  return group;
}

export function campfire(): { group: THREE.Group; light: THREE.PointLight; flames: THREE.Sprite[] } {
  const group = new THREE.Group();
  const stone = standard(0x413d38);
  for (let i = 0; i < 11; i += 1) {
    const angle = (i / 11) * Math.PI * 2;
    const r = 0.92 + Math.random() * 0.12;
    const rockMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2 + Math.random() * 0.1, 0), stone);
    rockMesh.position.set(Math.cos(angle) * r, 0.13, Math.sin(angle) * r);
    rockMesh.rotation.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
    rockMesh.scale.set(1, 0.75, 1);
    group.add(rockMesh);
  }
  const logMat = standard(0x2a1c12);
  for (let i = 0; i < 6; i += 1) {
    const log = tube(0.075, 0.095, 1.25, logMat, 8);
    log.rotation.z = Math.PI / 2;
    log.rotation.y = (i / 6) * Math.PI;
    log.position.y = 0.12 + (i % 2) * 0.09;
    group.add(log);
  }
  const ember = sphere(0.33, standard(0xff6420, { emissive: 0xff4a10, emissiveIntensity: 2.6 }), 12, 9);
  ember.position.y = 0.26;
  ember.scale.y = 0.55;
  group.add(ember);

  const flames: THREE.Sprite[] = [];
  for (let i = 0; i < 4; i += 1) {
    const flame = flameSprite(1.4 + i * 0.42, i === 0 ? 0xffd28a : 0xff7326);
    flame.position.set((Math.random() - 0.5) * 0.3, 0.66 + i * 0.22, (Math.random() - 0.5) * 0.3);
    group.add(flame);
    flames.push(flame);
  }
  const light = new THREE.PointLight(0xff9a45, 14, 26, 2);
  light.position.set(0, 1.5, 0);
  group.add(light);
  return { group, light, flames };
}

export function torch(): { group: THREE.Group; light: THREE.PointLight; flame: THREE.Sprite } {
  const group = new THREE.Group();
  const pole = tube(0.06, 0.08, 2.4, standard(0x2c2016), 8);
  pole.position.y = 1.2;
  const wrap = tube(0.11, 0.13, 0.5, standard(0x241a12), 10);
  wrap.position.y = 2.4;
  const basket = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 12), standard(0x3a2a1c, { metalness: 0.3 }));
  basket.rotation.x = Math.PI / 2;
  basket.position.y = 2.62;
  const coal = sphere(0.15, standard(0xff6a20, { emissive: 0xff4a10, emissiveIntensity: 2.2 }), 10, 8);
  coal.position.y = 2.66;
  const flame = flameSprite(1.4, 0xffb858);
  flame.position.y = 2.95;
  const light = new THREE.PointLight(0xff9440, 8, 17, 2);
  light.position.y = 2.75;
  group.add(pole, wrap, basket, coal, flame, light);
  return { group, light, flame };
}

export function deadTree(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const bark = standard(0x2a211b);
  const parts: Array<{ geometry: THREE.BufferGeometry; position: THREE.Vector3; rotation?: THREE.Euler }> = [];
  parts.push({
    geometry: new THREE.CylinderGeometry(0.14 * scale, 0.42 * scale, 4.8 * scale, 9, 3),
    position: new THREE.Vector3(0, 2.4 * scale, 0),
    rotation: new THREE.Euler(0, 0, (Math.random() - 0.5) * 0.14),
  });
  const roots = 3 + Math.floor(Math.random() * 2);
  for (let i = 0; i < roots; i += 1) {
    const angle = (i / roots) * Math.PI * 2 + Math.random();
    parts.push({
      geometry: new THREE.CylinderGeometry(0.05, 0.16, 0.9 * scale, 6),
      position: new THREE.Vector3(Math.cos(angle) * 0.34 * scale, 0.28 * scale, Math.sin(angle) * 0.34 * scale),
      rotation: new THREE.Euler(Math.cos(angle) * 0.7, 0, Math.sin(angle) * 0.7),
    });
  }
  const branches = 5 + Math.floor(Math.random() * 3);
  for (let i = 0; i < branches; i += 1) {
    const len = (1.3 + Math.random() * 1.8) * scale;
    const tilt = (i % 2 === 0 ? 1 : -1) * (0.55 + Math.random() * 0.75);
    const spin = Math.random() * Math.PI * 2;
    const base = new THREE.Vector3(0, (2.1 + Math.random() * 2.4) * scale, 0);
    const dir = new THREE.Vector3(0, len / 2, 0).applyEuler(new THREE.Euler(0, spin, tilt));
    parts.push({
      geometry: new THREE.CylinderGeometry(0.045, 0.1, len, 6),
      position: base.clone().add(dir),
      rotation: new THREE.Euler(0, spin, tilt),
    });
    const twigTilt = tilt + (Math.random() - 0.5) * 0.9;
    const twigDir = new THREE.Vector3(0, len * 0.26, 0).applyEuler(new THREE.Euler(0, spin, twigTilt));
    parts.push({
      geometry: new THREE.CylinderGeometry(0.02, 0.05, len * 0.55, 5),
      position: base.clone().add(dir.clone().multiplyScalar(1.4)).add(twigDir),
      rotation: new THREE.Euler(0, spin, twigTilt),
    });
  }
  group.add(mergeParts(parts, bark));
  group.add(shadowBlob(0.95 * scale));
  return group;
}

export function rock(scale = 1): THREE.Mesh {
  const geometry = new THREE.IcosahedronGeometry(0.82 * scale, 1);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i += 1) {
    const factor = 0.82 + Math.random() * 0.34;
    position.setXYZ(i, position.getX(i) * factor, position.getY(i) * factor, position.getZ(i) * factor);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, standard(0x46413b));
  mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
  mesh.scale.set(1, 0.72 + Math.random() * 0.4, 0.92);
  mesh.position.y = 0.3 * scale;
  return mesh;
}

export function graveStone(): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ map: stoneTexture(1), color: 0x8f8b82, roughness: 0.96 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.15, 0.2, 1, 1, 1), material);
  slab.position.y = 0.58;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.2, 12, 1, false, 0, Math.PI), material);
  top.rotation.x = Math.PI / 2;
  top.rotation.z = Math.PI;
  top.position.set(0, 1.15, 0);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.18, 0.34), material);
  base.position.y = 0.09;
  group.add(slab, top, base);
  if (Math.random() > 0.55) {
    const bar = box(0.66, 0.13, 0.12, material);
    bar.position.set(0, 0.92, 0.02);
    group.add(bar);
  }
  if (Math.random() > 0.7) {
    const skull = sphere(0.12, standard(0xcfc6ac), 10, 8);
    skull.position.set(0.5 + Math.random() * 0.2, 0.12, 0.2);
    group.add(skull);
  }
  slab.rotation.z = (Math.random() - 0.5) * 0.22;
  group.add(shadowBlob(0.75));
  return group;
}

export function stoneWall(width: number, height = 3.4, depth = 0.7): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({ map: stoneTexture(1), color: 0x8b877f, roughness: 0.97 });
  const geometry = new THREE.BoxGeometry(width, height, depth, Math.max(2, Math.round(width / 2)), 3, 1);
  const mesh = new THREE.Mesh(geometry, material);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    position.setX(i, x + (Math.random() - 0.5) * 0.12);
    position.setY(i, y + (Math.random() - 0.5) * 0.1);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return mesh;
}

export function crate(size = 0.9): THREE.Group {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: woodTexture(1), color: 0x7d5f40, roughness: 0.94 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), wood);
  body.position.y = size / 2;
  group.add(body);
  const frameMat = standard(0x4a3623);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const post = box(0.08, size * 1.02, 0.08, frameMat);
    post.position.set((x * size) / 2, size / 2, (z * size) / 2);
    group.add(post);
  }
  for (const y of [size * 0.2, size * 0.8]) {
    const rail = box(size * 1.02, 0.07, 0.07, frameMat);
    rail.position.set(0, y, size / 2);
    group.add(rail);
    const rail2 = rail.clone();
    rail2.position.z = -size / 2;
    group.add(rail2);
  }
  group.rotation.y = Math.random();
  group.add(shadowBlob(size * 0.7));
  return group;
}

export function barrel(): THREE.Group {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: woodTexture(1), color: 0x6d5238, roughness: 0.93 });
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i += 1) {
    const t = i / 10;
    const radius = 0.3 + Math.sin(t * Math.PI) * 0.09;
    profile.push(new THREE.Vector2(radius, t * 1.05));
  }
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 16), wood);
  const hoop = standard(0x3a3630, { metalness: 0.55, roughness: 0.5 });
  group.add(body);
  for (const y of [0.16, 0.52, 0.88]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 6, 18), hoop);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    group.add(ring);
  }
  group.add(shadowBlob(0.42));
  return group;
}

export function marketStall(): THREE.Group {
  const group = new THREE.Group();
  const postMat = standard(0x33241a);
  for (const [x, z] of [[-1.6, -1.1], [1.6, -1.1], [-1.6, 1.1], [1.6, 1.1]]) {
    const post = tube(0.075, 0.09, 2.6, postMat, 8);
    post.position.set(x, 1.3, z);
    group.add(post);
  }
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(2.85, 1.0, 4, 1, true), smooth(0x5c1b1f, { roughness: 0.92 }));
  canopy.material.side = THREE.DoubleSide;
  canopy.position.y = 3.05;
  canopy.rotation.y = Math.PI / 4;
  group.add(canopy);
  const trim = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.05, 5, 4), standard(0x8a6a30, { metalness: 0.3, roughness: 0.6 }));
  trim.rotation.x = Math.PI / 2;
  trim.rotation.z = Math.PI / 4;
  trim.position.y = 2.56;
  group.add(trim);
  const table = box(2.5, 0.1, 1.05, standard(0x2e2016));
  table.position.y = 0.96;
  group.add(table);
  for (const x of [-1.05, 1.05]) {
    const leg = box(0.1, 0.96, 0.1, postMat);
    leg.position.set(x, 0.48, 0);
    group.add(leg);
  }
  const cloth = box(2.6, 0.55, 1.1, smooth(0x4a1620, { roughness: 0.95 }));
  cloth.position.y = 0.7;
  group.add(cloth);
  for (let i = 0; i < 4; i += 1) {
    const goods = sphere(0.11 + Math.random() * 0.06, standard(0x8a6a2a, { metalness: 0.4, roughness: 0.5 }), 10, 8);
    goods.position.set(-0.9 + i * 0.55, 1.08, 0.1);
    group.add(goods);
  }
  group.add(crate(0.55));
  return group;
}

/* ------------------------------------------------------------------ 角色模型 */

export interface CharacterModel {
  group: THREE.Group;
  body: THREE.Object3D;
  head: THREE.Object3D;
  materials: THREE.MeshStandardMaterial[];
  limbs: THREE.Object3D[];
  /** 骨骼动画（外部 GLB 资源才有），程序化模型为 undefined。 */
  mixer?: THREE.AnimationMixer;
  play?: (name: string, options?: { once?: boolean; fade?: number }) => void;
  /** 动作名映射：不同资源包的 clip 命名差异在这里统一。 */
  clipMap?: { idle: string; move: string; attack?: string; death?: string };
}

/** 堕落者：佝偻的暗红小鬼，带角、獠牙与背部骨刺。 */
export function fallenModel(): CharacterModel {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const skin = smooth(0x7d3128, { roughness: 0.86 });
  const skinDark = smooth(0x5a2018, { roughness: 0.88 });
  const cloth = smooth(0x241715, { roughness: 0.95 });
  const clawMat = smooth(0xd8cbb0, { roughness: 0.55 });
  const eyeMat = smooth(0xff3a1e, { emissive: 0xff2a10, emissiveIntensity: 3 });

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.86;
  root.add(pelvis);

  const hips = sphere(0.21, skin, 14, 10);
  hips.scale.set(1.15, 0.8, 0.9);
  pelvis.add(hips);

  const torso = new THREE.Group();
  torso.position.y = 0.12;
  torso.rotation.x = 0.16;
  pelvis.add(torso);

  const chest = capsule(0.23, 0.3, skin);
  chest.position.y = 0.26;
  chest.scale.set(1.12, 1, 0.82);
  torso.add(chest);

  const belly = sphere(0.19, skinDark, 14, 10);
  belly.position.set(0, 0.02, 0.06);
  belly.scale.set(1, 0.85, 0.9);
  torso.add(belly);

  for (let i = 0; i < 3; i += 1) {
    const spike = cone(0.045, 0.2, skinDark, 8);
    spike.position.set(0, 0.14 + i * 0.12, -0.2);
    spike.rotation.x = -1.15;
    torso.add(spike);
  }

  const shoulderL = sphere(0.1, skinDark, 12, 9);
  shoulderL.position.set(-0.26, 0.4, 0);
  const shoulderR = shoulderL.clone();
  shoulderR.position.x = 0.26;
  torso.add(shoulderL, shoulderR);

  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.36, 12, 1, true), cloth);
  skirt.material.side = THREE.DoubleSide;
  skirt.position.y = -0.12;
  pelvis.add(skirt);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.03, 6, 14), smooth(0x3a2a1e, { roughness: 0.8 }));
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.04;
  pelvis.add(belt);

  const head = new THREE.Group();
  head.position.set(0, 0.58, 0.04);
  torso.add(head);

  const neck = tube(0.075, 0.09, 0.1, skin, 10);
  neck.position.y = -0.14;
  head.add(neck);

  const skull = sphere(0.17, skin, 18, 14);
  skull.scale.set(1, 1.06, 1.08);
  head.add(skull);
  const jaw = capsule(0.075, 0.08, skinDark);
  jaw.position.set(0, -0.1, 0.06);
  jaw.rotation.x = Math.PI / 2;
  jaw.scale.set(1.3, 1, 0.8);
  head.add(jaw);

  for (const side of [-1, 1]) {
    const eye = sphere(0.034, eyeMat, 10, 8);
    eye.position.set(side * 0.062, 0.02, 0.145);
    head.add(eye);
    const brow = box(0.08, 0.028, 0.03, skinDark);
    brow.position.set(side * 0.062, 0.062, 0.15);
    brow.rotation.z = side * -0.35;
    head.add(brow);
    const ear = cone(0.045, 0.17, skinDark, 8);
    ear.position.set(side * 0.16, 0.05, -0.01);
    ear.rotation.z = side * -1.1;
    head.add(ear);
    const horn = cone(0.045, 0.26, smooth(0x2a1c16), 8);
    horn.position.set(side * 0.09, 0.16, -0.01);
    horn.rotation.z = side * 0.42;
    horn.rotation.x = -0.2;
    head.add(horn);
    const fang = cone(0.018, 0.07, clawMat, 6);
    fang.position.set(side * 0.05, -0.13, 0.11);
    fang.rotation.x = Math.PI;
    head.add(fang);
  }

  const makeArm = (side: number) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.29, 0.38, 0);
    arm.rotation.z = side * 0.16;
    const upper = capsule(0.062, 0.2, skin);
    upper.position.y = -0.14;
    const elbow = sphere(0.068, skinDark, 10, 8);
    elbow.position.y = -0.28;
    const fore = capsule(0.055, 0.18, skin);
    fore.position.y = -0.42;
    const hand = sphere(0.07, skinDark, 10, 8);
    hand.position.y = -0.56;
    hand.scale.set(1, 0.85, 1.25);
    arm.add(upper, elbow, fore, hand);
    for (let i = 0; i < 3; i += 1) {
      const claw = cone(0.016, 0.09, clawMat, 6);
      claw.position.set((i - 1) * 0.04, -0.62, 0.04);
      claw.rotation.x = Math.PI;
      arm.add(claw);
    }
    torso.add(arm);
    return arm;
  };

  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.13, -0.04, 0);
    const thigh = capsule(0.075, 0.18, skin);
    thigh.position.y = -0.14;
    const knee = sphere(0.078, skinDark, 10, 8);
    knee.position.y = -0.28;
    const shin = capsule(0.06, 0.2, skin);
    shin.position.y = -0.42;
    const foot = box(0.14, 0.07, 0.26, skinDark);
    foot.position.set(0, -0.55, 0.05);
    leg.add(thigh, knee, shin, foot);
    pelvis.add(leg);
    return leg;
  };

  const armL = makeArm(-1);
  const armR = makeArm(1);
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  group.add(shadowBlob(0.52));
  return { group, body: chest, head, materials: collectMaterials(group), limbs: [armL, armR, legL, legR] };
}

/** 骷髅弓手：骨节、肋骨、破披风与长弓。 */
export function archerModel(): CharacterModel {
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);

  const bone = smooth(0xd3cab0, { roughness: 0.62 });
  const boneDark = smooth(0xa89f88, { roughness: 0.7 });
  const cloth = smooth(0x2c2622, { roughness: 0.97 });
  const eyeMat = smooth(0x6bffa0, { emissive: 0x3bff86, emissiveIntensity: 3 });

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.88;
  root.add(pelvis);
  const pelvisBone = sphere(0.16, boneDark, 14, 10);
  pelvisBone.scale.set(1.2, 0.72, 0.9);
  pelvis.add(pelvisBone);

  const spine = new THREE.Group();
  spine.position.y = 0.1;
  pelvis.add(spine);
  for (let i = 0; i < 5; i += 1) {
    const vertebra = sphere(0.055, bone, 10, 8);
    vertebra.position.y = i * 0.075;
    spine.add(vertebra);
  }
  for (let i = 0; i < 4; i += 1) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.14 + (i % 2) * 0.02, 0.018, 6, 14, Math.PI * 1.25), bone);
    rib.rotation.set(Math.PI / 2, 0, -Math.PI * 0.12);
    rib.position.y = 0.16 + i * 0.06;
    spine.add(rib);
  }

  const collar = new THREE.Group();
  collar.position.y = 0.44;
  spine.add(collar);
  const collarBone = box(0.4, 0.05, 0.1, bone);
  collar.add(collarBone);
  for (const side of [-1, 1]) {
    const shoulder = sphere(0.07, bone, 10, 8);
    shoulder.position.set(side * 0.19, 0.02, 0);
    collar.add(shoulder);
  }

  const head = new THREE.Group();
  head.position.set(0, 0.52, 0.01);
  spine.add(head);
  const skull = sphere(0.15, bone, 18, 14);
  skull.scale.set(1, 1.05, 1.1);
  head.add(skull);
  const jaw = box(0.15, 0.06, 0.13, boneDark);
  jaw.position.set(0, -0.11, 0.05);
  head.add(jaw);
  for (let i = 0; i < 5; i += 1) {
    const tooth = box(0.018, 0.03, 0.018, bone);
    tooth.position.set(-0.05 + i * 0.025, -0.08, 0.11);
    head.add(tooth);
  }
  for (const side of [-1, 1]) {
    const socket = sphere(0.05, standard(0x0d0b09), 10, 8);
    socket.position.set(side * 0.055, 0.02, 0.12);
    socket.scale.set(1, 1.15, 0.7);
    head.add(socket);
    const eye = sphere(0.026, eyeMat, 8, 6);
    eye.position.set(side * 0.055, 0.02, 0.15);
    head.add(eye);
  }

  const cloak = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 0.9, 10, 1, true, 0, Math.PI * 1.1), cloth);
  cloak.material.side = THREE.DoubleSide;
  cloak.position.set(0, 0.18, -0.12);
  cloak.rotation.y = Math.PI * 0.45;
  spine.add(cloak);

  const makeArm = (side: number) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.2, 0.4, 0);
    arm.rotation.z = side * 0.1;
    const upper = capsule(0.038, 0.22, bone);
    upper.position.y = -0.14;
    const elbow = sphere(0.045, boneDark, 10, 8);
    elbow.position.y = -0.28;
    const fore = capsule(0.034, 0.2, bone);
    fore.position.y = -0.42;
    const hand = box(0.07, 0.09, 0.05, bone);
    hand.position.y = -0.55;
    arm.add(upper, elbow, fore, hand);
    spine.add(arm);
    return arm;
  };

  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.11, -0.02, 0);
    const thigh = capsule(0.045, 0.2, bone);
    thigh.position.y = -0.15;
    const knee = sphere(0.05, boneDark, 10, 8);
    knee.position.y = -0.3;
    const shin = capsule(0.04, 0.22, bone);
    shin.position.y = -0.46;
    const foot = box(0.1, 0.05, 0.22, boneDark);
    foot.position.set(0, -0.6, 0.05);
    leg.add(thigh, knee, shin, foot);
    pelvis.add(leg);
    return leg;
  };

  const armL = makeArm(-1);
  const armR = makeArm(1);
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // 长弓挂在左手
  const bow = new THREE.Group();
  const bowBody = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.022, 6, 20, Math.PI * 0.95), smooth(0x6b4a2c, { roughness: 0.7 }));
  bowBody.rotation.z = Math.PI * 0.52;
  bow.add(bowBody);
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.82, 5), smooth(0xd8d0b8));
  string.position.x = 0.02;
  bow.add(string);
  bow.position.set(-0.18, -0.34, 0.2);
  bow.rotation.set(0, Math.PI / 2, 0.2);
  armL.add(bow);

  const quiver = new THREE.Group();
  const tubeMesh = tube(0.075, 0.06, 0.5, smooth(0x3a2a1c, { roughness: 0.9 }), 10);
  quiver.add(tubeMesh);
  for (let i = 0; i < 3; i += 1) {
    const arrow = tube(0.012, 0.012, 0.25, smooth(0x8a7a5c), 5);
    arrow.position.set((i - 1) * 0.04, 0.3, 0.01);
    quiver.add(arrow);
    const feather = cone(0.03, 0.1, smooth(0x9a2a2a), 6);
    feather.position.set((i - 1) * 0.04, 0.44, 0.01);
    quiver.add(feather);
  }
  quiver.position.set(0.16, 0.2, -0.18);
  quiver.rotation.z = -0.28;
  spine.add(quiver);

  group.add(shadowBlob(0.5));
  return { group, body: collar, head, materials: collectMaterials(group), limbs: [armL, armR, legL, legR] };
}

/** 血鸡。 */
export function chickenModel(): CharacterModel {
  const group = new THREE.Group();
  const feather = smooth(0xdccaa6, { roughness: 0.88 });
  const featherDark = smooth(0xb8a684, { roughness: 0.9 });
  const red = smooth(0xa8121a, { roughness: 0.7 });

  const bodyMesh = sphere(0.3, feather, 16, 12);
  bodyMesh.position.y = 0.42;
  bodyMesh.scale.set(1, 0.94, 1.32);
  group.add(bodyMesh);

  const wingL = sphere(0.14, featherDark, 12, 9);
  wingL.scale.set(0.5, 0.9, 1.3);
  wingL.position.set(-0.26, 0.44, 0);
  wingL.rotation.z = 0.2;
  const wingR = wingL.clone();
  wingR.position.x = 0.26;
  wingR.rotation.z = -0.2;
  group.add(wingL, wingR);

  const neck = tube(0.085, 0.1, 0.16, feather, 10);
  neck.position.set(0, 0.6, 0.16);
  const head = sphere(0.135, feather, 14, 11);
  head.position.set(0, 0.7, 0.22);
  const comb = cone(0.055, 0.15, red, 8);
  comb.position.set(0, 0.82, 0.22);
  const beak = cone(0.045, 0.13, smooth(0xd08a2a, { roughness: 0.6 }), 8);
  beak.position.set(0, 0.68, 0.35);
  beak.rotation.x = Math.PI / 2;
  const wattle = sphere(0.035, red, 8, 6);
  wattle.position.set(0, 0.62, 0.34);
  const eyeL = sphere(0.018, standard(0x1a1210), 8, 6);
  eyeL.position.set(-0.07, 0.72, 0.31);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.07;
  group.add(neck, head, comb, beak, wattle, eyeL, eyeR);

  const tail = new THREE.Group();
  for (let i = 0; i < 3; i += 1) {
    const f = cone(0.06, 0.34, featherDark, 7);
    f.position.set((i - 1) * 0.06, 0.06, -0.06);
    f.rotation.set(Math.PI * 0.78, 0, (i - 1) * 0.25);
    tail.add(f);
  }
  tail.position.set(0, 0.52, -0.3);
  group.add(tail);

  const legMat = smooth(0xc08a34, { roughness: 0.7 });
  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.08, 0.2, 0.02);
    const shin = tube(0.018, 0.022, 0.2, legMat, 8);
    shin.position.y = -0.1;
    const foot = box(0.08, 0.03, 0.12, legMat);
    foot.position.set(0, -0.2, 0.03);
    leg.add(shin, foot);
    group.add(leg);
    return leg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  group.add(shadowBlob(0.34));
  return { group, body: bodyMesh, head, materials: collectMaterials(group), limbs: [legL, legR] };
}

export interface BossModel extends CharacterModel {
  wings: THREE.Object3D[];
  glow: THREE.PointLight;
  aura: THREE.Sprite;
}

/** 血母鸡：巨鸡 Boss，分层羽毛、扇形尾羽与可摆动双翼。 */
export function bossModel(): BossModel {
  const group = new THREE.Group();
  const feather = smooth(0x5e1319, { roughness: 0.72 });
  const featherMid = smooth(0x76181e, { roughness: 0.7 });
  const featherDark = smooth(0x360a10, { roughness: 0.8 });
  const combMat = smooth(0xb01018, { emissive: 0x4a0204, emissiveIntensity: 1.1, roughness: 0.6 });
  const beakMat = smooth(0xc07a28, { roughness: 0.55 });
  const legMat = smooth(0x8a6128, { roughness: 0.7 });
  const clawMat = smooth(0xc9b183, { roughness: 0.45 });
  const eyeMat = smooth(0xff3a12, { emissive: 0xff1e08, emissiveIntensity: 3.6 });

  const bodyMesh = sphere(1.7, feather, 24, 18);
  bodyMesh.position.y = 2.1;
  bodyMesh.scale.set(1, 1.05, 1.3);
  group.add(bodyMesh);

  // 胸腹分层羽毛
  for (let i = 0; i < 5; i += 1) {
    const layer = sphere(1.05 - i * 0.12, featherMid, 16, 12);
    layer.position.set(0, 1.55 + i * 0.28, 0.95 - i * 0.06);
    layer.scale.set(1 - i * 0.05, 0.42, 0.55);
    group.add(layer);
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.72, 1.15, 16), feather);
  neck.position.set(0, 3.2, 0.55);
  neck.rotation.x = 0.26;
  group.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 3.75, 1.0);
  group.add(head);
  const skull = sphere(0.62, feather, 20, 16);
  head.add(skull);
  const cheek = sphere(0.34, featherMid, 14, 11);
  cheek.position.set(0, -0.18, 0.34);
  head.add(cheek);

  for (let i = 0; i < 5; i += 1) {
    const comb = cone(0.13 - i * 0.012, 0.5 - i * 0.06, combMat, 8);
    comb.position.set(0, 0.52 + Math.sin(i * 1.1) * 0.04, 0.36 - i * 0.17);
    comb.rotation.x = -0.35 + i * 0.14;
    head.add(comb);
  }
  const beakUpper = cone(0.19, 0.5, beakMat, 10);
  beakUpper.position.set(0, -0.02, 0.68);
  beakUpper.rotation.x = Math.PI / 2;
  beakUpper.scale.set(1, 1, 0.7);
  const beakLower = cone(0.14, 0.34, smooth(0xa56420, { roughness: 0.6 }), 9);
  beakLower.position.set(0, -0.16, 0.6);
  beakLower.rotation.x = Math.PI / 2;
  const wattle = sphere(0.16, combMat, 12, 9);
  wattle.position.set(0, -0.33, 0.5);
  wattle.scale.set(0.8, 1.3, 0.6);
  head.add(beakUpper, beakLower, wattle);

  for (const side of [-1, 1]) {
    const eye = sphere(0.1, eyeMat, 12, 9);
    eye.position.set(side * 0.29, 0.1, 0.46);
    head.add(eye);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 6, 14), featherDark);
    ring.position.copy(eye.position);
    ring.rotation.y = side * 0.35;
    head.add(ring);
  }

  const makeWing = (side: number) => {
    const wing = new THREE.Group();
    wing.position.set(side * 1.5, 2.55, 0);
    const base = sphere(0.62, featherDark, 14, 11);
    base.scale.set(0.5, 1.1, 1.5);
    base.position.set(0, -0.3, 0);
    wing.add(base);
    for (let i = 0; i < 5; i += 1) {
      const featherPart = cone(0.14, 1.25 - i * 0.12, i % 2 ? featherDark : featherMid, 8);
      featherPart.position.set(side * 0.1, -0.75 - i * 0.05, 0.35 - i * 0.2);
      featherPart.rotation.set(-0.15 + i * 0.04, 0, side * (0.35 + i * 0.05));
      wing.add(featherPart);
    }
    wing.rotation.z = side * -0.24;
    group.add(wing);
    return wing;
  };
  const wingL = makeWing(-1);
  const wingR = makeWing(1);

  const tail = new THREE.Group();
  for (let i = 0; i < 7; i += 1) {
    const f = cone(0.2, 1.9 - Math.abs(i - 3) * 0.16, i % 2 ? featherDark : featherMid, 8);
    f.position.set((i - 3) * 0.3, 0.3, 0);
    f.rotation.set(-1.05 + Math.abs(i - 3) * 0.08, 0, (i - 3) * 0.1);
    tail.add(f);
  }
  tail.position.set(0, 2.55, -2.0);
  group.add(tail);

  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.62, 1.5, 0.1);
    const thigh = capsule(0.24, 0.4, legMat);
    thigh.position.y = -0.3;
    const shin = tube(0.13, 0.17, 0.9, legMat, 10);
    shin.position.y = -0.95;
    const ankle = sphere(0.14, legMat, 10, 8);
    ankle.position.y = -1.38;
    leg.add(thigh, shin, ankle);
    for (let i = 0; i < 3; i += 1) {
      const toe = capsule(0.055, 0.34, clawMat);
      toe.position.set((i - 1) * 0.13, -1.46, 0.22);
      toe.rotation.set(Math.PI / 2, 0, (i - 1) * 0.3);
      leg.add(toe);
      const claw = cone(0.05, 0.16, clawMat, 7);
      claw.position.set((i - 1) * 0.17, -1.44, 0.44);
      claw.rotation.x = Math.PI / 2 + 0.5;
      leg.add(claw);
    }
    group.add(leg);
    return leg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  const glowLight = new THREE.PointLight(0xff2a1a, 12, 30, 2);
  glowLight.position.set(0, 3.1, 1.1);
  const aura = flameSprite(9, 0xff2a1a);
  aura.position.set(0, 2.4, 0);
  aura.material.opacity = 0.28;
  group.add(glowLight, aura, shadowBlob(2.6));

  return { group, body: bodyMesh, head, materials: collectMaterials(group), limbs: [legL, legR], wings: [wingL, wingR], glow: glowLight, aura };
}

/** 营地 NPC：长袍 + 兜帽 + 法杖。 */
export function npcModel(robe: number, accent: number, withLight = true): CharacterModel {
  const group = new THREE.Group();
  const robeMat = smooth(robe, { roughness: 0.94 });
  const trimMat = smooth(0x1d1418, { roughness: 0.9 });
  const accentMat = smooth(accent, { emissive: accent, emissiveIntensity: 0.22, roughness: 0.5, metalness: 0.35 });

  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i += 1) {
    const t = i / 12;
    const radius = 0.2 + Math.sin(t * 1.25) * 0.34;
    profile.push(new THREE.Vector2(radius, t * 1.55));
  }
  const bodyMesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 16), robeMat);
  group.add(bodyMesh);

  const shoulders = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.055, 6, 16), trimMat);
  shoulders.rotation.x = Math.PI / 2;
  shoulders.position.y = 1.42;
  group.add(shoulders);

  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.62, 14), robeMat);
  hood.position.y = 1.75;
  hood.rotation.x = -0.08;
  const face = sphere(0.17, smooth(0x2a1d1a, { roughness: 0.95 }), 12, 9);
  face.position.set(0, 1.52, 0.08);
  group.add(hood, face);

  const sash = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.04, 6, 16), accentMat);
  sash.rotation.x = Math.PI / 2;
  sash.position.y = 1.12;
  group.add(sash);

  const staff = tube(0.032, 0.04, 2.0, smooth(0x2c2018, { roughness: 0.9 }), 8);
  staff.position.set(0.44, 1.05, 0.08);
  staff.rotation.z = -0.07;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), accentMat);
  gem.position.set(0.5, 2.06, 0.08);
  const halo = flameSprite(1.1, accent);
  halo.position.copy(gem.position);
  halo.material.opacity = 0.5;
  group.add(staff, gem, halo, shadowBlob(0.62));

  if (withLight) {
    const light = new THREE.PointLight(0xffb355, 3.2, 8, 2);
    light.position.set(0.5, 2.1, 0.1);
    group.add(light);
  }
  return { group, body: bodyMesh, head: face, materials: collectMaterials(group), limbs: [] };
}

export { glow };
