import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * 端外网页专用的场景资源（道具、NPC、场景建筑）。
 * 端内构建没有外部资源权限，createProp 直接返回 null，由调用方回退到程序化模型。
 */
interface PropEntry {
  file: string;
  name: string;
  author: string;
  license: string;
  height_m?: number;
}

interface PropTemplate {
  scene: THREE.Object3D;
  clips: THREE.AnimationClip[];
  height: number;
}

declare const __STANDALONE__: boolean;
const STANDALONE = typeof __STANDALONE__ !== 'undefined' && __STANDALONE__ === true;

const templates = new Map<string, PropTemplate>();
let loaded = false;

/** 支持多个资源清单（道具、NPC、场景分目录维护）。 */
const MANIFESTS = [
  'assets/props/manifest.json',
  'assets/npc/manifest.json',
  'assets/npc2/manifest.json',
  'assets/scenery/manifest.json',
  'assets/weapons/manifest.json',
];

function baseUrl(path: string): string {
  return new URL(path, document.baseURI).href;
}

export async function preloadProps(): Promise<boolean> {
  if (!STANDALONE || loaded) return templates.size > 0;
  loaded = true;
  const loader = new GLTFLoader();
  const jobs: Array<Promise<void>> = [];
  for (const manifestPath of MANIFESTS) {
    jobs.push(
      (async () => {
        let entries: PropEntry[] = [];
        try {
          const response = await fetch(baseUrl(manifestPath));
          if (!response.ok) return;
          entries = (await response.json()) as PropEntry[];
        } catch {
          return;
        }
        const dir = manifestPath.slice(0, manifestPath.lastIndexOf('/') + 1);
        await Promise.allSettled(
          entries.map(
            entry =>
              new Promise<void>((resolve, reject) => {
                const url = baseUrl(`${dir}${entry.file}`);
                fetch(url)
                  .then(res => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(`HTTP ${res.status}`))))
                  .then(buffer =>
                    loader.parse(
                      buffer,
                      '',
                      gltf => {
                        templates.set(entry.file, {
                          scene: gltf.scene,
                          clips: gltf.animations,
                          height: entry.height_m ?? 0,
                        });
                        resolve();
                      },
                      error => reject(error instanceof Error ? error : new Error(String(error))),
                    ),
                  )
                  .catch(reject);
              }),
          ),
        );
      })(),
    );
  }
  await Promise.all(jobs);
  return templates.size > 0;
}

/** 按目标高度缩放、水平居中、底部贴地；用包装节点承载，避免覆盖调用方设置的位置。 */
function normalize(instance: THREE.Object3D, targetHeight: number): THREE.Object3D {
  const wrapper = new THREE.Group();
  wrapper.add(instance);
  if (!targetHeight) return wrapper;

  // 蒙皮网格的包围盒在几何局部空间，与世界空间缩放不一致，重复缩放会放大几十倍；
  // 这类模型的高度已在资源文件里规范化过，这里直接使用。
  let skinned = false;
  instance.traverse(node => {
    if ((node as THREE.SkinnedMesh).isSkinnedMesh) skinned = true;
  });
  if (skinned) return wrapper;

  const box = new THREE.Box3().setFromObject(instance);
  const size = box.getSize(new THREE.Vector3());
  if (size.y <= 0.0001) return wrapper;
  const scale = targetHeight / size.y;
  instance.scale.multiplyScalar(scale);
  const scaled = new THREE.Box3().setFromObject(instance);
  const center = scaled.getCenter(new THREE.Vector3());
  instance.position.x -= center.x;
  instance.position.z -= center.z;
  instance.position.y -= scaled.min.y;
  return wrapper;
}

/** 取一份道具实例；未加载或缺失时返回 null，调用方用程序化模型兜底。 */
export function createProp(file: string): THREE.Object3D | null {
  const template = templates.get(file);
  if (!template) return null;
  return normalize(cloneSkeleton(template.scene), template.height);
}

/** 取一份带动画的实例（如 NPC 的 idle）；返回的对象由调用方驱动 mixer。 */
export function createAnimatedProp(file: string): { object: THREE.Object3D; mixer: THREE.AnimationMixer } | null {
  const template = templates.get(file);
  if (!template) return null;
  const instance = cloneSkeleton(template.scene);
  const object = normalize(instance, template.height);
  const mixer = new THREE.AnimationMixer(instance);
  for (const clip of template.clips) {
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
  }
  return { object, mixer };
}

export function hasProps(): boolean {
  return templates.size > 0;
}
