import * as THREE from 'three';
import { blobTexture } from './textures.js';

const VERTEX = `
attribute float aAlpha;
attribute float aSize;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = color;
  vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (320.0 / max(0.001, -mv.z));
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  float mask = smoothstep(0.5, 0.12, d);
  if (mask <= 0.01 || vAlpha <= 0.01) discard;
  gl_FragColor = vec4(vColor, vAlpha * mask);
}
`;

interface SpawnOptions {
  count: number;
  color: number;
  speed: number;
  spread?: number;
  up?: number;
  gravity?: number;
  life?: number;
  size?: number;
  dir?: THREE.Vector3;
}

/** 一个固定容量的 GPU 粒子池，用环形游标分配，避免运行时创建对象。 */
class ParticlePool {
  readonly points: THREE.Points;
  private readonly capacity: number;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly alphas: Float32Array;
  private readonly sizes: Float32Array;
  private readonly velocities: Float32Array;
  private readonly lives: Float32Array;
  private readonly maxLives: Float32Array;
  private readonly gravities: Float32Array;
  private cursor = 0;

  constructor(scene: THREE.Scene, capacity: number, blending: THREE.Blending, depthTest = true) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.alphas = new Float32Array(capacity);
    this.sizes = new Float32Array(capacity);
    this.velocities = new Float32Array(capacity * 3);
    this.lives = new Float32Array(capacity);
    this.maxLives = new Float32Array(capacity);
    this.gravities = new Float32Array(capacity);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest,
      vertexColors: true,
      blending,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);
  }

  spawn(origin: THREE.Vector3, options: SpawnOptions): void {
    const color = new THREE.Color(options.color);
    for (let i = 0; i < options.count; i += 1) {
      const index = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      const spread = options.spread ?? 1;
      const dirX = (Math.random() - 0.5) * 2 * spread;
      const dirY = Math.random() * (options.up ?? 1) + 0.15;
      const dirZ = (Math.random() - 0.5) * 2 * spread;
      const len = Math.hypot(dirX, dirY, dirZ) || 1;
      const speed = options.speed * (0.45 + Math.random() * 0.75);
      let vx = (dirX / len) * speed;
      let vy = (dirY / len) * speed;
      let vz = (dirZ / len) * speed;
      if (options.dir) {
        vx += options.dir.x * speed * 0.9;
        vy += options.dir.y * speed * 0.9;
        vz += options.dir.z * speed * 0.9;
      }
      this.positions[index * 3] = origin.x + (Math.random() - 0.5) * 0.12;
      this.positions[index * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.12;
      this.positions[index * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.12;
      this.velocities[index * 3] = vx;
      this.velocities[index * 3 + 1] = vy;
      this.velocities[index * 3 + 2] = vz;
      this.colors[index * 3] = color.r;
      this.colors[index * 3 + 1] = color.g;
      this.colors[index * 3 + 2] = color.b;
      const life = (options.life ?? 0.8) * (0.7 + Math.random() * 0.6);
      this.lives[index] = life;
      this.maxLives[index] = life;
      this.gravities[index] = options.gravity ?? 9.8;
      this.sizes[index] = (options.size ?? 0.09) * (0.7 + Math.random() * 0.8);
      this.alphas[index] = 1;
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.capacity; i += 1) {
      if (this.lives[i] <= 0) continue;
      this.lives[i] -= dt;
      if (this.lives[i] <= 0) {
        this.alphas[i] = 0;
        continue;
      }
      this.velocities[i * 3 + 1] -= this.gravities[i] * dt;
      this.positions[i * 3] += this.velocities[i * 3] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;
      if (this.positions[i * 3 + 1] < 0.02) {
        this.positions[i * 3 + 1] = 0.02;
        this.velocities[i * 3 + 1] *= -0.24;
        this.velocities[i * 3] *= 0.6;
        this.velocities[i * 3 + 2] *= 0.6;
      }
      this.alphas[i] = Math.min(1, this.lives[i] / this.maxLives[i]);
    }
    const geometry = this.points.geometry;
    (geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (geometry.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
    (geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    (geometry.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** 战斗与场景特效：血雾、火花、灰烬、地面血迹、镜头震动。 */
export class Fx {
  private readonly blood: ParticlePool;
  private readonly sparks: ParticlePool;
  private readonly embers: ParticlePool;
  private readonly decals: THREE.Mesh[] = [];
  private decalCursor = 0;
  private readonly emberSources: THREE.Vector3[] = [];
  private readonly tracers: THREE.Line[] = [];
  private readonly tracerLife: number[] = [];
  private tracerCursor = 0;
  private trauma = 0;
  private readonly shakeOffset = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.blood = new ParticlePool(scene, 320, THREE.NormalBlending);
    this.sparks = new ParticlePool(scene, 260, THREE.AdditiveBlending);
    this.embers = new ParticlePool(scene, 220, THREE.AdditiveBlending);

    const decalGeometry = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 20; i += 1) {
      const mesh = new THREE.Mesh(
        decalGeometry,
        new THREE.MeshBasicMaterial({
          map: blobTexture(),
          color: 0x4a0808,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.02;
      mesh.renderOrder = 2;
      mesh.visible = false;
      scene.add(mesh);
      this.decals.push(mesh);
    }

    for (let i = 0; i < 10; i += 1) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(
        geometry,
        new THREE.LineBasicMaterial({ color: 0xffdd9a, transparent: true, opacity: 0, depthWrite: false }),
      );
      line.frustumCulled = false;
      line.visible = false;
      line.renderOrder = 4;
      scene.add(line);
      this.tracers.push(line);
      this.tracerLife.push(0);
    }
  }

  /** 子弹曳光：从枪口到命中点，极短促的一次闪光。 */
  tracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const index = this.tracerCursor;
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;
    const line = this.tracers[index];
    const attribute = line.geometry.getAttribute('position') as THREE.BufferAttribute;
    attribute.setXYZ(0, from.x, from.y, from.z);
    attribute.setXYZ(1, to.x, to.y, to.z);
    attribute.needsUpdate = true;
    const material = line.material as THREE.LineBasicMaterial;
    material.opacity = 0.75;
    line.visible = true;
    this.tracerLife[index] = 0.07;
  }

  /** 注册持续冒火星的火源（篝火、火把）。 */
  addEmberSource(position: THREE.Vector3): void {
    this.emberSources.push(position.clone());
  }

  /** 命中出血：血雾 + 地面血迹。 */
  hitBlood(point: THREE.Vector3, headshot = false): void {
    this.blood.spawn(point, {
      count: headshot ? 26 : 16,
      color: 0x8e0d12,
      speed: headshot ? 4.2 : 3.2,
      spread: 0.9,
      up: 0.7,
      gravity: 11,
      life: 0.7,
      size: 0.12,
    });
    if (headshot || Math.random() < 0.45) this.decal(point);
  }

  /** 打中石头/木头的碎屑火花。 */
  impact(point: THREE.Vector3): void {
    this.sparks.spawn(point, {
      count: 10,
      color: 0xffd08a,
      speed: 3.4,
      spread: 0.8,
      up: 0.8,
      gravity: 8,
      life: 0.36,
      size: 0.06,
    });
  }

  /** 敌人死亡时的血爆。 */
  deathBurst(point: THREE.Vector3): void {
    this.blood.spawn(point.clone().setY(point.y + 0.9), {
      count: 34,
      color: 0x6d0a10,
      speed: 5,
      spread: 1,
      up: 0.9,
      gravity: 12,
      life: 1,
      size: 0.16,
    });
    this.decal(point, 1.9);
  }

  /** 枪口/爆炸的暖色迸发。 */
  muzzleSpark(point: THREE.Vector3, dir: THREE.Vector3): void {
    this.sparks.spawn(point, {
      count: 6,
      color: 0xffb055,
      speed: 5,
      spread: 0.25,
      up: 0.3,
      gravity: 4,
      life: 0.16,
      size: 0.07,
      dir,
    });
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt: number): void {
    this.blood.update(dt);
    this.sparks.update(dt);
    this.embers.update(dt);

    for (const source of this.emberSources) {
      if (Math.random() < dt * 7) {
        this.embers.spawn(source, {
          count: 1,
          color: Math.random() > 0.4 ? 0xffa04a : 0xff5a20,
          speed: 0.9,
          spread: 0.22,
          up: 1.5,
          gravity: -0.9,
          life: 1.9,
          size: 0.05,
        });
      }
    }

    for (const decal of this.decals) {
      const material = decal.material as THREE.MeshBasicMaterial;
      if (!decal.visible) continue;
      material.opacity = Math.max(0, material.opacity - dt * 0.055);
      if (material.opacity <= 0.01) decal.visible = false;
    }

    for (let i = 0; i < this.tracers.length; i += 1) {
      if (this.tracerLife[i] <= 0) continue;
      this.tracerLife[i] -= dt;
      const material = this.tracers[i].material as THREE.LineBasicMaterial;
      material.opacity = Math.max(0, this.tracerLife[i] / 0.07) * 0.75;
      if (this.tracerLife[i] <= 0) this.tracers[i].visible = false;
    }

    this.trauma = Math.max(0, this.trauma - dt * 1.6);
  }

  /** 把震动量偏移写到相机上，调用方在每帧渲染前调用。 */
  applyShake(camera: THREE.Camera): void {
    if (this.trauma <= 0.001) {
      if (this.shakeOffset.lengthSq() > 0) {
        camera.position.sub(this.shakeOffset);
        this.shakeOffset.set(0, 0, 0);
      }
      return;
    }
    const strength = this.trauma * this.trauma * 0.16;
    const next = new THREE.Vector3(
      (Math.random() - 0.5) * strength,
      (Math.random() - 0.5) * strength,
      (Math.random() - 0.5) * strength,
    );
    camera.position.sub(this.shakeOffset).add(next);
    this.shakeOffset.copy(next);
  }

  private decal(point: THREE.Vector3, scale = 1.2): void {
    const mesh = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % this.decals.length;
    mesh.visible = true;
    mesh.position.set(point.x, 0.02, point.z);
    mesh.rotation.z = Math.random() * Math.PI * 2;
    const size = scale * (0.75 + Math.random() * 0.6);
    mesh.scale.set(size, size, 1);
    (mesh.material as THREE.MeshBasicMaterial).opacity = 0.75;
  }
}
