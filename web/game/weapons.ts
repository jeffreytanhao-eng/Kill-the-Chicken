import * as THREE from 'three';
import { WEAPONS, type WeaponId } from '../../shared/game-config.js';
import type { Sfx } from './audio.js';
import type { Input } from './input.js';
import { flameSprite, smooth } from './models.js';
import type { Player } from './player.js';
import { createProp } from './props.js';
import type { DamageSink } from './types.js';

export interface WeaponState {
  owned: boolean;
  mag: number;
  reserve: number;
}

export interface FireResult {
  hit: boolean;
  head: boolean;
  killed: boolean;
  point?: THREE.Vector3;
}

export interface FireContext {
  enemies: DamageSink;
  blockers: THREE.Object3D[];
  sfx: Sfx;
}

const WEAPON_ORDER: WeaponId[] = ['knife', 'pistol', 'smg', 'ak'];

function buildKnife(): THREE.Group {
  const group = new THREE.Group();
  const steel = smooth(0xc4cbd1, { metalness: 0.92, roughness: 0.22 });
  const edge = smooth(0xeaf0f4, { metalness: 0.96, roughness: 0.1 });
  const brass = smooth(0x8d6c33, { metalness: 0.72, roughness: 0.34 });
  const wrap = smooth(0x40291a, { roughness: 0.95 });
  const dark = smooth(0x14100e, { roughness: 0.7 });

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 0.062, 1, 3, 1), steel);
  blade.position.set(0, 0.24, 0);
  blade.rotation.z = 0.05;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.037, 0.17, 3), steel);
  tip.position.set(0.014, 0.53, 0);
  tip.rotation.y = Math.PI / 2;
  const sharp = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.42, 0.05), edge);
  sharp.position.set(0.018, 0.24, 0);
  const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.3, 0.02), dark);
  fuller.position.set(-0.016, 0.24, 0);
  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 14), brass);
  guard.rotation.z = Math.PI / 2;
  guard.scale.set(1, 1, 0.55);
  guard.position.set(0, 0.02, 0);
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.14, 6, 12), wrap);
  handle.position.set(0, -0.08, 0);
  for (let i = 0; i < 4; i += 1) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.006, 5, 12), dark);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.02 - i * 0.045;
    group.add(ring);
  }
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 9), brass);
  pommel.position.y = -0.17;
  pommel.scale.y = 0.8;
  group.add(blade, tip, sharp, fuller, guard, handle, pommel);
  return group;
}

function buildPistol(): THREE.Group {
  const group = new THREE.Group();
  const steel = smooth(0x2b2e33, { metalness: 0.78, roughness: 0.34 });
  const dark = smooth(0x141619, { metalness: 0.8, roughness: 0.28 });
  const polymer = smooth(0x1b1c1d, { roughness: 0.68 });
  const accent = smooth(0xe0e6ea, { metalness: 0.9, roughness: 0.16 });
  const dot = smooth(0xff5a2a, { emissive: 0xff3a10, emissiveIntensity: 2.4, roughness: 0.4 });

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.05, 0.2), polymer);
  frame.position.set(0, -0.02, -0.02);
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.055, 0.28), steel);
  slide.position.set(0, 0.028, -0.05);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.28, 12, 1, false, 0, Math.PI), steel);
  top.rotation.set(Math.PI / 2, 0, 0);
  top.position.set(0, 0.056, -0.05);
  top.scale.set(1, 1, 0.42);
  for (let i = 0; i < 5; i += 1) {
    const serration = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.008), dark);
    serration.position.set(0, 0.028, 0.03 + i * 0.016);
    group.add(serration);
  }
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.12, 14), dark);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.028, -0.21);
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.02, 12), smooth(0x050505, { metalness: 0.5, roughness: 0.9 }));
  bore.rotation.x = Math.PI / 2;
  bore.position.set(0, 0.028, -0.27);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.17, 0.085), polymer);
  grip.position.set(0, -0.1, 0.03);
  grip.rotation.x = 0.3;
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.13, 0.06), dark);
  sideL.position.set(-0.029, -0.1, 0.032);
  sideL.rotation.x = 0.3;
  const sideR = sideL.clone();
  sideR.position.x = 0.029;
  const magBase = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.018, 0.09), steel);
  magBase.position.set(0, -0.19, 0.055);
  magBase.rotation.x = 0.3;

  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.007, 6, 16, Math.PI * 1.1), polymer);
  guard.position.set(0, -0.05, -0.045);
  guard.rotation.set(0, Math.PI / 2, -0.4);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.032, 0.012), dark);
  trigger.position.set(0, -0.045, -0.04);
  trigger.rotation.x = 0.2;

  const rearSight = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.012, 0.012), dark);
  rearSight.position.set(0, 0.072, 0.06);
  const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.014, 0.012), accent);
  frontSight.position.set(0, 0.072, -0.17);
  const frontDot = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), dot);
  frontDot.position.set(0, 0.082, -0.172);

  group.add(frame, slide, top, barrel, bore, grip, sideL, sideR, magBase, guard, trigger, rearSight, frontSight, frontDot);
  return group;
}

function buildSmg(): THREE.Group {
  const group = new THREE.Group();
  const steel = smooth(0x24272b, { metalness: 0.8, roughness: 0.32 });
  const dark = smooth(0x121417, { metalness: 0.7, roughness: 0.35 });
  const polymer = smooth(0x1a1c1e, { roughness: 0.7 });
  const accent = smooth(0x9aa2a8, { metalness: 0.85, roughness: 0.28 });

  const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.3, 14), steel);
  receiver.rotation.x = Math.PI / 2;
  receiver.position.set(0, 0.025, -0.08);
  receiver.scale.set(1, 1, 1);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.075, 0.22), polymer);
  body.position.set(0, 0.005, -0.06);

  const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 14), dark);
  shroud.rotation.x = Math.PI / 2;
  shroud.position.set(0, 0.03, -0.32);
  for (let i = 0; i < 5; i += 1) {
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.062, 8), smooth(0x050505));
    hole.rotation.z = Math.PI / 2;
    hole.position.set(0, 0.03, -0.24 - i * 0.04);
    group.add(hole);
  }
  const muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.006, 6, 14), accent);
  muzzle.position.set(0, 0.03, -0.42);

  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.06, 0.14), polymer);
  handguard.position.set(0, -0.03, -0.24);
  const foreGrip = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.08, 5, 10), polymer);
  foreGrip.position.set(0, -0.1, -0.2);
  foreGrip.rotation.x = 0.16;

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.16, 0.07), polymer);
  grip.position.set(0, -0.1, 0.02);
  grip.rotation.x = 0.26;

  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.2, 0.055), steel);
  mag.position.set(0, -0.15, -0.07);
  mag.rotation.x = -0.12;
  const magBase = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.014, 0.06), dark);
  magBase.position.set(0, -0.25, -0.055);

  const stockTube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 10), dark);
  stockTube.rotation.x = Math.PI / 2;
  stockTube.position.set(0, 0.02, 0.16);
  const butt = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.02), polymer);
  butt.position.set(0, 0.01, 0.25);

  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.008, 0.16), dark);
  rail.position.set(0, 0.075, -0.1);
  const rearSight = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.004, 5, 12), accent);
  rearSight.position.set(0, 0.09, 0.02);
  const frontSight = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.004, 5, 12), accent);
  frontSight.position.set(0, 0.088, -0.3);

  const charging = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.02), accent);
  charging.position.set(0.036, 0.055, -0.12);

  group.add(receiver, body, shroud, muzzle, handguard, foreGrip, grip, mag, magBase, stockTube, butt, rail, rearSight, frontSight, charging);
  return group;
}

function buildAk(): THREE.Group {
  const group = new THREE.Group();
  const steel = smooth(0x212429, { metalness: 0.78, roughness: 0.34 });
  const dark = smooth(0x121316, { metalness: 0.72, roughness: 0.36 });
  const wood = smooth(0x6b3f20, { roughness: 0.78 });
  const woodDark = smooth(0x4a2a15, { roughness: 0.82 });
  const accent = smooth(0xa8b0b6, { metalness: 0.88, roughness: 0.24 });

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.1, 0.34), steel);
  receiver.position.set(0, 0.01, -0.1);
  const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.3, 14, 1, false, 0, Math.PI), steel);
  cover.rotation.set(Math.PI / 2, 0, 0);
  cover.position.set(0, 0.06, -0.1);
  cover.scale.set(1.05, 1, 0.6);
  for (let i = 0; i < 3; i += 1) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.006, 0.008), dark);
    rib.position.set(0, 0.092, -0.02 - i * 0.06);
    group.add(rib);
  }

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.32, 14), dark);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.035, -0.42);
  const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.24, 12), steel);
  gasTube.rotation.x = Math.PI / 2;
  gasTube.position.set(0, 0.075, -0.34);
  const frontBlock = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.075, 0.07), steel);
  frontBlock.position.set(0, 0.05, -0.5);
  const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.021, 0.075, 12), dark);
  muzzleBrake.rotation.x = Math.PI / 2;
  muzzleBrake.position.set(0, 0.035, -0.58);
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 10), smooth(0x050505, { metalness: 0.4, roughness: 0.9 }));
  bore.rotation.x = Math.PI / 2;
  bore.position.set(0, 0.035, -0.62);

  const lowerHand = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.07, 0.2), wood);
  lowerHand.position.set(0, 0.005, -0.29);
  const upperHand = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.05, 0.18), wood);
  upperHand.position.set(0, 0.062, -0.29);
  const woodGrain = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.008, 0.19), woodDark);
  woodGrain.position.set(0, 0.042, -0.29);

  const mag = new THREE.Group();
  for (let i = 0; i < 4; i += 1) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.06, 0.075), steel);
    seg.position.set(0, -i * 0.055, i * 0.022);
    seg.rotation.x = -0.28 * i * 0.5;
    mag.add(seg);
  }
  mag.position.set(0, -0.1, -0.11);
  mag.rotation.x = 0.16;

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.17, 0.072), woodDark);
  grip.position.set(0, -0.1, 0.045);
  grip.rotation.x = 0.3;
  const gripBand = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.005, 5, 12), steel);
  gripBand.rotation.set(Math.PI / 2, 0.3, 0);
  gripBand.position.set(0, -0.1, 0.045);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.105, 0.22), wood);
  stock.position.set(0, -0.005, 0.24);
  stock.rotation.x = -0.05;
  const stockPad = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.11, 0.022), dark);
  stockPad.position.set(0, -0.012, 0.355);
  const sling = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 5, 12), accent);
  sling.position.set(0, -0.075, 0.2);

  const rearSight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.014, 0.02), dark);
  rearSight.position.set(0, 0.088, -0.02);
  const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.02, 0.016), accent);
  frontSight.position.set(0, 0.095, -0.46);

  group.add(receiver, cover, barrel, gasTube, frontBlock, muzzleBrake, bore, lowerHand, upperHand, woodGrain, mag, grip, gripBand, stock, stockPad, sling, rearSight, frontSight);
  return group;
}

const BUILDERS: Record<WeaponId, () => THREE.Group> = {
  knife: buildKnife,
  pistol: buildPistol,
  smg: buildSmg,
  ak: buildAk,
};

const REST_POSE: Record<WeaponId, { pos: THREE.Vector3; rot: THREE.Euler }> = {
  knife: { pos: new THREE.Vector3(0.4, -0.36, -0.82), rot: new THREE.Euler(-0.3, -0.55, -1.15) },
  pistol: { pos: new THREE.Vector3(0.3, -0.32, -0.88), rot: new THREE.Euler(0.02, 0.07, 0) },
  smg: { pos: new THREE.Vector3(0.28, -0.31, -0.92), rot: new THREE.Euler(0.02, 0.06, 0) },
  ak: { pos: new THREE.Vector3(0.28, -0.32, -0.95), rot: new THREE.Euler(0.02, 0.06, 0) },
};

/** 外部 GLB 武器的手持位置（规范化后枪口朝 -Z，握把在原点，均为真实尺寸）。 */
const GLB_POSE: Record<WeaponId, { pos: THREE.Vector3; rot: THREE.Euler; scale: number }> = {
  knife: { pos: new THREE.Vector3(0.26, -0.26, -0.4), rot: new THREE.Euler(-0.05, 0.25, -0.4), scale: 1 },
  pistol: { pos: new THREE.Vector3(0.2, -0.24, -0.4), rot: new THREE.Euler(0, 0, 0), scale: 1 },
  // 这把冲锋枪源模型枪口朝 +Z，整体转 180° 才是正确朝向；转后枪身向镜头方向延伸，稍微前移避免穿插
  smg: { pos: new THREE.Vector3(0.19, -0.27, -0.58), rot: new THREE.Euler(0, Math.PI, 0), scale: 1 },
  ak: { pos: new THREE.Vector3(0.19, -0.3, -0.52), rot: new THREE.Euler(0, 0, 0), scale: 1 },
};

const WEAPON_GLB: Record<WeaponId, string> = {
  knife: 'knife.glb',
  pistol: 'pistol.glb',
  smg: 'smg.glb',
  ak: 'ak.glb',
};

/** 武器系统：枪械命中用射线 + 后坐力模型，近战用扇区判定。 */
export class Arsenal {
  readonly states: Record<WeaponId, WeaponState> = {
    knife: { owned: true, mag: 0, reserve: 0 },
    pistol: { owned: true, mag: 20, reserve: 60 },
    smg: { owned: false, mag: 0, reserve: 0 },
    ak: { owned: false, mag: 0, reserve: 0 },
  };
  current: WeaponId = 'knife';
  lastGun: WeaponId = 'pistol';

  private cooldown = 0;
  private reloadTimer = 0;
  private switchTimer = 0;
  private spreadAccum = 0;
  private kick = 0;
  private flashTimer = 0;
  private swayX = 0;
  private swayY = 0;
  private prevMouseDown = false;
  private readonly viewScene = new THREE.Scene();
  private readonly viewCamera = new THREE.PerspectiveCamera(58, 1, 0.01, 12);
  private readonly holder = new THREE.Group();
  private readonly models: Partial<Record<WeaponId, THREE.Group>> = {};
  private readonly glbModels = new Set<WeaponId>();
  private readonly flash: THREE.Sprite;
  private readonly raycaster = new THREE.Raycaster();
  private readonly origin = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.viewScene.add(new THREE.AmbientLight(0xffe0c0, 1.6));
    const key = new THREE.DirectionalLight(0xffd9b0, 2.4);
    key.position.set(0.6, 1.2, 1.4);
    this.viewScene.add(key);
    const rim = new THREE.DirectionalLight(0x6a86c8, 1.1);
    rim.position.set(-1.2, 0.4, -0.6);
    this.viewScene.add(rim);
    this.viewScene.add(this.holder);
    this.holder.scale.setScalar(1.35);
    this.flash = flameSprite(0.22, 0xffd08a);
    this.flash.visible = false;
    this.holder.add(this.flash);
    this.setWeapon(this.current, true);
  }

  private ensureModel(id: WeaponId): THREE.Group {
    let model = this.models[id];
    if (!model) {
      // 优先用外部 GLB 模型，没有再退回程序化
      const glb = createProp(WEAPON_GLB[id]);
      if (glb) {
        const wrapper = new THREE.Group();
        const pose = GLB_POSE[id];
        glb.scale.setScalar(pose.scale);
        glb.rotation.copy(pose.rot);
        wrapper.add(glb);
        wrapper.position.copy(pose.pos);
        this.models[id] = wrapper;
        this.glbModels.add(id);
        this.holder.add(wrapper);
        return wrapper;
      }
      model = BUILDERS[id]();
      const pose = REST_POSE[id];
      model.position.copy(pose.pos);
      model.rotation.copy(pose.rot);
      this.models[id] = model;
      this.holder.add(model);
    }
    return model;
  }

  /** 返回当前武器应该用的 rest pose（GLB 和程序化用不同的坐标系）。 */
  private poseFor(id: WeaponId): { pos: THREE.Vector3; rot: THREE.Euler } {
    return this.glbModels.has(id) ? GLB_POSE[id] : REST_POSE[id];
  }

  private hideAll(): void {
    for (const id of WEAPON_ORDER) {
      const model = this.models[id];
      if (model) model.visible = false;
    }
  }

  get config() {
    return WEAPONS[this.current];
  }

  get state(): WeaponState {
    return this.states[this.current];
  }

  hasWeapon(id: WeaponId): boolean {
    return this.states[id].owned;
  }

  isReloading(): boolean {
    return this.reloadTimer > 0;
  }

  select(id: WeaponId): boolean {
    if (!this.states[id].owned) return false;
    if (id === this.current || this.switchTimer > 0) return false;
    this.setWeapon(id, false);
    return true;
  }

  private setWeapon(id: WeaponId, immediate: boolean): void {
    this.hideAll();
    this.current = id;
    this.ensureModel(id).visible = true;
    this.reloadTimer = 0;
    this.spreadAccum = 0;
    this.flash.visible = false;
    if (WEAPONS[id].kind === 'gun') this.lastGun = id;
    this.switchTimer = immediate ? 0 : 0.32;
    const pose = this.poseFor(id);
    this.holder.position.set(0, -0.5 * (immediate ? 0 : 1), 0);
    this.holder.rotation.set(-0.6 * (immediate ? 0 : 1), 0, 0);
    this.ensureModel(id).position.copy(pose.pos);
  }

  /** 切换到手枪（匕首状态下按 2 的兜底）。 */
  selectGunOrKnife(): void {
    if (this.current === 'knife') this.select(this.lastGun);
    else this.select('knife');
  }

  giveAmmo(id: WeaponId, count: number): void {
    const state = this.states[id];
    const max = WEAPONS[id].reserveMax;
    state.reserve = Math.min(max, state.reserve + count);
    if (state.mag === 0 && state.reserve > 0) this.fillMagazine(id);
  }

  unlock(id: WeaponId): void {
    const state = this.states[id];
    if (state.owned) return;
    state.owned = true;
    state.mag = WEAPONS[id].magazine;
    state.reserve = Math.round(WEAPONS[id].reserveMax * 0.5);
  }

  /** 回营地补给：每个已持有枪械至少有一个弹匣的备弹。 */
  campResupply(): void {
    for (const id of WEAPON_ORDER) {
      const state = this.states[id];
      const config = WEAPONS[id];
      if (!state.owned || config.kind !== 'gun') continue;
      state.reserve = Math.max(state.reserve, config.magazine);
      if (state.mag <= 0) this.fillMagazine(id);
    }
  }

  private fillMagazine(id: WeaponId): void {
    const config = WEAPONS[id];
    const state = this.states[id];
    const need = config.magazine - state.mag;
    const take = Math.min(need, state.reserve);
    state.mag += take;
    state.reserve -= take;
  }

  startReload(): void {
    const config = this.config;
    if (config.kind !== 'gun') return;
    const state = this.state;
    if (this.reloadTimer > 0 || state.mag >= config.magazine || state.reserve <= 0) return;
    this.reloadTimer = config.reload;
  }

  update(dt: number, player: Player, input: Input, context: FireContext, mouse: { dx: number; dy: number }): FireResult | null {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.switchTimer = Math.max(0, this.switchTimer - dt);
    this.spreadAccum = Math.max(0, this.spreadAccum - dt * 0.055);
    this.kick = Math.max(0, this.kick - dt * 5.5);
    this.flashTimer = Math.max(0, this.flashTimer - dt);
    this.flash.visible = this.flashTimer > 0;
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloadTimer = 0;
        this.fillMagazine(this.current);
      }
    }

    this.swayX = THREE.MathUtils.clamp(this.swayX + mouse.dx * 0.0012, -0.06, 0.06);
    this.swayY = THREE.MathUtils.clamp(this.swayY + mouse.dy * 0.0012, -0.05, 0.05);
    this.swayX *= 1 - Math.min(1, dt * 6);
    this.swayY *= 1 - Math.min(1, dt * 6);

    this.animateView(dt, player);

    const config = this.config;
    const held = input.isMouseDown(0) && player.alive;
    const wantsFire = held && (config.auto || !this.prevMouseDown);
    this.prevMouseDown = held;
    if (!wantsFire) return null;
    return this.fire(player, context);
  }

  private animateView(dt: number, player: Player): void {
    const pose = this.poseFor(this.current);
    const model = this.ensureModel(this.current);
    const bobX = Math.sin(player.speedFactor * 0.0 + performance.now() * 0.004) * 0.006 * player.speedFactor;
    const bobY = Math.cos(performance.now() * 0.007) * 0.005 * player.speedFactor;
    const reloadDip = this.reloadTimer > 0 ? Math.min(1, Math.sin((1 - this.reloadTimer / Math.max(0.2, this.config.reload)) * Math.PI)) : 0;
    this.holder.position.set(bobX + this.swayX * 0.5, bobY - this.swayY * 0.5 - reloadDip * 0.14, this.kick * 0.06);
    this.holder.rotation.set(-this.kick * 0.32 - reloadDip * 0.5, this.swayX * 0.6, reloadDip * 0.2);
    const drawOffset = this.switchTimer > 0 ? this.switchTimer / 0.32 : 0;
    this.holder.position.y -= drawOffset * 0.22;
    model.position.set(
      pose.pos.x + Math.sin(this.kick * 9) * 0.004,
      pose.pos.y - reloadDip * 0.03,
      pose.pos.z,
    );
    void dt;
    void player;
  }

  private fire(player: Player, context: FireContext): FireResult | null {
    if (!player.alive || this.switchTimer > 0 || this.cooldown > 0 || this.reloadTimer > 0) return null;
    const config = this.config;
    const state = this.state;

    if (config.kind === 'melee') {
      this.cooldown = config.rate;
      this.kick = 1;
      context.sfx.knife();
      const origin = player.eyePosition;
      const direction = player.forwardVector(this.direction);
      const hit = context.enemies.melee(origin, direction, config.range, Math.cos(0.85));
      if (!hit) return { hit: false, head: false, killed: false };
      const killed = context.enemies.damage(hit.id, config.damage, hit.head);
      context.sfx.hit(hit.head);
      return { hit: true, head: hit.head, killed, point: hit.point };
    }

    if (state.mag <= 0) {
      context.sfx.deny();
      this.cooldown = 0.28;
      if (state.reserve > 0) this.startReload();
      return null;
    }

    state.mag -= 1;
    this.cooldown = config.rate;
    this.kick = 1;
    this.flashTimer = 0.05;
    const flashPose = this.poseFor(this.current);
    this.flash.position.set(flashPose.pos.x + 0.01, flashPose.pos.y + 0.06, flashPose.pos.z - (this.glbModels.has(this.current) ? 0.5 : 0.55));
    this.flash.scale.setScalar(0.18 + Math.random() * 0.1);

    const spread = config.spread + this.spreadAccum + player.speedFactor * 0.014;
    this.spreadAccum = Math.min(0.09, this.spreadAccum + config.spreadPerShot);

    this.origin.copy(player.eyePosition);
    this.direction.copy(player.forwardVector());
    this.right.crossVectors(this.direction, this.worldUp).normalize();
    this.up.crossVectors(this.right, this.direction).normalize();
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * spread;
    this.direction
      .addScaledVector(this.right, Math.cos(angle) * radius)
      .addScaledVector(this.up, Math.sin(angle) * radius)
      .normalize();

    this.raycaster.set(this.origin, this.direction);
    this.raycaster.far = config.range;
    const wallHits = this.raycaster.intersectObjects(context.blockers, true);
    const wallDistance = wallHits.length > 0 ? wallHits[0].distance : Number.POSITIVE_INFINITY;

    const enemyHit = context.enemies.raycast(this.origin, this.direction, Math.min(config.range, wallDistance));
    player.addRecoil(
      config.recoilPitch * (0.75 + Math.random() * 0.5),
      (Math.random() - 0.5) * config.recoilYaw * 2,
    );
    context.sfx.shot(this.current as 'pistol' | 'smg' | 'ak');

    if (!enemyHit) return { hit: false, head: false, killed: false };
    const damage = config.damage * (enemyHit.head ? config.headshot : 1);
    const killed = context.enemies.damage(enemyHit.id, damage, enemyHit.head);
    context.sfx.hit(enemyHit.head);
    return { hit: true, head: enemyHit.head, killed, point: enemyHit.point };
  }

  render(renderer: THREE.WebGLRenderer, aspect: number): void {
    this.viewCamera.aspect = aspect;
    this.viewCamera.updateProjectionMatrix();
    renderer.clearDepth();
    renderer.render(this.viewScene, this.viewCamera);
  }

  resetLoadout(): void {
    this.states.pistol = { owned: true, mag: 20, reserve: 60 };
    this.states.smg = { owned: false, mag: 0, reserve: 0 };
    this.states.ak = { owned: false, mag: 0, reserve: 0 };
    this.states.knife = { owned: true, mag: 0, reserve: 0 };
    this.setWeapon('knife', true);
  }

  serialize(): Record<WeaponId, WeaponState> {
    return {
      knife: { ...this.states.knife },
      pistol: { ...this.states.pistol },
      smg: { ...this.states.smg },
      ak: { ...this.states.ak },
    };
  }

  restore(saved: Partial<Record<WeaponId, WeaponState>> | null): void {
    if (!saved) return;
    for (const id of WEAPON_ORDER) {
      const entry = saved[id];
      if (!entry) continue;
      this.states[id] = {
        owned: Boolean(entry.owned),
        mag: Math.max(0, Math.min(WEAPONS[id].magazine, entry.mag ?? 0)),
        reserve: Math.max(0, Math.min(WEAPONS[id].reserveMax, entry.reserve ?? 0)),
      };
    }
    this.states.knife.owned = true;
    this.states.pistol.owned = true;
    const next = this.states[this.lastGun]?.owned ? this.lastGun : 'knife';
    this.setWeapon(next, true);
  }
}
