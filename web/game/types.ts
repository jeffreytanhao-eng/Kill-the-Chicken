import type * as THREE from 'three';

export interface EnemyHit {
  id: number;
  distance: number;
  head: boolean;
  point: THREE.Vector3;
}

/** 武器命中判定需要的敌人能力（由 EnemyManager 实现）。 */
export interface DamageSink {
  raycast(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number): EnemyHit | null;
  melee(origin: THREE.Vector3, direction: THREE.Vector3, range: number, cosHalfAngle: number): EnemyHit | null;
  /** 返回是否致死。 */
  damage(id: number, amount: number, head: boolean): boolean;
}
