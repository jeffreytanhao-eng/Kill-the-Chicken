import * as THREE from 'three';
import type { EnemyKind } from '../../shared/game-config.js';
import { bloodTexture, dirtTexture, grassTexture, stoneTexture, woodTexture } from './textures.js';
import { createAnimatedProp, createProp } from './props.js';
import {
  barrel, campfire, crate, deadTree, flameSprite, graveStone, marketStall, npcModel, palisade,
  rock, standard, stoneWall, tent, torch, type CharacterModel,
} from './models.js';

export interface WallCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  enabled: boolean;
}

export interface CircleCollider {
  x: number;
  z: number;
  r: number;
}

export interface SpawnPoint {
  kind: EnemyKind;
  x: number;
  z: number;
}

export interface Gate {
  pivotL: THREE.Group;
  pivotR: THREE.Group;
  collider: WallCollider;
  opened: boolean;
  progress: number;
  open(): void;
  reset(): void;
}

export const CAMP_GATE_Z = 6;
export const MOOR_GATE_Z = -110;
export const ARENA_GATE_Z = -152;

/**
 * 世界场景：罗格营地 → 鲜血荒原 → 埋骨之地 → 血母鸡血巢。
 * 只负责静态几何、碰撞体、遮挡体与场景动效，不含玩法逻辑。
 */
export class World {
  readonly scene = new THREE.Scene();
  readonly walls: WallCollider[] = [];
  readonly circles: CircleCollider[] = [];
  readonly blockers: THREE.Object3D[] = [];
  readonly spawnPoints: SpawnPoint[] = [];
  readonly bossPoint = new THREE.Vector3(0, 0, -178);
  readonly priestPos = new THREE.Vector3(-6.5, 0, 21.5);
  readonly merchantPos = new THREE.Vector3(7, 0, 21.5);
  readonly priest?: CharacterModel;
  readonly merchant?: CharacterModel;
  readonly gate: Gate;

  private torches: Array<{ light: THREE.PointLight; flame: THREE.Sprite; base: number }> = [];
  /** 火源位置，供粒子系统持续生成火星。 */
  readonly fires: THREE.Vector3[] = [];
  private clouds: THREE.Sprite[] = [];
  private mixers: THREE.AnimationMixer[] = [];
  private priestNode: THREE.Object3D | null = null;
  private campfireFlames: THREE.Sprite[] = [];
  private campfireLight: THREE.PointLight;
  private bloodLight: THREE.PointLight;
  private bossAuraSprites: THREE.Sprite[] = [];
  private time = 0;

  constructor() {
    this.scene.background = new THREE.Color(0x141220);
    this.scene.fog = new THREE.FogExp2(0x1a1726, 0.0092);

    this.buildSky();
    this.buildGround();
    this.buildAmbient();

    const priestProp = createProp('priest.glb');
    if (priestProp) {
      priestProp.position.copy(this.priestPos);
      priestProp.rotation.y = Math.PI * 0.15;
      this.priestNode = priestProp;
      this.scene.add(priestProp);
      const halo = flameSprite(1.6, 0xffb055);
      halo.position.set(this.priestPos.x + 0.5, this.priestPos.y + 2.1, this.priestPos.z + 0.1);
      halo.material.opacity = 0.55;
      this.scene.add(halo);
    } else {
      this.priest = npcModel(0x4a1622, 0xd9a94a);
      this.priest.group.position.copy(this.priestPos);
      this.priest.group.rotation.y = Math.PI * 0.15;
      this.scene.add(this.priest.group);
    }

    const merchantProp = createAnimatedProp('trader.glb');
    if (merchantProp) {
      merchantProp.object.position.copy(this.merchantPos);
      merchantProp.object.rotation.y = -Math.PI * 0.15;
      this.scene.add(merchantProp.object);
      this.mixers.push(merchantProp.mixer);
    } else {
      const fallbackProp = createProp('merchant.glb');
      if (fallbackProp) {
        fallbackProp.position.copy(this.merchantPos);
        fallbackProp.rotation.y = -Math.PI * 0.15;
        this.scene.add(fallbackProp);
      } else {
        this.merchant = npcModel(0x2d3a33, 0x8fae7a, false);
        this.merchant.group.position.copy(this.merchantPos);
        this.merchant.group.rotation.y = -Math.PI * 0.15;
        this.scene.add(this.merchant.group);
      }
    }

    const fire = campfire();
    fire.group.position.set(0, 0, 26);
    this.scene.add(fire.group);
    this.fires.push(new THREE.Vector3(0, 0.7, 26));
    this.campfireFlames = fire.flames;
    this.campfireLight = fire.light;
    this.addCircle(0, 26, 0.85);

    this.buildCamp();
    this.buildMoor();
    const gate = this.buildGraveyardGate();
    this.gate = gate;
    this.buildGraveyard();
    this.buildArena();

    this.bloodLight = new THREE.PointLight(0xff2a18, 9, 46, 2);
    this.bloodLight.position.set(0, 6, -188);
    this.scene.add(this.bloodLight);

    for (let i = 0; i < 6; i += 1) {
      const aura = flameSprite(6 + Math.random() * 5, 0xff2a1a);
      aura.position.set((Math.random() - 0.5) * 30, 0.6 + Math.random() * 1.6, -172 - Math.random() * 24);
      aura.material.opacity = 0.16;
      this.scene.add(aura);
      this.bossAuraSprites.push(aura);
    }

    this.buildBounds();
  }

  private addWall(cx: number, cz: number, width: number, depth: number): WallCollider {
    const wall: WallCollider = {
      minX: cx - width / 2,
      maxX: cx + width / 2,
      minZ: cz - depth / 2,
      maxZ: cz + depth / 2,
      enabled: true,
    };
    this.walls.push(wall);
    return wall;
  }

  private addCircle(x: number, z: number, r: number): void {
    this.circles.push({ x, z, r });
  }

  private addBlock(object: THREE.Object3D, x: number, z: number, rotation = 0): void {
    object.position.set(x, object.position.y, z);
    object.rotation.y = rotation;
    this.scene.add(object);
    this.blockers.push(object);
  }

  /** 生成低成本环境贴图（渐变天空 + 血月高光），让金属与皮革有真实反射，观感不再“塑料”。 */
  applyEnvironment(renderer: THREE.WebGLRenderer): void {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const sky = ctx.createLinearGradient(0, 0, 0, 128);
    sky.addColorStop(0, '#241d2c');
    sky.addColorStop(0.38, '#4a2a24');
    sky.addColorStop(0.5, '#2a1714');
    sky.addColorStop(1, '#070607');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 256, 128);
    const moon = ctx.createRadialGradient(72, 26, 2, 72, 26, 40);
    moon.addColorStop(0, 'rgba(255,214,182,0.95)');
    moon.addColorStop(0.35, 'rgba(226,124,96,0.42)');
    moon.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = moon;
    ctx.fillRect(0, 0, 256, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    this.scene.environment = pmrem.fromEquirectangular(texture).texture;
    this.scene.environmentIntensity = 1.05;
    texture.dispose();
    pmrem.dispose();
  }

  private buildSky(): void {
    this.scene.add(this.buildSkyDome());

    const starCount = 720;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const radius = 260;
      positions[i * 3] = Math.cos(theta) * Math.sin(phi) * radius;
      positions[i * 3 + 1] = Math.cos(phi) * radius;
      positions[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * radius;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const stars = new THREE.Points(geometry, new THREE.PointsMaterial({
      color: 0x9aa6c4, size: 1.5, sizeAttenuation: true, transparent: true, opacity: 0.75, depthWrite: false,
    }));
    this.scene.add(stars);

    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(15, 32),
      new THREE.MeshBasicMaterial({ color: 0xffb493 }),
    );
    moon.position.set(-130, 96, -250);
    moon.lookAt(0, 10, 0);
    this.scene.add(moon);

    const halo = flameSprite(120, 0xff8a5a);
    halo.position.copy(moon.position);
    halo.material.opacity = 0.2;
    this.scene.add(halo);

    this.buildClouds();
  }

  /** 渐变天幕：暗紫高空 → 血月地平线，替代纯色背景。 */
  private buildSkyDome(): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const gradient = ctx.createLinearGradient(0, 0, 0, 256);
      gradient.addColorStop(0, '#0a0710');
      gradient.addColorStop(0.42, '#1d1020');
      gradient.addColorStop(0.62, '#3a1620');
      gradient.addColorStop(0.78, '#5c2418');
      gradient.addColorStop(1, '#120a0c');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 64, 256);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(400, 24, 16),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, depthWrite: false, fog: false }),
    );
    dome.position.y = -40;
    dome.renderOrder = -2;
    return dome;
  }

  /** 缓慢漂移的血色云层。 */
  private buildClouds(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      for (let i = 0; i < 26; i += 1) {
        const x = 20 + Math.random() * 216;
        const y = 30 + Math.random() * 68;
        const radius = 18 + Math.random() * 34;
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, 'rgba(255,255,255,0.5)');
        gradient.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    for (let i = 0; i < 5; i += 1) {
      const cloud = new THREE.Sprite(new THREE.SpriteMaterial({
        map: texture,
        color: 0x5a2733,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        fog: false,
      }));
      const scale = 150 + Math.random() * 120;
      cloud.scale.set(scale, scale * 0.45, 1);
      cloud.position.set(-240 + i * 120, 90 + Math.random() * 50, -260 - Math.random() * 60);
      cloud.renderOrder = -1;
      this.scene.add(cloud);
      this.clouds.push(cloud);
    }
  }

  private buildGround(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(520, 520),
      new THREE.MeshStandardMaterial({ map: grassTexture(64), color: 0xa8ad97, roughness: 1, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -80;
    this.scene.add(ground);

    const path = new THREE.Mesh(
      new THREE.PlaneGeometry(7.5, 168),
      new THREE.MeshStandardMaterial({ map: dirtTexture(26), color: 0xb2a48e, roughness: 1 }),
    );
    path.rotation.x = -Math.PI / 2;
    path.position.set(0, 0.012, -48);
    this.scene.add(path);

    const campPath = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 34),
      new THREE.MeshStandardMaterial({ map: dirtTexture(8), color: 0xa89880, roughness: 1 }),
    );
    campPath.rotation.x = -Math.PI / 2;
    campPath.position.set(0, 0.012, 24);
    this.scene.add(campPath);

    const arena = new THREE.Mesh(
      new THREE.CircleGeometry(27, 40),
      new THREE.MeshStandardMaterial({ map: bloodTexture(9), color: 0xa89a9a, roughness: 1 }),
    );
    arena.rotation.x = -Math.PI / 2;
    arena.position.set(0, 0.014, -188);
    this.scene.add(arena);
  }

  private buildAmbient(): void {
    this.scene.add(new THREE.HemisphereLight(0x55688f, 0x2a1a18, 2.1));
    const moonLight = new THREE.DirectionalLight(0xffa17a, 1.15);
    moonLight.position.set(-90, 70, -140);
    this.scene.add(moonLight);
    const fill = new THREE.DirectionalLight(0x6d7fae, 0.55);
    fill.position.set(40, 30, 60);
    this.scene.add(fill);
  }

  private buildCamp(): void {
    const halfX = 20;
    const north = CAMP_GATE_Z;
    const south = 46;
    const segment = 4;
    const woodMatTint = 0x9a7a58;

    const buildRow = (fromX: number, toX: number, z: number, axis: 'x' | 'z') => {
      const total = Math.abs(toX - fromX);
      const count = Math.max(1, Math.round(total / segment));
      const step = (toX - fromX) / count;
      for (let i = 0; i < count; i += 1) {
        const center = fromX + step * (i + 0.5);
        const panel = palisade(Math.abs(step) + 0.15, 2.7 + Math.random() * 0.5);
        let tintMat: THREE.MeshStandardMaterial | null = null;
        panel.traverse(child => {
          if (!(child instanceof THREE.Mesh)) return;
          const source = child.material as THREE.MeshStandardMaterial;
          if (!tintMat) {
            tintMat = new THREE.MeshStandardMaterial({ map: source.map, color: woodMatTint, roughness: 0.95, flatShading: true });
          }
          child.material = tintMat;
        });
        if (axis === 'x') {
          panel.position.set(center, 0, z);
        } else {
          panel.position.set(z, 0, center);
          panel.rotation.y = Math.PI / 2;
        }
        this.scene.add(panel);
        this.blockers.push(panel);
      }
      if (axis === 'x') this.addWall((fromX + toX) / 2, z, total, 0.6);
      else this.addWall(z, (fromX + toX) / 2, 0.6, total);
    };

    // 北墙留出营地大门的缺口
    buildRow(-halfX, -3.6, north, 'x');
    buildRow(3.6, halfX, north, 'x');
    buildRow(-halfX, halfX, south, 'x');
    buildRow(north, south, -halfX, 'z');
    buildRow(north, south, halfX, 'z');

    // 大门门柱
    for (const x of [-3.6, 3.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 4.2, 0.7), standard(0x33241a));
      post.position.set(x, 2.1, north);
      this.scene.add(post);
      this.addCircle(x, north, 0.5);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.55, 0.8), standard(0x2b1e15));
    lintel.position.set(0, 4.25, north);
    this.scene.add(lintel);

    // 帐篷
    for (const [x, z] of [[-12, 34], [12, 34], [-15, 25], [15, 27]]) {
      const t = createProp('camp_tent.glb') ?? tent();
      t.position.set(x, 0, z);
      t.rotation.y = Math.random() * 0.8;
      this.scene.add(t);
      this.blockers.push(t);
      this.addWall(x, z, 3.6, 3.6);
    }

    // 商人摊位
    const stall = marketStall();
    stall.position.set(7, 0, 24);
    this.scene.add(stall);
    this.blockers.push(stall);
    this.addWall(7, 24.6, 3.4, 1.2);

    for (const [x, z] of [[-9, 30], [-4.5, 38], [16, 38], [10, 30]]) {
      const c = createProp('crate.glb') ?? crate(0.9 + Math.random() * 0.3);
      c.position.set(x, 0, z);
      this.scene.add(c);
      this.addCircle(x, z, 0.6);
    }
    for (const [x, z] of [[-17, 40], [17, 22]]) {
      const b = createProp('barrel.glb') ?? barrel();
      b.position.set(x, 0, z);
      this.scene.add(b);
      this.addCircle(x, z, 0.45);
    }

    // 水井与板车（端外网页使用外部资源，端内回退为空）
    const well = createProp('well.glb');
    if (well) {
      well.position.set(-8, 0, 20);
      this.scene.add(well);
      this.blockers.push(well);
      this.addCircle(-8, 20, 1.3);
    }
    const cart = createProp('cart.glb');
    if (cart) {
      cart.position.set(12, 0, 29);
      cart.rotation.y = -0.6;
      this.scene.add(cart);
      this.blockers.push(cart);
      this.addCircle(12, 29, 1.5);
    }

    // 营地旗帜
    for (const [x, z] of [[-8.5, 8.5], [8.5, 8.5]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 5, 5), standard(0x2a1d14));
      pole.position.set(x, 2.5, z);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.2), new THREE.MeshStandardMaterial({ color: 0x6e1116, side: THREE.DoubleSide, roughness: 1 }));
      flag.position.set(x + 0.8, 3.7, z);
      this.scene.add(pole, flag);
      this.addCircle(x, z, 0.25);
    }

    // 营地火把
    for (const [x, z] of [[-4.8, 12], [4.8, 12]]) {
      const t = torch();
      t.group.position.set(x, 0, z);
      this.scene.add(t.group);
      this.fires.push(new THREE.Vector3(x, 2.9, z));
      this.torches.push({ light: t.light, flame: t.flame, base: t.light.intensity });
      this.addCircle(x, z, 0.2);
    }
  }

  private buildMoor(): void {
    const rand = () => Math.random();
    // 枯树（端外用 GLB 资源，端内回退程序化）
    for (let i = 0; i < 14; i += 1) {
      const x = (rand() > 0.5 ? 1 : -1) * (7 + rand() * 24);
      const z = -6 - rand() * 96;
      const scale = 0.8 + rand() * 0.7;
      const tree = createProp('dead_tree.glb') ?? deadTree(scale);
      tree.position.set(x, 0, z);
      tree.rotation.y = rand() * Math.PI * 2;
      this.scene.add(tree);
      this.blockers.push(tree);
      this.addCircle(x, z, 0.45 * scale);
      if (i % 4 === 0) {
        // 枯树旁加火盆（端外用 GLB）
        const brazier = createProp('brazier.glb');
        if (brazier) {
          brazier.position.set(x + 1.2, 0, z + 0.6);
          this.scene.add(brazier);
          this.fires.push(new THREE.Vector3(x + 1.2, 1.2, z + 0.6));
          // 火盆加光源
          const light = new THREE.PointLight(0xff6a20, 3.5, 10, 2);
          light.position.set(x + 1.2, 1.0, z + 0.6);
          this.scene.add(light);
          this.torches.push({ light, flame: brazier as any, base: 3.5 });
        } else {
          const t = torch();
          t.group.position.set(x + 1.2, 0, z + 0.6);
          this.scene.add(t.group);
          this.fires.push(new THREE.Vector3(x + 1.2, 2.9, z + 0.6));
          this.torches.push({ light: t.light, flame: t.flame, base: t.light.intensity });
        }
      }
    }
    // 岩石
    for (let i = 0; i < 18; i += 1) {
      const x = (rand() > 0.5 ? 1 : -1) * (5 + rand() * 30);
      const z = -8 - rand() * 96;
      const scale = 0.7 + rand() * 1.3;
      const r = rock(scale);
      r.position.x = x;
      r.position.z = z;
      this.scene.add(r);
      this.blockers.push(r);
      this.addCircle(x, z, 0.75 * scale);
    }
    // 荒原围栏残段
    for (let i = 0; i < 10; i += 1) {
      const x = (rand() > 0.5 ? 1 : -1) * (8 + rand() * 20);
      const z = -12 - rand() * 88;
      const panel = palisade(3.6 + rand() * 2, 2.2);
      panel.position.set(x, 0, z);
      panel.rotation.y = rand() * Math.PI;
      this.scene.add(panel);
      this.blockers.push(panel);
      this.addWall(x, z, 4.4, 1.2);
    }
    // 血巢鸡窝
    for (const [x, z] of [[-12, -96], [13, -60]]) {
      const nest = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.22, 4, 12), standard(0x3a2018));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.18;
      nest.add(ring);
      for (let i = 0; i < 5; i += 1) {
        const egg = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 5), standard(0x9a2a2a, { emissive: 0x3a0505, emissiveIntensity: 1.2 }));
        const angle = (i / 5) * Math.PI * 2;
        egg.position.set(Math.cos(angle) * 0.5, 0.24, Math.sin(angle) * 0.5);
        egg.scale.y = 1.3;
        nest.add(egg);
      }
      const glowSprite = flameSprite(2.4, 0xff3a2a);
      glowSprite.position.y = 0.35;
      nest.add(glowSprite);
      nest.position.set(x, 0, z);
      this.scene.add(nest);
      this.addCircle(x, z, 1.1);
    }

    const spawns: Array<[EnemyKind, number, number]> = [
      ['fallen', -6, -20],
      ['fallen', 5, -30],
      ['archer', -15, -42],
      ['fallen', 10, -50],
      ['fallen', -4, -64],
      ['archer', 15, -72],
      ['fallen', -11, -84],
      ['fallen', 7, -94],
      ['archer', -18, -58],
    ];
    for (const [kind, x, z] of spawns) this.spawnPoints.push({ kind, x, z });
  }

  private buildGraveyardGate(): Gate {
    const group = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ map: stoneTexture(1), color: 0x6b6862, roughness: 0.98, flatShading: true });
    for (const x of [-3.9, 3.9]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1, 5, 1), postMat);
      post.position.set(x, 2.5, MOOR_GATE_Z);
      group.add(post);
      this.addCircle(x, MOOR_GATE_Z, 0.65);
    }
    const arch = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.8, 1.2), postMat);
    arch.position.set(0, 5.3, MOOR_GATE_Z);
    group.add(arch);
    const spikes = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.1, 4), standard(0x2a2420, { metalness: 0.4, roughness: 0.6 }));
    spikes.position.set(0, 6.2, MOOR_GATE_Z);
    group.add(spikes);

    const makePanel = (side: 1 | -1) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 3.4, 3.4, MOOR_GATE_Z);
      const panel = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 0.24), new THREE.MeshStandardMaterial({ map: woodTexture(1), color: 0x5a442f, roughness: 0.95 }));
      slab.position.x = side * -1.7;
      panel.add(slab);
      for (let i = 0; i < 3; i += 1) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.34), standard(0x2a2622, { metalness: 0.5, roughness: 0.5 }));
        bar.position.set(side * -1.7, -1.2 + i * 1.1, 0.16);
        panel.add(bar);
      }
      pivot.add(panel);
      group.add(pivot);
      return pivot;
    };

    const pivotL = makePanel(1);
    const pivotR = makePanel(-1);
    this.scene.add(group);
    this.blockers.push(group);

    // 墓园边界的石墙：把大门以外的区域封死，避免绕过铁门直接进墓园
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i += 1) {
        const width = 8;
        const cx = side * (4 + width / 2 + i * width);
        const wall = new THREE.Mesh(new THREE.BoxGeometry(width, 3.4, 0.9), postMat);
        wall.position.set(cx, 1.7, MOOR_GATE_Z);
        this.scene.add(wall);
        this.blockers.push(wall);
        this.addWall(cx, MOOR_GATE_Z, width, 1);
      }
    }

    const collider = this.addWall(0, MOOR_GATE_Z, 7.4, 0.8);
    for (let i = 0; i < 2; i += 1) {
      const t = torch();
      t.group.position.set(-5.4 + i * 10.8, 0, MOOR_GATE_Z + 0.8);
      this.scene.add(t.group);
      this.fires.push(new THREE.Vector3(-5.4 + i * 10.8, 2.9, MOOR_GATE_Z + 0.8));
      this.torches.push({ light: t.light, flame: t.flame, base: t.light.intensity });
    }

    return {
      pivotL,
      pivotR,
      collider,
      opened: false,
      progress: 0,
      open() {
        if (this.opened) return;
        this.opened = true;
        this.collider.enabled = false;
      },
      reset() {
        this.opened = false;
        this.progress = 0;
        this.collider.enabled = true;
        this.pivotL.rotation.y = 0;
        this.pivotR.rotation.y = 0;
      },
    };
  }

  private buildGraveyard(): void {
    const wallMat = () => new THREE.MeshStandardMaterial({ map: stoneTexture(2), color: 0x767068, roughness: 0.98, flatShading: true });
    // 两侧墙
    for (const side of [-1, 1]) {
      const wall = stoneWall(42, 3.2, 0.8);
      wall.material = wallMat();
      wall.position.set(side * 16, 1.6, -132);
      wall.rotation.y = Math.PI / 2;
      this.scene.add(wall);
      this.blockers.push(wall);
      this.addWall(side * 16, -132, 0.9, 42);
    }
    // 后墙（通往血巢的缺口）
    for (const [cx, w] of [[-11.5, 9], [11.5, 9]] as Array<[number, number]>) {
      const wall = stoneWall(w, 3.4, 0.9);
      wall.material = wallMat();
      wall.position.set(cx, 1.7, ARENA_GATE_Z);
      this.scene.add(wall);
      this.blockers.push(wall);
      this.addWall(cx, ARENA_GATE_Z, w, 1);
    }
    // 墓碑群
    for (let i = 0; i < 26; i += 1) {
      const x = -13 + Math.random() * 26;
      const z = -116 - Math.random() * 32;
      if (Math.abs(x) < 3.2) continue;
      const stone = createProp('gravestone.glb') ?? graveStone();
      stone.position.set(x, 0, z);
      stone.rotation.y = Math.random() * 0.6 - 0.3;
      this.scene.add(stone);
      this.blockers.push(stone);
    }
    // 残破石墙装饰（端外用 GLB）
    for (const [x, z, ry] of [[-10, -120, 0.3], [12, -128, -0.4], [-8, -140, 0.5]] as Array<[number, number, number]>) {
      const wall = createProp('ruin_wall.glb');
      if (wall) {
        wall.position.set(x, 0, z);
        wall.rotation.y = ry;
        this.scene.add(wall);
        this.blockers.push(wall);
        this.addWall(x, z, 2, 0.5);
      }
    }
    // 中央祭坛
    const altar = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 0.9, 8), wallMat());
    altar.position.set(0, 0.45, -130);
    this.scene.add(altar);
    this.blockers.push(altar);
    this.addCircle(0, -130, 2.1);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.8, 0.5, 10), standard(0x2a1a1c, { metalness: 0.35, roughness: 0.55 }));
    bowl.position.set(0, 1.05, -130);
    this.scene.add(bowl);
    const flame = flameSprite(2.6, 0xff3a2a);
    flame.position.set(0, 1.6, -130);
    this.scene.add(flame);
    this.campfireFlames.push(flame);
    this.addCircle(0, -130, 1.1);
  }

  private buildArena(): void {
    // 血巢入口拱门（端外用 GLB）
    const arch = createProp('arch.glb');
    if (arch) {
      arch.position.set(0, 0, -168);
      this.scene.add(arch);
      this.blockers.push(arch);
      this.addWall(-1.4, -168, 0.5, 1);
      this.addWall(1.4, -168, 0.5, 1);
    }

    // 环形石柱（端外用 GLB）
    const count = 20;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      if (Math.abs(angle - Math.PI / 2) < 0.32) continue;
      const x = Math.cos(angle) * 24;
      const z = -188 + Math.sin(angle) * 24;
      const pillar = createProp('pillar.glb') ?? (() => {
        const mat = new THREE.MeshStandardMaterial({ map: stoneTexture(1), color: 0x6d6660, roughness: 0.98, flatShading: true });
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.2 + Math.random() * 1.6, 1.6), mat);
        p.position.y = 1.8;
        return p;
      })();
      pillar.position.set(x, 0, z);
      pillar.rotation.y = angle;
      this.scene.add(pillar);
      this.blockers.push(pillar);
      this.addCircle(x, z, 1.1);
    }
    // 血池
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(7.5, 24),
      new THREE.MeshStandardMaterial({ color: 0x4a0a0c, emissive: 0x2a0204, emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.2 }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.03, -188);
    this.scene.add(pool);

    // 巨型骨拱
    for (const side of [-1, 1]) {
      const boneArch = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.72, 9, 6), standard(0x9a8f74));
      boneArch.position.set(side * 5.2, 4.5, -196);
      boneArch.rotation.z = side * 0.3;
      this.scene.add(boneArch);
      this.addCircle(side * 5.2, -196, 0.8);
    }
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 10, 6), standard(0x9a8f74));
    top.position.set(0, 9.1, -196);
    top.rotation.z = Math.PI / 2;
    this.scene.add(top);

    // 血巢
    const nestBase = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.9, 5, 16), standard(0x3a1410));
    nestBase.rotation.x = Math.PI / 2;
    nestBase.position.set(0, 0.5, -188);
    this.scene.add(nestBase);
    for (let i = 0; i < 9; i += 1) {
      const angle = (i / 9) * Math.PI * 2;
      const egg = new THREE.Mesh(new THREE.SphereGeometry(0.48, 8, 6), standard(0x8a1a1c, { emissive: 0x3a0406, emissiveIntensity: 1.6 }));
      egg.position.set(Math.cos(angle) * 4.4, 0.42, -188 + Math.sin(angle) * 4.4);
      egg.scale.set(1, 1.35, 1);
      this.scene.add(egg);
    }
    // 入口两侧枯树
    for (const side of [-1, 1]) {
      const tree = deadTree(1.2);
      tree.position.set(side * 8.5, 0, -154);
      this.scene.add(tree);
      this.blockers.push(tree);
      this.addCircle(side * 8.5, -154, 0.6);
    }
    this.spawnPoints.push({ kind: 'chicken', x: 2.4, z: -182 }, { kind: 'chicken', x: -2.4, z: -182 });
  }

  private buildBounds(): void {
    this.addWall(0, 50, 120, 2);
    this.addWall(0, -212, 120, 2);
    this.addWall(-44, -80, 2, 300);
    this.addWall(44, -80, 2, 300);
  }

  /** 玩家所处的区域。 */
  zoneAt(z: number): 'camp' | 'moor' | 'graveyard' | 'arena' {
    if (z >= CAMP_GATE_Z) return 'camp';
    if (z > MOOR_GATE_Z) return 'moor';
    if (z > ARENA_GATE_Z) return 'graveyard';
    return 'arena';
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    this.campfireFlames.forEach((flame, index) => {
      const flicker = 0.82 + Math.sin(t * (7 + index * 2.3) + index) * 0.14 + Math.sin(t * 17.3) * 0.05;
      flame.scale.setScalar((1.4 + index * 0.45) * flicker);
    });
    this.campfireLight.intensity = 13 + Math.sin(t * 9.1) * 1.6 + Math.sin(t * 21.7) * 0.9;

    for (const torch of this.torches) {
      const flicker = 0.86 + Math.sin(t * 11 + torch.base) * 0.1 + Math.sin(t * 27.7) * 0.05;
      torch.light.intensity = torch.base * flicker;
      torch.flame.scale.setScalar(1.3 * flicker);
    }

    this.clouds.forEach((cloud, index) => {
      cloud.position.x += dt * (1.1 + index * 0.28);
      if (cloud.position.x > 300) cloud.position.x = -300;
    });

    for (const mixer of this.mixers) mixer.update(dt);

    // 静态 NPC 加一点呼吸式摆动，避免像雕塑一样僵住
    if (this.priestNode) {
      this.priestNode.rotation.y = Math.PI * 0.15 + Math.sin(t * 0.55) * 0.07;
    }

    this.bloodLight.intensity = 8 + Math.sin(t * 1.8) * 2.2 + Math.sin(t * 5.3) * 0.8;
    this.bossAuraSprites.forEach((sprite, index) => {
      sprite.material.opacity = 0.12 + Math.abs(Math.sin(t * 0.7 + index)) * 0.14;
      sprite.position.y = 0.7 + Math.sin(t * 0.9 + index * 1.7) * 0.5;
    });

    if (this.gate.opened && this.gate.progress < 1) {
      this.gate.progress = Math.min(1, this.gate.progress + dt * 0.85);
      const ease = 1 - (1 - this.gate.progress) ** 3;
      this.gate.pivotL.rotation.y = -ease * 1.85;
      this.gate.pivotR.rotation.y = ease * 1.85;
    }
  }
}
