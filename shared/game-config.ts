/**
 * 共享数值配置：页面用于驱动战斗，服务端用于给 Agent 提供图鉴与任务简报。
 * 只放纯数据，不引入 three 或 DOM，保证服务端可安全引用。
 */

export type WeaponId = 'knife' | 'pistol' | 'smg' | 'ak';
export type WeaponKind = 'melee' | 'gun';
export type EnemyKind = 'fallen' | 'archer' | 'chicken' | 'boss';
export type ShopItemId = 'ammo_pistol' | 'smg' | 'ammo_smg' | 'ak' | 'ammo_ak' | 'potion';

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  slot: 1 | 2 | 3;
  kind: WeaponKind;
  /** 单发基础伤害（近战为一次挥砍）。 */
  damage: number;
  /** 爆头伤害倍率。 */
  headshot: number;
  magazine: number;
  reserveMax: number;
  /** 两发之间最小间隔（秒）。 */
  rate: number;
  reload: number;
  /** 基础散布（弧度）。 */
  spread: number;
  /** 每发累加的散布（连发惩罚）。 */
  spreadPerShot: number;
  /** 每发抬枪的后坐（弧度）。 */
  recoilPitch: number;
  recoilYaw: number;
  auto: boolean;
  range: number;
  price: number;
}

export const WEAPONS: Record<WeaponId, WeaponConfig> = {
  knife: {
    id: 'knife',
    name: '匕首',
    slot: 1,
    kind: 'melee',
    damage: 55,
    headshot: 1.5,
    magazine: 0,
    reserveMax: 0,
    rate: 0.38,
    reload: 0,
    spread: 0,
    spreadPerShot: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    auto: true,
    range: 2.6,
    price: 0,
  },
  pistol: {
    id: 'pistol',
    name: '手枪',
    slot: 2,
    kind: 'gun',
    damage: 26,
    headshot: 2.5,
    magazine: 20,
    reserveMax: 120,
    rate: 0.15,
    reload: 1.45,
    spread: 0.006,
    spreadPerShot: 0.0055,
    recoilPitch: 0.011,
    recoilYaw: 0.004,
    auto: false,
    range: 90,
    price: 0,
  },
  smg: {
    id: 'smg',
    name: '冲锋枪',
    slot: 3,
    kind: 'gun',
    damage: 18,
    headshot: 2,
    magazine: 30,
    reserveMax: 180,
    rate: 0.075,
    reload: 2,
    spread: 0.013,
    spreadPerShot: 0.0035,
    recoilPitch: 0.0062,
    recoilYaw: 0.0055,
    auto: true,
    range: 90,
    price: 800,
  },
  ak: {
    id: 'ak',
    name: 'AK-47',
    slot: 3,
    kind: 'gun',
    damage: 36,
    headshot: 2.2,
    magazine: 30,
    reserveMax: 180,
    rate: 0.1,
    reload: 2.3,
    spread: 0.009,
    spreadPerShot: 0.014,
    recoilPitch: 0.031,
    recoilYaw: 0.013,
    auto: true,
    range: 120,
    price: 1500,
  },
};

export interface EnemyConfig {
  kind: EnemyKind;
  name: string;
  hp: number;
  speed: number;
  damage: number;
  /** 索敌半径（米）。 */
  aggro: number;
  /** 攻击距离（米）。 */
  attackRange: number;
  attackCd: number;
  gold: number;
  /** 命中判定半径。 */
  radius: number;
  /** 头部中心高度。 */
  headY: number;
  desc: string;
  tip: string;
}

export const ENEMIES: Record<EnemyKind, EnemyConfig> = {
  fallen: {
    kind: 'fallen',
    name: '堕落者',
    hp: 60,
    speed: 3.2,
    damage: 9,
    aggro: 19,
    attackRange: 2,
    attackCd: 1.15,
    gold: 100,
    radius: 0.5,
    headY: 1.55,
    desc: '佝偻的暗红色小鬼，成群扑上来用手爪撕咬，血月下会发出尖啸。',
    tip: '保持后退边打，匕首两下或手枪两枪即可解决；被围住时优先打最近的。',
  },
  archer: {
    kind: 'archer',
    name: '骷髅弓手',
    hp: 48,
    speed: 2.3,
    damage: 11,
    aggro: 30,
    attackRange: 26,
    attackCd: 2.4,
    gold: 120,
    radius: 0.5,
    headY: 1.6,
    desc: '埋骨之地的残骸弓手，会在远处拉弓放箭，箭矢带血雾。',
    tip: '优先点掉，冲锋时走斜线；AK 单发点射两枪就能打散它。',
  },
  chicken: {
    kind: 'chicken',
    name: '血鸡',
    hp: 14,
    speed: 5.4,
    damage: 4,
    aggro: 22,
    attackRange: 1.4,
    attackCd: 0.8,
    gold: 30,
    radius: 0.35,
    headY: 0.55,
    desc: '血母鸡孵化的小鸡，速度快但很脆，会绕着人乱窜。',
    tip: '不用管，冲锋枪扫一圈就清；被围住时用匕首横扫更省弹。',
  },
  boss: {
    kind: 'boss',
    name: '血母鸡',
    hp: 1500,
    speed: 3.6,
    damage: 22,
    aggro: 60,
    attackRange: 4.2,
    attackCd: 2.2,
    gold: 600,
    radius: 1.9,
    headY: 3.7,
    desc: '孵化了整片荒原血巢的母体，半血后进入狂暴，啄击冲锋与血弹齐发。',
    tip: '它冲锋前会低头蓄力，横向侧移避开；血弹三连要拉开距离。半血狂暴后先清小鸡，别被围死角。',
  },
};

export const KILL_TARGET = 8;
export const START_GOLD = 600;
export const POTION_HEAL = 50;
export const MAX_POTIONS = 3;

export interface ShopItem {
  id: ShopItemId;
  name: string;
  price: number;
  desc: string;
  /** 购买后立即装备的武器。 */
  weapon?: WeaponId;
  /** 一次补充的弹药数。 */
  ammo?: { weapon: WeaponId; count: number };
  potion?: boolean;
}

export const SHOP_ITEMS: ShopItem[] = [
  { id: 'ammo_pistol', name: '手枪弹 ×20', price: 60, desc: '补充 20 发手枪子弹', ammo: { weapon: 'pistol', count: 20 } },
  { id: 'potion', name: '治疗药剂', price: 80, desc: `携带上限 ${MAX_POTIONS}，按 F 使用回复 ${POTION_HEAL} 点生命`, potion: true },
  { id: 'smg', name: '冲锋枪', price: 800, desc: '30 发弹匣，射速快、后坐小，适合清小鸡与近身压制', weapon: 'smg' },
  { id: 'ammo_smg', name: '冲锋枪弹 ×30', price: 100, desc: '补充 30 发冲锋枪子弹', ammo: { weapon: 'smg', count: 30 } },
  { id: 'ak', name: 'AK-47', price: 1500, desc: '30 发弹匣，单发伤害高，后坐极大，需要点射控制', weapon: 'ak' },
  { id: 'ammo_ak', name: 'AK 弹 ×30', price: 140, desc: '补充 30 发 AK 子弹', ammo: { weapon: 'ak', count: 30 } },
];

export const QUEST_TITLE = '消灭血母鸡';
export const QUEST_BRIEF = [
  '罗格营地的血月又升起来了。埋骨之地的血母鸡已经孵化了整片荒原的血巢，堕落者与骷髅开始向营地聚集。',
  '出北门，穿过鲜血荒原，清掉 8 只被血巢唤醒的怪物；墓园铁门会在清剿后开启。',
  '进入埋骨之地，找到血母鸡并杀了它。回营地找女祭司交差。',
].join('\n');

export const BESTIARY = Object.values(ENEMIES).map(enemy => ({
  name: enemy.name,
  kind: enemy.kind,
  hp: enemy.hp,
  damage: enemy.damage,
  gold: enemy.gold,
  desc: enemy.desc,
  tip: enemy.tip,
}));
