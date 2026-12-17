import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ROOSTER, SKELETON_ROGUE, SKELETON_WARRIOR } from './characters.js';
import { flameSprite, shadowBlob, type BossModel, type CharacterModel } from './models.js';

/**
 * 内联的外部角色资源，运行时从 base64 解析：
 * - KayKit Character Pack: Skeletons（CC0）
 * - “Handpainted Rooster” by rukh3d（CC BY 4.0，Sketchfab）
 */
export type ActorKind = 'warrior' | 'rogue' | 'rooster' | 'brute' | 'shooter';

interface ActorTemplate {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
}

const TEMPLATES = new Map<ActorKind, ActorTemplate>();
let loading: Promise<void> | null = null;

const DEFAULT_SCALE: Record<ActorKind, number> = {
  warrior: 0.82,
  rogue: 0.82,
  // 公鸡资源高度约 2.09 单位，缩放到 0.55m 的小鸡
  rooster: 0.26,
  // 尸鬼与骷髅弓手已在资源侧归一化到真实身高
  brute: 1,
  shooter: 1,
};

declare const __STANDALONE__: boolean;
/** Vite 构建的端外网页：模型从 assets/*.glb 运行时加载，不受单 HTML 体积限制。 */
const STANDALONE = typeof __STANDALONE__ !== 'undefined' && __STANDALONE__ === true;

const FILE_NAME: Record<ActorKind, string> = {
  warrior: 'warrior.glb',
  rogue: 'rogue.glb',
  rooster: 'rooster.glb',
  brute: 'monsters/brute.glb',
  shooter: 'monsters/shooter.glb',
};

const INLINE_DATA: Record<ActorKind, string> = {
  warrior: SKELETON_WARRIOR,
  rogue: SKELETON_ROGUE,
  rooster: ROOSTER,
  // 端内含体积限制，怪物只在端外网页使用外部资源
  brute: '',
  shooter: '',
};

function decodeBase64(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function parseGlb(loader: GLTFLoader, data: ArrayBuffer): Promise<ActorTemplate> {
  return new Promise((resolve, reject) => {
    loader.parse(
      data,
      '',
      gltf => resolve({ scene: gltf.scene, clips: gltf.animations }),
      error => reject(error instanceof Error ? error : new Error(String(error))),
    );
  });
}

/** 端外网页从 assets/ 拉取；端内构建使用内联 base64。 */
async function loadTemplate(loader: GLTFLoader, kind: ActorKind): Promise<ActorTemplate> {
  if (!STANDALONE) {
    return parseGlb(loader, decodeBase64(INLINE_DATA[kind]));
  }
  const url = new URL(`assets/${FILE_NAME[kind]}`, document.baseURI).href;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`资源加载失败 HTTP ${response.status}：${url}`);
  return parseGlb(loader, await response.arrayBuffer());
}

/** 预加载角色资源；失败项会被跳过，对应敌人退回程序化模型。 */
export async function preloadActors(): Promise<boolean> {
  if (!loading) {
    loading = (async () => {
      const loader = new GLTFLoader();
      const kinds: ActorKind[] = ['warrior', 'rogue', 'rooster', 'brute', 'shooter'];
      const results = await Promise.allSettled(kinds.map(kind => loadTemplate(loader, kind)));
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') TEMPLATES.set(kinds[index], result.value);
      });
      if (TEMPLATES.size === 0) throw new Error('角色资源全部加载失败');
    })();
  }
  try {
    await loading;
    return true;
  } catch {
    loading = null;
    return false;
  }
}

export function actorsReady(): boolean {
  return TEMPLATES.size > 0;
}

function pickClip(clips: THREE.AnimationClip[], names: string[]): string | undefined {
  for (const name of names) {
    const found = clips.find(clip => clip.name === name);
    if (found) return found.name;
  }
  return undefined;
}

/** 克隆一份带骨骼动画的角色实例（材质独立，便于受击闪光）。 */
export function createActor(kind: ActorKind, scaleOverride?: number): CharacterModel | null {
  const template = TEMPLATES.get(kind);
  if (!template) return null;

  const root = cloneSkeleton(template.scene) as THREE.Group;
  root.scale.setScalar(scaleOverride ?? DEFAULT_SCALE[kind]);

  const materials: THREE.MeshStandardMaterial[] = [];
  root.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    // 量化/蒙皮模型的包围盒不可靠，直接关闭视锥剔除避免被误判消失
    mesh.frustumCulled = false;
    const isolate = (source: THREE.Material): THREE.Material => {
      let cloned = source.clone() as THREE.Material;
      // unlit 材质在暗场里不受光照，转成 PBR 并把贴图接到自发光，避免整只糊成黑色
      if (cloned instanceof THREE.MeshBasicMaterial && cloned.map) {
        const converted = new THREE.MeshStandardMaterial({
          map: cloned.map,
          color: cloned.color.clone(),
          roughness: 0.9,
          metalness: 0.02,
          emissive: new THREE.Color(0xffffff),
          emissiveMap: cloned.map,
          emissiveIntensity: 0.42,
        });
        converted.transparent = cloned.transparent;
        converted.alphaTest = cloned.alphaTest;
        cloned = converted;
      }
      if (cloned instanceof THREE.MeshStandardMaterial && cloned.emissive.getHex() === 0) materials.push(cloned);
      return cloned;
    };
    const source = mesh.material;
    mesh.material = Array.isArray(source) ? source.map(isolate) : isolate(source);
  });

  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map<string, THREE.AnimationAction>();
  let current: THREE.AnimationAction | null = null;

  const playAction = (name: string, options: { once?: boolean; fade?: number } = {}): void => {
    let action = actions.get(name);
    if (!action) {
      const clip = template.clips.find(item => item.name === name);
      if (!clip) return;
      action = mixer.clipAction(clip);
      if (options.once) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      actions.set(name, action);
    }
    if (current === action) return;
    const fade = options.fade ?? 0.18;
    action.reset().setEffectiveWeight(1);
    if (fade > 0) action.fadeIn(fade);
    action.play();
    if (current) current.fadeOut(fade);
    current = action;
  };

  const isBird = kind === 'rooster';
  const clipMap = isBird
    ? {
        idle: pickClip(template.clips, ['chik|chikWalk', 'chik|eat']) ?? '',
        move: pickClip(template.clips, ['chik|chikRun', 'chik|chikWalk']) ?? '',
      }
    : kind === 'brute'
      ? {
          idle: pickClip(template.clips, ['ghoul_idle1', 'ghoul_idle2']) ?? '',
          move: pickClip(template.clips, ['ghoul_run1', 'ghoul_walk1']) ?? '',
          attack: pickClip(template.clips, ['ghoul_attack1', 'ghoul_attack2']) ?? '',
          death: pickClip(template.clips, ['ghoul_death1', 'ghoul_death2']) ?? '',
        }
      : kind === 'shooter'
        ? {
            idle: pickClip(template.clips, ['wraith_idle1', 'Skeleton Idle']) ?? '',
            move: pickClip(template.clips, ['wraith_run1', 'wraith_walk1', 'Skeleton Walk']) ?? '',
            attack: pickClip(template.clips, ['wraith_attack1', 'Skeleton Shooting']) ?? '',
            death: pickClip(template.clips, ['wraith_death1', 'Skeleton Death']) ?? '',
          }
        : {
            idle: pickClip(template.clips, ['Idle', 'Idle_B']) ?? '',
            move: pickClip(template.clips, ['Running_A', 'Walking_A']) ?? '',
            attack: pickClip(template.clips, [kind === 'rogue' ? '1H_Ranged_Shoot' : '1H_Melee_Attack_Chop']) ?? '',
            death: pickClip(template.clips, ['Death_A', 'Death_B']) ?? '',
          };

  if (clipMap.idle) playAction(clipMap.idle, { fade: 0 });

  const group = new THREE.Group();
  group.add(shadowBlob(isBird ? 0.5 : 0.62));
  group.add(root);
  return { group, body: root, head: root, materials, limbs: [], mixer, play: playAction, clipMap };
}

/** 血母鸡 Boss：公鸡模型放大 + 血光。 */
export function createBossActor(): BossModel | null {
  // 资源高度 2.09 单位 → 放大到约 3.55m，与半径 1.9 / 头部 3.7 的判定一致
  const base = createActor('rooster', 1.7);
  if (!base) return null;
  const glow = new THREE.PointLight(0xff2a1a, 11, 30, 2);
  glow.position.set(0, 2.6, 0.8);
  const aura = flameSprite(9, 0xff2a1a);
  aura.position.set(0, 1.8, 0);
  aura.material.opacity = 0.2;
  base.group.add(glow, aura);
  base.group.add(shadowBlob(2.4));
  return { ...base, wings: [], glow, aura };
}
