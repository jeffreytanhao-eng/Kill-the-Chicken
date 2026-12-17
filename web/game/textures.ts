import * as THREE from 'three';

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(size: number): { ctx: CanvasRenderingContext2D; canvas: HTMLCanvasElement } {
  const node = document.createElement('canvas');
  node.width = size;
  node.height = size;
  const ctx = node.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D 不可用');
  return { ctx, canvas: node };
}

function finish(node: HTMLCanvasElement, repeat: number): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(node);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** 暗色草地：泥绿基底 + 稀疏枯草斑点。 */
export function grassTexture(repeat = 26): THREE.CanvasTexture {
  const size = 256;
  const { ctx, canvas: node } = canvas(size);
  const rand = rng(2024);
  ctx.fillStyle = '#24281c';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 5200; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = rand();
    const color = shade > 0.78 ? '#3d4429' : shade > 0.42 ? '#2c3221' : '#1a1d14';
    ctx.fillStyle = color;
    const w = 1 + rand() * 2.4;
    ctx.fillRect(x, y, w, w * (1 + rand() * 2));
  }
  for (let i = 0; i < 260; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(120,116,72,0.24)' : 'rgba(80,44,36,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 4, y - 3 - rand() * 5);
    ctx.stroke();
  }
  return finish(node, repeat);
}

/** 土路：暖褐色 + 碎石。 */
export function dirtTexture(repeat = 8): THREE.CanvasTexture {
  const size = 256;
  const { ctx, canvas: node } = canvas(size);
  const rand = rng(77);
  ctx.fillStyle = '#2e2620';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4200; i += 1) {
    const shade = rand();
    ctx.fillStyle = shade > 0.8 ? '#4a3d31' : shade > 0.4 ? '#382e26' : '#201a16';
    const w = 1 + rand() * 3;
    ctx.fillRect(rand() * size, rand() * size, w, w);
  }
  for (let i = 0; i < 90; i += 1) {
    ctx.fillStyle = 'rgba(96,88,78,0.35)';
    const r = 0.8 + rand() * 2.2;
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(node, repeat);
}

/** 石墙：冷灰砖面。 */
export function stoneTexture(repeat = 2): THREE.CanvasTexture {
  const size = 256;
  const { ctx, canvas: node } = canvas(size);
  const rand = rng(913);
  ctx.fillStyle = '#3b3a38';
  ctx.fillRect(0, 0, size, size);
  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r += 1) {
    const offset = r % 2 === 0 ? 0 : size / 12;
    const cols = 6;
    const colW = size / cols;
    for (let c = -1; c <= cols; c += 1) {
      const x = c * colW + offset + rand() * 2;
      const y = r * rowH + rand() * 1.5;
      const shade = Math.floor(56 + rand() * 26);
      ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 5})`;
      ctx.fillRect(x + 1, y + 1, colW - 2, rowH - 2.5);
    }
  }
  for (let i = 0; i < 1400; i += 1) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(180,175,165,0.06)';
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 2, 1 + rand() * 2);
  }
  return finish(node, repeat);
}

/** 木栅：竖向木纹。 */
export function woodTexture(repeat = 3): THREE.CanvasTexture {
  const size = 128;
  const { ctx, canvas: node } = canvas(size);
  const rand = rng(511);
  ctx.fillStyle = '#2b1f16';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i += 1) {
    const x = rand() * size;
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(92,64,42,0.5)' : 'rgba(20,14,10,0.6)';
    ctx.lineWidth = 1 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 4, size * 0.3, x - 4, size * 0.7, x + 2, size);
    ctx.stroke();
  }
  for (let i = 0; i < 220; i += 1) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(rand() * size, rand() * size, 1, 1 + rand() * 3);
  }
  return finish(node, repeat);
}

/** 血地：暗红石面，用于 Boss 场地。 */
export function bloodTexture(repeat = 5): THREE.CanvasTexture {
  const size = 256;
  const { ctx, canvas: node } = canvas(size);
  const rand = rng(1313);
  ctx.fillStyle = '#22090c';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i += 1) {
    const shade = rand();
    ctx.fillStyle = shade > 0.82 ? '#4a1014' : shade > 0.45 ? '#310a0e' : '#180507';
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 3, 1 + rand() * 3);
  }
  for (let i = 0; i < 30; i += 1) {
    ctx.fillStyle = 'rgba(120,16,20,0.35)';
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, 6 + rand() * 24, 4 + rand() * 14, rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(node, repeat);
}

/** 径向发光贴图，用于火苗、光球、月亮。 */
export function glowTexture(inner = 'rgba(255,196,110,0.95)', outer = 'rgba(255,120,40,0)'): THREE.CanvasTexture {
  const size = 128;
  const { ctx, canvas: node } = canvas(size);
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(0.45, inner.replace(/[\d.]+\)$/, '0.35)'));
  gradient.addColorStop(1, outer);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(node);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 地面伪阴影贴图。 */
export function blobTexture(): THREE.CanvasTexture {
  const size = 96;
  const { ctx, canvas: node } = canvas(size);
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(0,0,0,0.62)');
  gradient.addColorStop(0.6, 'rgba(0,0,0,0.28)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(node);
}
