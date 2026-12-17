import * as THREE from 'three';
import { ENEMIES, type EnemyConfig, type EnemyKind } from '../../shared/game-config.js';
import type { Sfx } from './audio.js';
import { createActor, createBossActor } from './actors.js';
import { archerModel, bossModel, chickenModel, fallenModel, standard, type BossModel, type CharacterModel } from './models.js';
import type { Player } from './player.js';
import type { DamageSink, EnemyHit } from './types.js';

type AiState = 'idle' | 'chase' | 'windup' | 'attack' | 'dead' | 'charge' | 'volley' | 'summon' | 'recover';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  config: EnemyConfig;
  model: CharacterModel;
  group: THREE.Group;
  position: THREE.Vector3;
  hp: number;
  maxHp: number;
  alive: boolean;
  state: AiState;
  attackCd: number;
  windup: number;
  flash: number;
  dying: number;
  homeX: number;
  homeZ: number;
  phase: 1 | 2;
  actionTimer: number;
  chargeDir: THREE.Vector3;
  hitCooldown: number;
  bob: number;
  clip: string;
}

interface Projectile {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  damage: number;
  life: number;
  boss: boolean;
}

export interface EnemyHooks {
  onPlayerDamage(amount: number, died: boolean): void;
  onBossEngaged(): void;
}

const ARENA_CENTER = new THREE.Vector3(0, 0, -188);
const ARENA_RADIUS = 22;

/** 敌人与 Boss：巡逻 → 索敌 → 追击 → 攻击 的轻量状态机。 */
export class EnemyManager implements DamageSink {
  readonly group = new THREE.Group();
  readonly enemies: Enemy[] = [];
  boss: Enemy | null = null;
  kills = 0;
  private readonly projectiles: Projectile[] = [];
  private nextId = 1;
  private readonly temp = new THREE.Vector3();
  private readonly temp2 = new THREE.Vector3();
  private readonly temp3 = new THREE.Vector3();
  private readonly sfx: Sfx;

  constructor(scene: THREE.Scene, sfx: Sfx) {
    this.sfx = sfx;
    scene.add(this.group);
  }

  private makeEnemy(kind: EnemyKind, x: number, z: number): Enemy {
    const config = ENEMIES[kind];
    let model: CharacterModel;
    if (kind === 'fallen') model = createActor('brute') ?? createActor('warrior') ?? fallenModel();
    else if (kind === 'archer') model = createActor('shooter') ?? createActor('rogue') ?? archerModel();
    else if (kind === 'chicken') model = createActor('rooster') ?? chickenModel();
    else model = createBossActor() ?? bossModel();
    const group = new THREE.Group();
    group.add(model.group);
    group.position.set(x, 0, z);
    group.rotation.y = Math.random() * Math.PI * 2;
    this.group.add(group);
    const enemy: Enemy = {
      id: this.nextId += 1,
      kind,
      config,
      model,
      group,
      position: new THREE.Vector3(x, 0, z),
      hp: config.hp,
      maxHp: config.hp,
      alive: true,
      state: 'idle',
      attackCd: 1 + Math.random(),
      windup: 0,
      flash: 0,
      dying: 0,
      homeX: x,
      homeZ: z,
      phase: 1,
      actionTimer: 0,
      chargeDir: new THREE.Vector3(),
      hitCooldown: 0,
      bob: Math.random() * 10,
      clip: '',
    };
    return enemy;
  }

  spawnMobs(points: Array<{ kind: EnemyKind; x: number; z: number }>): void {
    for (const point of points) {
      const enemy = this.makeEnemy(point.kind, point.x, point.z);
      this.enemies.push(enemy);
    }
  }

  spawnBoss(x: number, z: number): Enemy {
    const enemy = this.makeEnemy('boss', x, z);
    enemy.maxHp = enemy.config.hp;
    this.enemies.push(enemy);
    this.boss = enemy;
    return enemy;
  }

  spawnChicken(x: number, z: number): void {
    const enemy = this.makeEnemy('chicken', x, z);
    enemy.state = 'chase';
    this.enemies.push(enemy);
  }

  aliveMobs(): number {
    return this.enemies.filter(enemy => enemy.alive && (enemy.kind === 'fallen' || enemy.kind === 'archer')).length;
  }

  aliveBoss(): boolean {
    return Boolean(this.boss && this.boss.alive);
  }

  update(dt: number, player: Player, hooks: EnemyHooks): void {
    const eye = player.eyePosition;
    for (const enemy of this.enemies) {
      if (!enemy.alive) {
        this.updateDying(enemy, dt);
        this.syncAnimation(enemy, dt);
        continue;
      }
      enemy.flash = Math.max(0, enemy.flash - dt);
      enemy.hitCooldown = Math.max(0, enemy.hitCooldown - dt);
      if (enemy.kind === 'boss') {
        this.updateBoss(enemy, dt, player, eye, hooks);
        this.syncAnimation(enemy, dt);
        continue;
      }
      this.updateMob(enemy, dt, player, eye, hooks);
      this.applyFlash(enemy);
      this.syncAnimation(enemy, dt);
    }

    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const projectile = this.projectiles[i];
      projectile.life -= dt;
      projectile.mesh.position.addScaledVector(projectile.velocity, dt);
      if (projectile.life <= 0) {
        this.group.remove(projectile.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }
      const bodyCenter = this.temp.set(player.position.x, player.position.y + 1.1, player.position.z);
      if (projectile.mesh.position.distanceTo(bodyCenter) < 0.62) {
        if (player.hurtTimer <= 0) {
          const died = player.damage(projectile.damage);
          hooks.onPlayerDamage(projectile.damage, died);
          this.sfx.playerHurt();
        }
        this.group.remove(projectile.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = this.enemies[i];
      if (!enemy.alive && enemy.dying <= 0) {
        this.group.remove(enemy.group);
        this.enemies.splice(i, 1);
      }
    }
  }

  private updateDying(enemy: Enemy, dt: number): void {
    if (enemy.dying <= 0) return;
    enemy.dying = Math.max(0, enemy.dying - dt);
    const progress = 1 - enemy.dying / 1.4;
    if (!enemy.model.mixer || !enemy.model.clipMap?.death) enemy.group.rotation.z = Math.min(1.45, progress * 1.6);
    if (enemy.kind !== 'boss') enemy.group.position.y = -progress * 0.35;
    this.applyFlash(enemy);
  }

  /** 骨骼动画角色按 AI 状态切换动作；程序化模型走 limbs 摆动。 */
  private syncAnimation(enemy: Enemy, dt: number): void {
    const model = enemy.model;
    if (!model.mixer || !model.play) return;
    model.mixer.update(dt);
    const map = model.clipMap;
    if (!map) return;
    if (!enemy.alive) {
      const death = map.death;
      if (death && enemy.clip !== death) {
        enemy.clip = death;
        model.play(death, { once: true, fade: 0.12 });
      }
      return;
    }
    const moving = enemy.state === 'chase' || enemy.state === 'charge';
    const attacking = enemy.state === 'windup' || enemy.state === 'attack' || enemy.state === 'volley';
    const want = attacking ? map.attack || map.idle : moving ? map.move : map.idle;
    if (!want || want === enemy.clip) return;
    enemy.clip = want;
    model.play(want, { once: attacking && Boolean(map.attack), fade: 0.16 });
  }

  private applyFlash(enemy: Enemy): void {
    const intensity = enemy.flash * 9;
    for (const material of enemy.model.materials) {
      material.emissive.setRGB(intensity, intensity * 0.35, intensity * 0.2);
    }
    if (enemy.kind === 'boss' && enemy.model.materials.length > 0) {
      const bossModelRef = enemy.model as BossModel;
      bossModelRef.aura.material.opacity = (enemy.phase === 2 ? 0.34 : 0.18) + Math.sin(performance.now() * 0.003) * 0.06;
    }
  }

  private updateMob(enemy: Enemy, dt: number, player: Player, eye: THREE.Vector3, hooks: EnemyHooks): void {
    const config = enemy.config;
    if (!player.alive) {
      enemy.state = 'idle';
      return;
    }
    const toPlayer = this.temp.copy(player.position).sub(enemy.position);
    toPlayer.y = 0;
    const distance = toPlayer.length();
    const direction = toPlayer.normalize();

    if (enemy.state === 'idle' && distance < config.aggro) enemy.state = 'chase';
    if (enemy.state === 'idle') return;

    enemy.group.rotation.y = Math.atan2(direction.x, direction.z);
    const isRanged = enemy.kind === 'archer';
    const desired = isRanged ? 14 : config.attackRange * 0.75;
    const speed = config.speed;

    if (enemy.state === 'chase') {
      if (distance > desired) {
        const move = Math.min(speed * dt, distance - desired + 0.02);
        enemy.position.addScaledVector(direction, move);
        enemy.bob += dt * (6 + speed);
        this.animateWalk(enemy, dt, 1);
      } else if (!isRanged && distance < config.attackRange + 0.6) {
        enemy.state = 'windup';
        enemy.windup = 0.34;
      }
      if (isRanged && distance < config.attackRange && enemy.attackCd <= 0) {
        enemy.state = 'windup';
        enemy.windup = 0.5;
      }
      if (isRanged && distance < 7) {
        // 弓手被贴脸时后退
        enemy.position.addScaledVector(direction, -speed * dt * 0.8);
      }
    } else if (enemy.state === 'windup') {
      enemy.windup -= dt;
      this.animateWalk(enemy, dt, 0.2);
      if (enemy.windup <= 0) {
        enemy.state = 'attack';
        enemy.attackCd = config.attackCd;
        if (isRanged) this.spawnArrow(enemy, eye);
        else if (distance < config.attackRange + 1.1) {
          const died = player.damage(config.damage);
          hooks.onPlayerDamage(config.damage, died);
          this.sfx.playerHurt();
        } else {
          this.sfx.knife();
        }
        enemy.state = 'chase';
      }
    }

    enemy.attackCd = Math.max(0, enemy.attackCd - dt);
    this.clampZone(enemy);
    enemy.group.position.copy(enemy.position);
    enemy.model.group.position.y = Math.abs(Math.sin(enemy.bob)) * 0.04;
  }

  private animateWalk(enemy: Enemy, dt: number, amount: number): void {
    const limbs = enemy.model.limbs;
    const swing = Math.sin(enemy.bob * 3) * 0.6 * amount;
    limbs.forEach((limb, index) => {
      limb.rotation.x = swing * (index % 2 === 0 ? 1 : -1);
    });
    void dt;
  }

  private clampZone(enemy: Enemy): void {
    if (enemy.kind === 'chicken') {
      enemy.position.x = THREE.MathUtils.clamp(enemy.position.x, -30, 30);
      enemy.position.z = THREE.MathUtils.clamp(enemy.position.z, -210, 4);
      return;
    }
    enemy.position.x = THREE.MathUtils.clamp(enemy.position.x, -34, 34);
    enemy.position.z = THREE.MathUtils.clamp(enemy.position.z, -148, -4);
    const leash = 34;
    const dx = enemy.position.x - enemy.homeX;
    const dz = enemy.position.z - enemy.homeZ;
    if (Math.hypot(dx, dz) > leash) {
      enemy.position.x = enemy.homeX + (dx / Math.hypot(dx, dz)) * leash;
      enemy.position.z = enemy.homeZ + (dz / Math.hypot(dx, dz)) * leash;
    }
  }

  private spawnArrow(enemy: Enemy, eye: THREE.Vector3): void {
    const origin = enemy.position.clone().add(new THREE.Vector3(0, 1.25, 0));
    const direction = eye.clone().sub(origin).normalize();
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5),
      standard(0xd9c9a8, { emissive: 0x662020, emissiveIntensity: 0.6 }),
    );
    mesh.position.copy(origin);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    this.group.add(mesh);
    this.projectiles.push({
      mesh,
      velocity: direction.multiplyScalar(26),
      damage: enemy.config.damage,
      life: 4,
      boss: false,
    });
    this.sfx.shot('pistol');
  }

  private spawnBloodBolt(origin: THREE.Vector3, direction: THREE.Vector3): void {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 6),
      standard(0xff2a1a, { emissive: 0xff1a08, emissiveIntensity: 2.4 }),
    );
    mesh.position.copy(origin);
    this.group.add(mesh);
    this.projectiles.push({
      mesh,
      velocity: direction.clone().normalize().multiplyScalar(20),
      damage: 14,
      life: 5,
      boss: true,
    });
  }

  private updateBoss(enemy: Enemy, dt: number, player: Player, eye: THREE.Vector3, hooks: EnemyHooks): void {
    const model = enemy.model as BossModel;
    enemy.bob += dt * 2;
    const toPlayer = this.temp.copy(player.position).sub(enemy.position);
    toPlayer.y = 0;
    const distance = toPlayer.length();
    const direction = toPlayer.normalize();
    const phaseSpeed = enemy.phase === 2 ? 1.28 : 1;

    enemy.group.rotation.y = Math.atan2(direction.x, direction.z);
    if (model.wings.length > 1) {
      model.wings[0].rotation.z = 0.24 + Math.sin(enemy.bob * 3) * 0.12;
      model.wings[1].rotation.z = -0.24 - Math.sin(enemy.bob * 3) * 0.12;
    } else {
      model.group.position.y = Math.sin(enemy.bob * 2) * 0.12;
    }
    model.group.position.y = Math.sin(enemy.bob * 2) * 0.06;
    model.aura.material.opacity = (enemy.phase === 2 ? 0.32 : 0.18) + Math.sin(performance.now() * 0.002) * 0.05;
    if (model.glow) model.glow.intensity = enemy.phase === 2 ? 16 : 11;

    if (!player.alive) {
      enemy.state = 'idle';
      enemy.group.position.copy(enemy.position);
      return;
    }

    if (enemy.state === 'idle' && distance < 34) {
      enemy.state = 'chase';
      hooks.onBossEngaged();
      this.sfx.roar();
    }
    if (enemy.state === 'idle') return;

    enemy.actionTimer -= dt;
    enemy.hitCooldown = Math.max(0, enemy.hitCooldown - dt);

    if (enemy.state === 'charge') {
      const step = 19 * dt;
      enemy.position.addScaledVector(enemy.chargeDir, step);
      if (distance < 3.4 && enemy.hitCooldown <= 0) {
        enemy.hitCooldown = 1.2;
        const died = player.damage(enemy.config.damage);
        hooks.onPlayerDamage(enemy.config.damage, died);
        this.sfx.playerHurt();
      }
      if (enemy.actionTimer <= 0 || distance < 1.6) {
        enemy.state = 'recover';
        enemy.actionTimer = 0.9 / phaseSpeed;
      }
    } else if (enemy.state === 'windup') {
      if (enemy.actionTimer <= 0) {
        enemy.state = 'charge';
        enemy.actionTimer = 0.55;
        enemy.chargeDir.copy(direction);
        this.sfx.knife();
      }
    } else if (enemy.state === 'volley') {
      if (enemy.actionTimer <= 0) {
        const origin = enemy.position.clone().add(new THREE.Vector3(0, 3.2, 0));
        for (let i = -1; i <= 1; i += 1) {
          const dir = eye.clone().sub(origin).normalize();
          dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.16);
          this.spawnBloodBolt(origin, dir);
        }
        this.sfx.shot('ak');
        enemy.state = 'recover';
        enemy.actionTimer = 0.7 / phaseSpeed;
      }
    } else if (enemy.state === 'summon') {
      if (enemy.actionTimer <= 0) {
        const count = enemy.phase === 2 ? 4 : 3;
        for (let i = 0; i < count; i += 1) {
          const angle = Math.random() * Math.PI * 2;
          this.spawnChicken(enemy.position.x + Math.cos(angle) * 3.2, enemy.position.z + Math.sin(angle) * 3.2);
        }
        this.sfx.roar();
        enemy.state = 'recover';
        enemy.actionTimer = 1 / phaseSpeed;
      }
    } else if (enemy.state === 'recover') {
      if (enemy.actionTimer <= 0) enemy.state = 'chase';
    } else {
      // chase：走向玩家并挑选下一个动作
      if (distance > 4.6) {
        enemy.position.addScaledVector(direction, enemy.config.speed * phaseSpeed * dt);
        if (distance < 8 && enemy.actionTimer <= 0) {
          enemy.state = 'windup';
          enemy.actionTimer = 0.7 / phaseSpeed;
        }
      }
      if (enemy.actionTimer <= 0) {
        if (distance > 9 && Math.random() > 0.45) {
          enemy.state = 'volley';
          enemy.actionTimer = 0.55 / phaseSpeed;
        } else if (Math.random() > 0.62) {
          enemy.state = 'summon';
          enemy.actionTimer = 0.45;
        } else {
          enemy.state = 'windup';
          enemy.actionTimer = 0.7 / phaseSpeed;
        }
      }
      if (distance < 4.8 && enemy.hitCooldown <= 0) {
        enemy.hitCooldown = 1.3;
        const damage = enemy.config.damage * 0.75;
        const died = player.damage(damage);
        hooks.onPlayerDamage(damage, died);
        this.sfx.playerHurt();
      }
    }

    // 限制在血巢场地内
    const dx = enemy.position.x - ARENA_CENTER.x;
    const dz = enemy.position.z - ARENA_CENTER.z;
    const radial = Math.hypot(dx, dz);
    if (radial > ARENA_RADIUS) {
      enemy.position.x = ARENA_CENTER.x + (dx / radial) * ARENA_RADIUS;
      enemy.position.z = ARENA_CENTER.z + (dz / radial) * ARENA_RADIUS;
    }
    enemy.group.position.copy(enemy.position);
    this.applyFlash(enemy);
  }

  raycast(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number): EnemyHit | null {
    let best: EnemyHit | null = null;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const bodyCenter = this.temp.set(enemy.position.x, enemy.position.y + enemy.config.radius + 0.45, enemy.position.z);
      const headCenter = this.temp2.set(enemy.position.x, enemy.position.y + enemy.config.headY, enemy.position.z);
      const bodyHit = this.raySphere(origin, direction, bodyCenter, enemy.config.radius);
      const headRadius = Math.max(0.2, Math.min(0.45, enemy.config.radius * 0.42));
      const headHit = this.raySphere(origin, direction, headCenter, headRadius);
      if (headHit !== null && headHit <= maxDistance) {
        if (!best || headHit < best.distance) {
          best = { id: enemy.id, distance: headHit, head: true, point: origin.clone().addScaledVector(direction, headHit) };
        }
      }
      if (bodyHit !== null && bodyHit <= maxDistance) {
        if (!best || bodyHit < best.distance) {
          best = { id: enemy.id, distance: bodyHit, head: false, point: origin.clone().addScaledVector(direction, bodyHit) };
        }
      }
    }
    return best;
  }

  private raySphere(origin: THREE.Vector3, direction: THREE.Vector3, center: THREE.Vector3, radius: number): number | null {
    const toCenter = this.temp3.copy(center).sub(origin);
    const t = toCenter.dot(direction);
    if (t < 0) return null;
    const closest = toCenter.copy(direction).multiplyScalar(t).add(origin);
    const distSq = closest.distanceToSquared(center);
    if (distSq > radius * radius) return null;
    return Math.max(0, t - Math.sqrt(radius * radius - distSq));
  }

  melee(origin: THREE.Vector3, direction: THREE.Vector3, range: number, cosHalfAngle: number): EnemyHit | null {
    let best: EnemyHit | null = null;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const toEnemy = this.temp.set(enemy.position.x - origin.x, 0, enemy.position.z - origin.z);
      const distance = toEnemy.length();
      if (distance > range + enemy.config.radius) continue;
      toEnemy.normalize();
      const flat = this.temp2.set(direction.x, 0, direction.z).normalize();
      if (flat.dot(toEnemy) < cosHalfAngle) continue;
      if (!best || distance < best.distance) {
        best = {
          id: enemy.id,
          distance,
          head: false,
          point: new THREE.Vector3(enemy.position.x, 1.1, enemy.position.z),
        };
      }
    }
    return best;
  }

  damage(id: number, amount: number, head: boolean): boolean {
    const enemy = this.enemies.find(item => item.id === id);
    if (!enemy || !enemy.alive) return false;
    enemy.hp -= amount;
    enemy.flash = 0.12;
    if (enemy.state === 'idle' && enemy.kind !== 'boss') enemy.state = 'chase';
    if (enemy.kind === 'boss' && enemy.phase === 1 && enemy.hp <= enemy.maxHp * 0.5) {
      enemy.phase = 2;
      this.bossPhaseHook?.(2);
      this.sfx.roar();
    }
    if (enemy.hp <= 0) {
      this.kill(enemy, head);
      return true;
    }
    void head;
    return false;
  }

  private kill(enemy: Enemy, head: boolean): void {
    void head;
    enemy.alive = false;
    enemy.state = 'dead';
    enemy.dying = 1.4;
    enemy.hp = 0;
    if (enemy.kind === 'boss') {
      enemy.dying = 2.4;
      enemy.group.rotation.z = 1.3;
    }
    if (enemy.kind === 'boss') this.sfx.roar();
    else this.sfx.enemyDeath();
    this.killHooks?.(enemy);
    if (enemy.kind === 'boss') this.bossDeathHook?.(enemy);
  }

  /** 由 Game 注入的击杀回调包装。 */
  private killHooks?: (enemy: Enemy) => void;
  private bossDeathHook?: (enemy: Enemy) => void;

  bindHooks(hooks: { onKill?: (enemy: Enemy) => void; onBossDeath?: (enemy: Enemy) => void }): void {
    this.killHooks = hooks.onKill;
    this.bossDeathHook = hooks.onBossDeath;
  }

  bossHealthRatio(): number {
    if (!this.boss) return 0;
    return Math.max(0, this.boss.hp / this.boss.maxHp);
  }

  private bossPhaseHook?: (phase: 1 | 2) => void;

  bindBossPhase(hook: (phase: 1 | 2) => void): void {
    this.bossPhaseHook = hook;
  }

  reset(): void {
    for (const enemy of this.enemies) this.group.remove(enemy.group);
    this.enemies.length = 0;
    for (const projectile of this.projectiles) this.group.remove(projectile.mesh);
    this.projectiles.length = 0;
    this.boss = null;
    this.kills = 0;
  }

  positionOf(id: number): THREE.Vector3 | null {
    const enemy = this.enemies.find(item => item.id === id);
    return enemy ? enemy.position.clone() : null;
  }
}
