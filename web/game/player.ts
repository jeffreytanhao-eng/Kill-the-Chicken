import * as THREE from 'three';
import type { Input } from './input.js';
import type { CircleCollider, WallCollider } from './world.js';

export const PLAYER_RADIUS = 0.42;
export const EYE_HEIGHT = 1.68;
const WALK_SPEED = 5.4;
const SPRINT_SPEED = 7.8;
const ACCEL = 14;
const GRAVITY = 20;
const JUMP_SPEED = 5.4;
const SENSITIVITY = 0.0022;

export class Player {
  readonly position = new THREE.Vector3(0, 0, 33);
  readonly velocity = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  hp = 100;
  maxHp = 100;
  alive = true;
  onGround = true;
  sprinting = false;
  speedFactor = 0;
  hurtTimer = 0;
  kills = 0;
  deaths = 0;

  private recoilPitch = 0;
  private recoilYaw = 0;
  private bob = 0;
  private bobAmount = 0;

  reset(position: THREE.Vector3, yaw = 0): void {
    this.position.copy(position);
    this.position.y = 0;
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.hp = this.maxHp;
    this.alive = true;
    this.onGround = true;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.hurtTimer = 0;
    this.speedFactor = 0;
  }

  look(dx: number, dy: number): void {
    this.yaw -= dx * SENSITIVITY;
    this.pitch -= dy * SENSITIVITY;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.45, 1.45);
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
  }

  addRecoil(pitch: number, yaw: number): void {
    this.recoilPitch += pitch;
    this.recoilYaw += yaw;
  }

  update(dt: number, input: Input, walls: WallCollider[], circles: CircleCollider[]): void {
    this.hurtTimer = Math.max(0, this.hurtTimer - dt);

    // 键盘转向（CS 里方向键也能转视角；锁定失败时是主要手段）
    const turnSpeed = 2.4;
    if (input.isDown('ArrowLeft')) this.yaw += turnSpeed * dt;
    if (input.isDown('ArrowRight')) this.yaw -= turnSpeed * dt;
    if (input.isDown('ArrowUp')) this.pitch = Math.min(1.45, this.pitch + turnSpeed * 0.7 * dt);
    if (input.isDown('ArrowDown')) this.pitch = Math.max(-1.45, this.pitch - turnSpeed * 0.7 * dt);

    if (!this.alive) {
      this.velocity.set(0, 0, 0);
      return;
    }

    const forwardAxis = (input.isDown('KeyW') ? 1 : 0) - (input.isDown('KeyS') ? 1 : 0);
    const rightAxis = (input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0);
    const moving = forwardAxis !== 0 || rightAxis !== 0;
    this.sprinting = (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) && forwardAxis > 0;
    const speed = this.sprinting ? SPRINT_SPEED : WALK_SPEED;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    // 前方为 -Z
    const dirX = -sin * forwardAxis + cos * rightAxis;
    const dirZ = -cos * forwardAxis - sin * rightAxis;
    const length = Math.hypot(dirX, dirZ) || 1;
    const targetX = (dirX / length) * speed * (moving ? 1 : 0);
    const targetZ = (dirZ / length) * speed * (moving ? 1 : 0);

    const accel = this.onGround ? ACCEL : ACCEL * 0.25;
    const blend = 1 - Math.exp(-accel * dt);
    this.velocity.x += (targetX - this.velocity.x) * blend;
    this.velocity.z += (targetZ - this.velocity.z) * blend;

    if (input.isDown('Space') && this.onGround) {
      this.velocity.y = JUMP_SPEED;
      this.onGround = false;
    }
    if (!this.onGround) this.velocity.y -= GRAVITY * dt;

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.position.y += this.velocity.y * dt;

    if (this.position.y <= 0) {
      this.position.y = 0;
      this.velocity.y = 0;
      this.onGround = true;
    }

    this.resolveCollisions(walls, circles);

    const planar = Math.hypot(this.velocity.x, this.velocity.z);
    this.speedFactor = Math.min(1, planar / WALK_SPEED);
    if (this.onGround) {
      this.bob += dt * (4 + planar * 1.1);
      this.bobAmount += (Math.min(1, planar / 4) - this.bobAmount) * Math.min(1, dt * 8);
    }

    this.recoilPitch *= Math.exp(-7 * dt);
    this.recoilYaw *= Math.exp(-7 * dt);
  }

  private resolveCollisions(walls: WallCollider[], circles: CircleCollider[]): void {
    for (let pass = 0; pass < 2; pass += 1) {
      for (const wall of walls) {
        if (!wall.enabled) continue;
        const minX = wall.minX - PLAYER_RADIUS;
        const maxX = wall.maxX + PLAYER_RADIUS;
        const minZ = wall.minZ - PLAYER_RADIUS;
        const maxZ = wall.maxZ + PLAYER_RADIUS;
        const { x, z } = this.position;
        if (x <= minX || x >= maxX || z <= minZ || z >= maxZ) continue;
        const pushLeft = x - minX;
        const pushRight = maxX - x;
        const pushBack = z - minZ;
        const pushForward = maxZ - z;
        const min = Math.min(pushLeft, pushRight, pushBack, pushForward);
        if (min === pushLeft) this.position.x = minX;
        else if (min === pushRight) this.position.x = maxX;
        else if (min === pushBack) this.position.z = minZ;
        else this.position.z = maxZ;
      }
      for (const circle of circles) {
        const dx = this.position.x - circle.x;
        const dz = this.position.z - circle.z;
        const minDist = circle.r + PLAYER_RADIUS;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.0001 && dist < minDist) {
          this.position.x = circle.x + (dx / dist) * minDist;
          this.position.z = circle.z + (dz / dist) * minDist;
        }
      }
    }
  }

  damage(amount: number): boolean {
    if (!this.alive || this.hurtTimer > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.hurtTimer = 0.22;
    if (this.hp <= 0) {
      this.alive = false;
      this.deaths += 1;
      return true;
    }
    return false;
  }

  heal(amount: number): void {
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  forwardVector(out = new THREE.Vector3()): THREE.Vector3 {
    const pitch = this.pitch + this.recoilPitch;
    const yaw = this.yaw + this.recoilYaw;
    out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    return out.normalize();
  }

  applyToCamera(camera: THREE.PerspectiveCamera): void {
    const bobOffset = Math.sin(this.bob) * 0.035 * this.bobAmount;
    const strafeRoll = Math.sin(this.bob * 0.5) * 0.006 * this.bobAmount;
    camera.position.set(this.position.x, this.position.y + EYE_HEIGHT + bobOffset, this.position.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(this.pitch + this.recoilPitch, this.yaw + this.recoilYaw, strafeRoll);
  }

  get eyePosition(): THREE.Vector3 {
    return new THREE.Vector3(this.position.x, this.position.y + EYE_HEIGHT, this.position.z);
  }
}
