import * as THREE from 'three';
import {
  KILL_TARGET, MAX_POTIONS, POTION_HEAL, SHOP_ITEMS, START_GOLD, WEAPONS,
  type ShopItemId, type WeaponId,
} from '../../shared/game-config.js';
import type { RunResult } from '../../shared/schema.js';
import { Sfx } from './audio.js';
import { EnemyManager } from './enemies.js';
import type { Enemy } from './enemies.js';
import { Fx } from './fx.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { Player } from './player.js';
import { World } from './world.js';
import { Arsenal, type WeaponState } from './weapons.js';

type Phase = 'briefing' | 'hunt' | 'graveyard' | 'boss' | 'return' | 'done';
type GameState = 'idle' | 'playing' | 'paused' | 'dead' | 'result';

interface SaveData {
  gold: number;
  potions: number;
  weapons: Partial<Record<WeaponId, WeaponState>>;
}

export interface GameOptions {
  container: HTMLElement;
  hud: Hud;
  onRunComplete: (result: RunResult) => void;
}

const SAVE_KEY = 'blood-hen-save-v1';
const CAMP_SPAWN = new THREE.Vector3(0, 0, 33);

/** 游戏编排：场景、玩家、武器、敌人、任务状态机与 HUD 的接线。 */
export class Game {
  private readonly container: HTMLElement;
  private readonly hud: Hud;
  private readonly onRunComplete: (result: RunResult) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly world: World;
  private readonly player = new Player();
  private readonly arsenal = new Arsenal();
  private readonly enemies: EnemyManager;
  private readonly sfx = new Sfx();
  private readonly input: Input;
  private readonly clock = new THREE.Clock();
  private readonly resizeObserver: ResizeObserver | null;

  private state: GameState = 'idle';
  private phase: Phase = 'briefing';
  private gold = START_GOLD;
  private potions = 0;
  private mobKills = 0;
  private totalKills = 0;
  private runStart = 0;
  private runTimeMs = 0;
  private bossSpawned = false;
  private hudTimer = 0;
  private frame = 0;
  private cursorMode = 'default';
  private lockLostAt = 0;
  private fx!: Fx;
  private playerLight!: THREE.PointLight;
  private readonly aimDirection = new THREE.Vector3();
  private readonly muzzlePoint = new THREE.Vector3();
  private readonly tracerEnd = new THREE.Vector3();
  private disposed = false;
  private muted = false;

  constructor(options: GameOptions) {
    this.container = options.container;
    this.hud = options.hud;
    this.onRunComplete = options.onRunComplete;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    // 每帧手动清屏：武器视图是第二遍渲染，若交给 render() 自动清屏会把世界画面擦掉
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.55;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    this.renderer.setSize(this.container.clientWidth || 960, this.container.clientHeight || 540);
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(76, 1, 0.06, 420);
    this.camera.rotation.order = 'YXZ';
    this.world = new World();
    this.world.applyEnvironment(this.renderer);
    this.fx = new Fx(this.world.scene);
    this.world.fires.forEach(fire => this.fx.addEmberSource(fire));
    this.playerLight = new THREE.PointLight(0xffd2ac, 14, 22, 2);
    this.world.scene.add(this.playerLight);
    this.enemies = new EnemyManager(this.world.scene, this.sfx);
    this.input = new Input(this.renderer.domElement);

    this.loadSave();
    this.player.reset(CAMP_SPAWN, 0);
    this.arsenal.restore(this.savedWeapons);
    this.arsenal.campResupply();

    this.enemies.bindHooks({
      onKill: enemy => this.handleKill(enemy),
      onBossDeath: () => this.handleBossDeath(),
    });
    this.enemies.bindBossPhase(phase => {
      this.hud.toast(phase === 2 ? '血母鸡狂暴了！' : '');
      this.sfx.roar();
    });

    this.input.onPause = () => this.togglePause();
    this.input.onKeyPress = code => this.handleKeyPress(code);
    this.input.onLockBlocked = () => {
      // 静默降级：不弹窗，鼠标移动直接转视角，系统光标隐藏，只保留屏幕中央准星
      this.hud.showLockNote();
    };
    this.input.onLockLost = () => {
      if (this.state === 'playing') {
        this.lockLostAt = performance.now();
        this.togglePause();
      }
    };

    this.hud.bind({
      onStart: () => this.startRun(),
      onResume: () => this.resume(),
      onRestart: () => this.startRun(true),
      onRespawn: () => this.respawn(),
      onShopClose: () => this.closeShop(),
      onBuy: id => this.buy(id),
      onMuteToggle: () => this.toggleMute(),
      onLockHelp: () => this.hud.showLockNote(),
      onPauseShop: () => this.openShop(),
      onResultAgain: () => this.startRun(true),
    });

    this.resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => this.resize())
      : null;
    this.resizeObserver?.observe(this.container);
    window.addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.resize();
    this.player.applyToCamera(this.camera);
    this.hud.setHudVisible(false);
    this.hud.showStart();
    this.hud.setGold(this.gold);
    this.hud.setPotions(this.potions);
    this.refreshObjective();
    this.animate();
  }

  private savedWeapons: Partial<Record<WeaponId, WeaponState>> | null = null;

  private loadSave(): void {
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as SaveData;
      if (typeof data.gold === 'number' && Number.isFinite(data.gold)) this.gold = Math.max(0, Math.floor(data.gold));
      if (typeof data.potions === 'number' && Number.isFinite(data.potions)) this.potions = Math.max(0, Math.min(MAX_POTIONS, Math.floor(data.potions)));
      if (data.weapons) this.savedWeapons = data.weapons;
    } catch {
      // 存档损坏时按新档开始
    }
  }

  private save(): void {
    try {
      const data: SaveData = { gold: this.gold, potions: this.potions, weapons: this.arsenal.serialize() };
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // 隐私模式忽略
    }
  }

  get mutedState(): boolean {
    return this.muted;
  }

  toggleMute(): void {
    this.muted = !this.muted;
    this.sfx.setMuted(this.muted);
    this.hud.setMuteLabel(this.muted);
  }

  private handleVisibility = () => {
    if (document.hidden && this.state === 'playing') this.togglePause();
  };

  private resize = () => {
    const width = this.container.clientWidth || 960;
    const height = this.container.clientHeight || 540;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  };

  private startRun(restart = false): void {
    this.sfx.unlock();
    this.hud.closeAllScreens();
    this.hud.setHudVisible(true);
    if (restart) this.resetRun();
    else if (this.phase === 'briefing' && this.totalKills === 0) {
      this.enemies.reset();
      this.spawnMobs();
    }
    this.state = 'playing';
    this.player.applyToCamera(this.camera);
    this.input.requestLock();
    this.input.clear();
    this.hud.toast(this.phase === 'briefing' ? '去营地中央的火堆旁找女祭司接任务' : '继续');
    this.refreshObjective();
  }

  private resetRun(): void {
    this.enemies.reset();
    this.spawnMobs();
    this.world.gate.reset();
    this.player.reset(CAMP_SPAWN, 0);
    this.player.deaths = 0;
    this.arsenal.campResupply();
    this.arsenal.select('knife');
    this.phase = 'briefing';
    this.mobKills = 0;
    this.totalKills = 0;
    this.bossSpawned = false;
    this.runStart = 0;
    this.hud.setBoss(false, 0);
    this.refreshObjective();
  }

  private spawnMobs(): void {
    const points = this.world.spawnPoints.filter(point => point.kind === 'fallen' || point.kind === 'archer');
    this.enemies.spawnMobs(points);
  }

  private togglePause(): void {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.input.exitLock();
      this.input.clear();
      this.hud.showPause();
    } else if (this.state === 'paused') {
      // ESC 退出锁定会先触发 onLockLost 暂停，同一次按键不应立即恢复
      if (performance.now() - this.lockLostAt < 300) return;
      this.resume();
    }
  }

  private resume(): void {
    if (this.state !== 'paused') return;
    this.hud.hidePause();
    this.hud.closeShop();
    this.state = 'playing';
    this.input.clear();
    this.input.requestLock();
  }

  private respawn(): void {
    this.hud.hideDeath();
    this.player.reset(CAMP_SPAWN, 0);
    this.player.applyToCamera(this.camera);
    this.state = 'playing';
    this.input.clear();
    this.input.requestLock();
    this.hud.toast('女祭司把你从血月下拉了回来');
    this.refreshObjective();
  }

  private openShop(): void {
    if (this.world.zoneAt(this.player.position.z) !== 'camp') {
      this.hud.toast('只能在营地购买');
      this.sfx.deny();
      return;
    }
    if (this.state === 'idle') return;
    this.state = 'paused';
    this.input.exitLock();
    this.input.clear();
    this.hud.hidePause();
    this.hud.openShop(this.gold, id => this.isOwned(id), this.potions);
  }

  private closeShop(): void {
    this.hud.closeShop();
    if (this.state === 'paused') {
      this.state = 'playing';
      this.input.clear();
      this.input.requestLock();
    }
  }

  private isOwned(id: ShopItemId): boolean {
    if (id === 'smg') return this.arsenal.hasWeapon('smg');
    if (id === 'ak') return this.arsenal.hasWeapon('ak');
    return false;
  }

  private buy(id: ShopItemId): void {
    const item = SHOP_ITEMS.find(entry => entry.id === id);
    if (!item) return;
    if (this.gold < item.price) {
      this.sfx.deny();
      return;
    }
    if (item.weapon) {
      if (this.arsenal.hasWeapon(item.weapon)) return;
      this.arsenal.unlock(item.weapon);
    }
    if (item.ammo) this.arsenal.giveAmmo(item.ammo.weapon, item.ammo.count);
    if (item.potion) {
      if (this.potions >= MAX_POTIONS) {
        this.hud.toast('药剂携带已满');
        this.sfx.deny();
        return;
      }
      this.potions += 1;
    }
    this.gold -= item.price;
    this.sfx.buy();
    this.hud.setGold(this.gold);
    this.hud.setPotions(this.potions);
    this.hud.openShop(this.gold, key => this.isOwned(key), this.potions);
    this.hud.toast(`购买了 ${item.name}`);
    this.save();
  }

  private usePotion(): void {
    if (this.potions <= 0) {
      this.sfx.deny();
      this.hud.toast('没有治疗药剂了');
      return;
    }
    if (this.player.hp >= this.player.maxHp) {
      this.hud.toast('生命已满');
      return;
    }
    this.potions -= 1;
    this.player.heal(POTION_HEAL);
    this.hud.setPotions(this.potions);
    this.hud.setHp(this.player.hp, this.player.maxHp);
    this.sfx.buy();
    this.hud.toast(`喝下药剂，恢复 ${POTION_HEAL} 点生命`);
    this.save();
  }

  private handleKeyPress(code: string): void {
    if (this.state === 'idle' || this.state === 'result' || this.state === 'dead') return;
    if (code === 'KeyB') {
      if (this.state === 'paused' && this.hud.shopOpen) this.closeShop();
      else this.openShop();
      return;
    }
    if (this.state !== 'playing') return;
    if (code === 'KeyE') {
      this.interact();
      return;
    }
    if (code === 'KeyR') {
      this.arsenal.startReload();
      this.sfx.reload();
      return;
    }
    if (code === 'KeyF') {
      this.usePotion();
      return;
    }
    if (code === 'Digit1') this.selectWeapon('knife');
    if (code === 'Digit2') this.selectWeapon('pistol');
    if (code === 'Digit3') {
      const primary = this.arsenal.hasWeapon('ak') ? 'ak' : this.arsenal.hasWeapon('smg') ? 'smg' : null;
      if (!primary) {
        this.hud.toast('还没有主武器，去营地商店买一把');
        this.sfx.deny();
        return;
      }
      this.selectWeapon(primary);
    }
  }

  private selectWeapon(id: WeaponId): void {
    if (!this.arsenal.hasWeapon(id)) {
      this.hud.toast(`还没有 ${WEAPONS[id].name}`);
      this.sfx.deny();
      return;
    }
    if (this.arsenal.select(id)) this.sfx.click();
  }

  private interact(): void {
    const distance = this.distanceTo(this.world.priestPos);
    const merchantDistance = this.distanceTo(this.world.merchantPos);
    if (distance < 3.6) {
      if (this.phase === 'briefing') {
        this.phase = 'hunt';
        this.runStart = performance.now();
        this.hud.toast('任务已接取：清剿鲜血荒原的怪物');
        this.sfx.buy();
        this.refreshObjective();
      } else if (this.phase === 'return') {
        this.finishRun();
      } else if (this.phase === 'done') {
        this.hud.toast('血母鸡已死，营地暂时安全了');
      } else {
        this.hud.toast('去北门，穿过鲜血荒原');
      }
      return;
    }
    if (merchantDistance < 3.6) {
      this.openShop();
      return;
    }
    if (Math.abs(this.player.position.z - -110) < 7 && !this.world.gate.opened) {
      this.hud.toast('铁门被血雾封住了，先清剿荒原上的怪物');
      this.sfx.deny();
    }
  }

  private distanceTo(target: THREE.Vector3): number {
    return Math.hypot(this.player.position.x - target.x, this.player.position.z - target.z);
  }

  private handleKill(enemy: Enemy): void {
    this.totalKills += 1;
    this.fx.deathBurst(enemy.group.position);
    this.gold += enemy.config.gold;
    this.hud.setGold(this.gold);
    this.sfx.coin();
    if (enemy.kind === 'fallen' || enemy.kind === 'archer') {
      this.mobKills += 1;
      this.refreshObjective();
      if (this.mobKills >= KILL_TARGET && this.phase === 'hunt') {
        this.phase = 'graveyard';
        this.world.gate.open();
        this.hud.toast('血雾退去，墓园铁门开了');
        this.refreshObjective();
      }
    }
    this.save();
  }

  private handleBossDeath(): void {
    this.phase = 'return';
    this.hud.setBoss(false, 0);
    this.hud.toast('血母鸡倒下了，回营地找女祭司领赏');
    this.sfx.victory();
    this.refreshObjective();
  }

  private handleDeath(): void {
    this.state = 'dead';
    this.input.exitLock();
    this.input.clear();
    this.hud.showDeath();
  }

  private finishRun(): void {
    this.phase = 'done';
    this.state = 'result';
    this.runTimeMs = this.runStart > 0 ? Math.max(0, Math.round(performance.now() - this.runStart)) : 0;
    const seconds = (this.runTimeMs / 1000).toFixed(1);
    this.hud.setHudVisible(false);
    this.hud.setBoss(false, 0);
    this.hud.openResult([
      ['用时', `${seconds} 秒`],
      ['击杀', String(this.totalKills)],
      ['死亡', String(this.player.deaths)],
      ['金币', String(Math.floor(this.gold))],
    ], true);
    this.input.exitLock();
    this.onRunComplete({
      timeMs: this.runTimeMs,
      kills: this.totalKills,
      deaths: this.player.deaths,
      cleared: true,
    });
    this.save();
    this.refreshObjective();
  }

  private updateQuest(): void {
    if (this.phase === 'graveyard' && this.world.zoneAt(this.player.position.z) === 'arena') {
      this.phase = 'boss';
      if (!this.bossSpawned) {
        this.bossSpawned = true;
        this.enemies.spawnBoss(this.world.bossPoint.x, this.world.bossPoint.z);
      }
      this.hud.setBoss(true, 1);
      this.refreshObjective();
    }
    if (this.phase === 'boss') {
      const boss = this.enemies.boss;
      if (boss) this.hud.setBoss(boss.alive, this.enemies.bossHealthRatio());
    }
    this.updatePrompt();
  }

  private updatePrompt(): void {
    if (this.phase === 'briefing' && this.distanceTo(this.world.priestPos) < 3.6) {
      this.hud.setPrompt('E| 与女祭司交谈：接取任务');
      return;
    }
    if (this.phase === 'return' && this.distanceTo(this.world.priestPos) < 3.6) {
      this.hud.setPrompt('E| 交付任务：领取奖励');
      return;
    }
    if (this.distanceTo(this.world.merchantPos) < 3.6) {
      this.hud.setPrompt('E| 黑市商人：买枪与补给');
      return;
    }
    if (!this.world.gate.opened && Math.abs(this.player.position.z - -110) < 8) {
      this.hud.setPrompt('墓园铁门| 被血雾封住');
      return;
    }
    this.hud.setPrompt(null);
  }

  private refreshObjective(): void {
    const progress = this.phase === 'boss' ? '' : `击杀 ${Math.min(this.mobKills, KILL_TARGET)}/${KILL_TARGET}`;
    const bodies: Record<Phase, string> = {
      briefing: '去营地中央的火堆旁找女祭司接取悬赏',
      hunt: '出北门，穿过鲜血荒原清剿怪物',
      graveyard: '墓园铁门已开，穿过墓地去血巢',
      boss: '杀死血母鸡',
      return: '回营地找女祭司领赏',
      done: '任务完成，营地暂时安全',
    };
    this.hud.setObjective('消灭血母鸡', bodies[this.phase], this.phase === 'briefing' ? '' : progress);
  }

  private update(dt: number): void {
    const mouse = this.input.consumeMouse();
    if (mouse.dx !== 0 || mouse.dy !== 0) this.player.look(mouse.dx, mouse.dy);
    // 未锁定鼠标时：光标越靠画面边缘，转向越快（等效于把鼠标推向桌面边缘继续转身）
    const steer = this.input.getSteer();
    if (steer.x !== 0 || steer.y !== 0) this.player.look(steer.x * 640 * dt, steer.y * 520 * dt);

    this.player.update(dt, this.input, this.world.walls, this.world.circles);

    const fire = this.arsenal.update(dt, this.player, this.input, {
      enemies: this.enemies,
      blockers: this.world.blockers,
      sfx: this.sfx,
    }, mouse);
    if (fire?.hit && fire.point) {
      this.hud.hitmarker(fire.head);
      this.fx.hitBlood(fire.point, fire.head);
    }
    if (fire) {
      this.fx.shake(0.1);
      this.camera.getWorldDirection(this.aimDirection);
      this.muzzlePoint.copy(this.camera.position).addScaledVector(this.aimDirection, 0.75);
      this.muzzlePoint.y -= 0.14;
      this.tracerEnd.copy(fire.point ?? this.camera.position.clone().addScaledVector(this.aimDirection, 55));
      this.fx.tracer(this.muzzlePoint, this.tracerEnd);
    }

    this.enemies.update(dt, this.player, {
      onPlayerDamage: (_amount, died) => {
        this.hud.damageFlash();
        this.fx.shake(0.6);
        this.hud.setHp(this.player.hp, this.player.maxHp);
        if (died) this.handleDeath();
      },
      onBossEngaged: () => {
        if (this.phase === 'boss') this.hud.setBoss(true, this.enemies.bossHealthRatio());
      },
    });

    this.player.applyToCamera(this.camera);
    this.fx.update(dt);
    this.fx.applyShake(this.camera);
    this.updateQuest();
    this.hud.tick(dt);

    this.hudTimer += dt;
    if (this.hudTimer > 0.08) {
      this.hudTimer = 0;
      this.refreshLiveHud();
    }
  }

  private refreshLiveHud(): void {
    const config = WEAPONS[this.arsenal.current];
    const state = this.arsenal.states[this.arsenal.current];
    this.hud.setHp(this.player.hp, this.player.maxHp);
    this.hud.setAmmo(
      config.name,
      state.mag,
      state.reserve,
      config.kind === 'gun',
      config.slot,
      this.arsenal.hasWeapon('smg') || this.arsenal.hasWeapon('ak'),
    );
    this.hud.setGold(this.gold);
    this.hud.setPotions(this.potions);
    const spread = (config.spread + this.player.speedFactor * 0.02) * 620;
    this.hud.setSpread(spread);
  }

  private animate = () => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.state === 'playing') this.update(dt);
    else {
      this.hud.tick(dt);
      this.input.consumeMouse();
    }
    this.world.update(dt);
    // 跟随玩家的近身补光，保证暗场里能看清脚下与面前的敌人
    this.playerLight.position.copy(this.camera.position);
    this.playerLight.position.y += 0.4;
    const wantCursor = this.state === 'playing' ? 'none' : 'default';
    if (wantCursor !== this.cursorMode) {
      this.cursorMode = wantCursor;
      this.container.style.cursor = wantCursor;
    }
    this.renderer.clear();
    this.renderer.render(this.world.scene, this.camera);
    if (this.state !== 'idle' && this.state !== 'result') {
      this.renderer.getSize(this.viewSize);
      this.arsenal.render(this.renderer, this.viewSize.x / Math.max(1, this.viewSize.y));
    }
  };

  private readonly viewSize = new THREE.Vector2();

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.input.dispose();
    this.sfx.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
