import { SHOP_ITEMS, type ShopItem, type ShopItemId } from '../../shared/game-config.js';

/** DOM HUD 与各个覆盖层（开始 / 暂停 / 商店 / 结算 / 死亡）。 */
export interface UiHandlers {
  onStart(): void;
  onResume(): void;
  onRestart(): void;
  onRespawn(): void;
  onShopClose(): void;
  onBuy(id: ShopItemId): void;
  onMuteToggle(): void;
  onLockHelp(): void;
  onPauseShop(): void;
  onResultAgain(): void;
}

function el<T extends HTMLElement>(id: string): T | null {
  const node = document.getElementById(id);
  return node as T | null;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  weaponName: string;
  mag: number;
  reserve: number;
  ammoLabel: string;
  gold: number;
  potions: number;
  spread: number;
  slot: number;
  owned: { knife: boolean; pistol: boolean; primary: boolean };
}

export class Hud {
  private readonly root = el<HTMLDivElement>('hud');
  private readonly hpFill = el<HTMLDivElement>('hp-fill');
  private readonly hpNum = el<HTMLDivElement>('hp-num');
  private readonly hpOrb = el<HTMLDivElement>('hp-orb');
  private readonly weaponName = el<HTMLDivElement>('weapon-name');
  private readonly ammoMag = el<HTMLSpanElement>('ammo-mag');
  private readonly ammoReserve = el<HTMLSpanElement>('ammo-reserve');
  private readonly goldNode = el<HTMLSpanElement>('gold');
  private readonly potionNode = el<HTMLSpanElement>('potions');
  private readonly crosshair = el<HTMLDivElement>('crosshair');
  private readonly objectiveTitle = el<HTMLDivElement>('objective')?.querySelector('.q-title') ?? null;
  private readonly objectiveBody = el<HTMLDivElement>('objective')?.querySelector('.q-body') ?? null;
  private readonly objectiveProgress = el<HTMLDivElement>('objective')?.querySelector('.q-progress') ?? null;
  private readonly prompt = el<HTMLDivElement>('prompt');
  private readonly toastBox = el<HTMLDivElement>('toast');
  private readonly hitNode = el<HTMLDivElement>('hitmarker');
  private readonly damageFlashNode = el<HTMLDivElement>('damage-flash');
  private readonly bossBar = el<HTMLDivElement>('boss-bar');
  private readonly bossFill = el<HTMLDivElement>('boss-bar')?.querySelector<HTMLDivElement>('.boss-fill') ?? null;
  private readonly slots = Array.from(document.querySelectorAll<HTMLSpanElement>('#weapon-slots span'));

  private readonly startScreen = el<HTMLDivElement>('start-screen');
  private readonly pauseScreen = el<HTMLDivElement>('pause-screen');
  private readonly shopScreen = el<HTMLDivElement>('shop-screen');
  private readonly resultScreen = el<HTMLDivElement>('result-screen');
  private readonly deathScreen = el<HTMLDivElement>('death-screen');
  private readonly shopGrid = el<HTMLDivElement>('shop-grid');
  private readonly shopGold = el<HTMLSpanElement>('shop-gold');
  private readonly resultStats = el<HTMLDivElement>('result-stats');
  private readonly resultTitle = el<HTMLHeadingElement>('result-title');
  private readonly resultNote = el<HTMLDivElement>('result-note');
  private readonly muteBtn = el<HTMLButtonElement>('mute-btn');
  private readonly lockNote = el<HTMLDivElement>('lock-note');
  private readonly fatal = el<HTMLDivElement>('fatal');

  private handlers: UiHandlers | null = null;
  private hitTimer = 0;
  private flashTimer = 0;
  private toastId = 0;
  private lastPrompt = '';
  private lastBossRatio = -1;

  bind(handlers: UiHandlers): void {
    this.handlers = handlers;
    el<HTMLButtonElement>('start-btn')?.addEventListener('click', () => handlers.onStart());
    el<HTMLButtonElement>('resume-btn')?.addEventListener('click', () => handlers.onResume());
    el<HTMLButtonElement>('restart-btn')?.addEventListener('click', () => handlers.onRestart());
    el<HTMLButtonElement>('respawn-btn')?.addEventListener('click', () => handlers.onRespawn());
    el<HTMLButtonElement>('shop-close')?.addEventListener('click', () => handlers.onShopClose());
    el<HTMLButtonElement>('result-again')?.addEventListener('click', () => handlers.onResultAgain());
    el<HTMLButtonElement>('pause-shop-btn')?.addEventListener('click', () => handlers.onPauseShop());
    this.muteBtn?.addEventListener('click', () => handlers.onMuteToggle());
    el<HTMLButtonElement>('lock-help')?.addEventListener('click', () => handlers.onLockHelp());
  }

  setMuteLabel(muted: boolean): void {
    if (this.muteBtn) this.muteBtn.textContent = muted ? '音效 关' : '音效 开';
  }

  setProfile(text: string): void {
    const node = el<HTMLDivElement>('profile-line');
    if (node) node.textContent = text;
  }

  showLockNote(): void {
    if (this.lockNote) this.lockNote.style.display = 'block';
  }

  fatalError(message: string): void {
    if (!this.fatal) return;
    this.fatal.innerHTML = '';
    const text = document.createElement('div');
    text.textContent = message;
    const hint = document.createElement('div');
    hint.textContent = '点击任意位置关闭提示';
    hint.style.marginTop = '12px';
    hint.style.fontSize = '12px';
    hint.style.opacity = '0.55';
    this.fatal.append(text, hint);
    this.fatal.style.display = 'flex';
    this.fatal.style.flexDirection = 'column';
    this.fatal.onclick = () => {
      this.fatal!.style.display = 'none';
    };
  }

  setHudVisible(visible: boolean): void {
    this.root?.classList.toggle('hidden', !visible);
  }

  setHp(hp: number, maxHp: number): void {
    if (this.hpFill) this.hpFill.style.height = `${Math.max(0, Math.min(100, (hp / maxHp) * 100))}%`;
    if (this.hpNum) this.hpNum.textContent = String(Math.max(0, Math.round(hp)));
    this.hpOrb?.classList.toggle('low', hp / maxHp <= 0.3);
  }

  setAmmo(name: string, mag: number, reserve: number, isGun: boolean, slot: number, ownedPrimary: boolean): void {
    if (this.weaponName) this.weaponName.textContent = name;
    if (this.ammoMag) this.ammoMag.textContent = isGun ? String(mag) : '—';
    if (this.ammoReserve) this.ammoReserve.textContent = isGun ? `/ ${reserve}` : '';
    this.slots.forEach(node => {
      const nodeSlot = Number(node.dataset.slot);
      node.classList.toggle('on', nodeSlot === slot);
      if (nodeSlot === 3) node.classList.toggle('locked', !ownedPrimary);
    });
  }

  setGold(gold: number): void {
    if (this.goldNode) this.goldNode.textContent = String(Math.floor(gold));
  }

  setPotions(count: number): void {
    if (this.potionNode) this.potionNode.textContent = String(count);
  }

  setObjective(title: string, body: string, progress: string): void {
    if (this.objectiveTitle) this.objectiveTitle.textContent = title;
    if (this.objectiveBody) this.objectiveBody.textContent = body;
    if (this.objectiveProgress) this.objectiveProgress.textContent = progress;
  }

  setPrompt(text: string | null): void {
    if (!this.prompt) return;
    const value = text ?? '';
    if (value === this.lastPrompt) return;
    this.lastPrompt = value;
    if (!value) {
      this.prompt.hidden = true;
      return;
    }
    this.prompt.hidden = false;
    this.prompt.innerHTML = '';
    const [first, ...rest] = value.split('|');
    const key = document.createElement('b');
    key.textContent = first;
    this.prompt.append(key, document.createTextNode(rest.join('')));
  }

  toast(text: string): void {
    if (!this.toastBox) return;
    const node = document.createElement('div');
    node.textContent = text;
    const id = this.toastId += 1;
    node.dataset.id = String(id);
    this.toastBox.append(node);
    window.setTimeout(() => node.remove(), 2600);
  }

  setSpread(pixels: number): void {
    this.crosshair?.style.setProperty('--spread', `${Math.min(18, 3 + pixels).toFixed(1)}px`);
  }

  hitmarker(head: boolean): void {
    if (!this.hitNode) return;
    this.hitNode.classList.remove('on', 'head');
    void this.hitNode.offsetWidth;
    this.hitNode.classList.add('on');
    if (head) this.hitNode.classList.add('head');
    this.hitTimer = 0.2;
  }

  damageFlash(): void {
    if (!this.damageFlashNode) return;
    this.damageFlashNode.classList.add('on');
    this.flashTimer = 0.12;
  }

  setBoss(visible: boolean, ratio: number): void {
    if (!this.bossBar) return;
    if (this.bossBar.hidden === visible) this.bossBar.hidden = !visible;
    const rounded = Math.round(Math.max(0, Math.min(1, ratio)) * 500) / 500;
    if (rounded !== this.lastBossRatio) {
      this.lastBossRatio = rounded;
      if (this.bossFill) this.bossFill.style.width = `${rounded * 100}%`;
      this.bossBar.classList.toggle('low', rounded <= 0.5);
    }
  }

  tick(dt: number): void {
    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
      if (this.hitTimer <= 0) this.hitNode?.classList.remove('on', 'head');
    }
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.damageFlashNode?.classList.remove('on');
    }
  }

  showStart(): void {
    if (this.startScreen) this.startScreen.hidden = false;
  }

  hideStart(): void {
    if (this.startScreen) this.startScreen.hidden = true;
  }

  showPause(): void {
    if (this.pauseScreen) this.pauseScreen.hidden = false;
  }

  hidePause(): void {
    if (this.pauseScreen) this.pauseScreen.hidden = true;
  }

  showDeath(): void {
    if (this.deathScreen) this.deathScreen.hidden = false;
  }

  hideDeath(): void {
    if (this.deathScreen) this.deathScreen.hidden = true;
  }

  openShop(gold: number, isOwned: (id: ShopItemId) => boolean, potions: number): void {
    if (this.shopGold) this.shopGold.textContent = String(Math.floor(gold));
    if (this.shopGrid) {
      this.shopGrid.innerHTML = '';
      for (const item of SHOP_ITEMS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'shop-item';
        button.dataset.item = item.id;
        const owned = isOwned(item.id);
        const affordable = gold >= item.price && !owned;
        button.disabled = !affordable;
        const row = document.createElement('div');
        row.className = 'row';
        const name = document.createElement('span');
        name.className = 'nm';
        name.textContent = item.name;
        const price = document.createElement('span');
        price.className = 'pr';
        if (owned) {
          price.textContent = '已持有';
          price.classList.add('owned');
        } else {
          price.textContent = `${item.price} 金`;
        }
        row.append(name, price);
        const desc = document.createElement('div');
        desc.className = 'ds';
        desc.textContent = item.desc;
        button.append(row, desc);
        if (item.potion) {
          const extra = document.createElement('div');
          extra.className = 'ds';
          extra.textContent = `当前 ${potions} 瓶`;
          button.append(extra);
        }
        if (!owned) button.addEventListener('click', () => {
          this.handlers?.onBuy(item.id);
        });
        this.shopGrid.append(button);
      }
    }
    if (this.shopScreen) this.shopScreen.hidden = false;
  }

  closeShop(): void {
    if (this.shopScreen) this.shopScreen.hidden = true;
  }

  get shopOpen(): boolean {
    return Boolean(this.shopScreen && !this.shopScreen.hidden);
  }

  openResult(stats: Array<[string, string]>, cleared: boolean): void {
    if (this.resultTitle) this.resultTitle.textContent = cleared ? '血母鸡已死' : '任务未完成';
    if (this.resultNote) this.resultNote.textContent = cleared ? '女祭司收下了血母鸡的头，营地又一次熬过了血月。' : '你回到了营地，但血巢还在。';
    if (this.resultStats) {
      this.resultStats.innerHTML = '';
      for (const [label, value] of stats) {
        const row = document.createElement('div');
        const key = document.createElement('span');
        key.textContent = label;
        const val = document.createElement('span');
        val.textContent = value;
        row.append(key, val);
        this.resultStats.append(row);
      }
    }
    if (this.resultScreen) this.resultScreen.hidden = false;
  }

  closeResult(): void {
    if (this.resultScreen) this.resultScreen.hidden = true;
  }

  closeAllScreens(): void {
    this.hideStart();
    this.hidePause();
    this.closeShop();
    this.closeResult();
    this.hideDeath();
  }

  itemDisabled(id: ShopItemId): void {
    const button = this.shopGrid?.querySelector<HTMLButtonElement>(`[data-item="${id}"]`);
    if (button) button.disabled = true;
  }

  itemOwned(id: ShopItemId): void {
    const button = this.shopGrid?.querySelector<HTMLButtonElement>(`[data-item="${id}"]`);
    if (!button) return;
    button.disabled = true;
    const price = button.querySelector<HTMLSpanElement>('.pr');
    if (price) {
      price.textContent = '已持有';
      price.classList.add('owned');
    }
  }

  shopItem(id: ShopItemId): ShopItem | undefined {
    return SHOP_ITEMS.find(item => item.id === id);
  }
}
