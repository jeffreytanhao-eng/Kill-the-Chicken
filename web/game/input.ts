const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/**
 * 键鼠输入：优先 Pointer Lock（CS 式鼠标视角）；
 * 端内沙箱若禁止锁定，则退化为“鼠标直接移动即转视角”（光标贴边自动持续转向）。
 */
export class Input {
  readonly keys = new Set<string>();
  readonly buttons = new Set<number>();
  locked = false;
  lockBlocked = false;
  dragging = false;
  onPause?: () => void;
  onKeyPress?: (code: string) => void;
  onLockBlocked?: () => void;
  /** 锁定被释放（ESC / 切窗），游戏应自动暂停。 */
  onLockLost?: () => void;

  private readonly element: HTMLElement;
  private deltaX = 0;
  private deltaY = 0;
  private lastX = 0;
  private lastY = 0;
  private pointerX = 0;
  private pointerY = 0;
  private pointerInside = false;
  private hasPointer = false;
  private lockTimer: number | undefined;
  private lastLockAttempt = 0;
  private disposed = false;

  private readonly handleKeyDown = (event: KeyboardEvent) => {
    if (event.code === 'Escape') {
      this.onPause?.();
      return;
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(event.code)) {
      event.preventDefault();
    }
    if (!this.keys.has(event.code)) this.onKeyPress?.(event.code);
    this.keys.add(event.code);
  };

  private readonly handleKeyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.code);
  };

  private readonly handleBlur = () => {
    this.keys.clear();
    this.buttons.clear();
    this.dragging = false;
  };

  private readonly handleMouseMove = (event: MouseEvent) => {
    const rect = this.element.getBoundingClientRect();
    this.pointerX = event.clientX - rect.left;
    this.pointerY = event.clientY - rect.top;
    this.pointerInside = true;
    if (!this.hasPointer) {
      this.hasPointer = true;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      return;
    }
    if (this.locked) {
      this.deltaX += event.movementX;
      this.deltaY += event.movementY;
      return;
    }
    // 未锁定鼠标时同样直接用移动量转视角（CS 式），拖动只是保证光标到边界后仍能继续小幅微调
    const moveX = event.clientX - this.lastX;
    const moveY = event.clientY - this.lastY;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.deltaX += clamp(moveX, -140, 140);
    this.deltaY += clamp(moveY, -140, 140);
  };

  private readonly handleMouseEnter = (event: MouseEvent) => {
    this.pointerInside = true;
    this.hasPointer = true;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
  };

  private readonly handleMouseLeave = () => {
    this.pointerInside = false;
  };

  private readonly handleMouseDown = (event: MouseEvent) => {
    event.preventDefault();
    if (event.button === 0) {
      this.buttons.add(0);
      // 每次点击都尝试锁定（浏览器可能因手势不足等原因暂时拒绝，不应永久禁用）
      if (!this.locked) this.requestLock();
    } else if (event.button === 2) {
      this.buttons.add(2);
      this.dragging = true;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
    }
    this.element.focus?.();
  };

  private readonly handleMouseUp = (event: MouseEvent) => {
    this.buttons.delete(event.button);
    if (event.button === 2) this.dragging = false;
  };

  private readonly handleContextMenu = (event: Event) => {
    event.preventDefault();
  };

  private readonly handleLockChange = () => {
    const wasLocked = this.locked;
    this.locked = document.pointerLockElement === this.element;
    if (this.locked) {
      window.clearTimeout(this.lockTimer);
      this.lockBlocked = false;
    } else if (wasLocked) {
      // 锁定被释放：ESC、切窗或系统弹窗。让游戏进入暂停，避免视角失控。
      this.onLockLost?.();
    }
  };

  private readonly handleLockError = () => {
    this.lockBlocked = true;
    this.onLockBlocked?.();
  };

  constructor(element: HTMLElement) {
    this.element = element;
    element.setAttribute('tabindex', '0');
    element.style.outline = 'none';
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    element.addEventListener('mousemove', this.handleMouseMove);
    element.addEventListener('mouseenter', this.handleMouseEnter);
    element.addEventListener('mouseleave', this.handleMouseLeave);
    element.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    element.addEventListener('contextmenu', this.handleContextMenu);
    document.addEventListener('pointerlockchange', this.handleLockChange);
    document.addEventListener('pointerlockerror', this.handleLockError);
    element.focus?.();
  }

  /**
   * 请求鼠标锁定（CS 式原始输入）。优先 unadjustedMovement（关闭系统鼠标加速），
   * 不支持时回退到普通锁定。1 秒冷却避免浏览器的重复请求限制。
   */
  requestLock(): void {
    const now = performance.now();
    if (now - this.lastLockAttempt < 1000) return;
    this.lastLockAttempt = now;

    const target = this.element as HTMLElement & {
      requestPointerLock?: (options?: { unadjustedMovement?: boolean }) => Promise<void> | void;
    };
    if (typeof target.requestPointerLock !== 'function') {
      this.lockBlocked = true;
      this.onLockBlocked?.();
      return;
    }

    const fallback = (): void => {
      try {
        const result = target.requestPointerLock!();
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch(() => this.handleLockError());
        }
      } catch {
        this.handleLockError();
      }
    };

    try {
      const result = target.requestPointerLock({ unadjustedMovement: true });
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => fallback());
      }
    } catch {
      // 旧浏览器不接受 options 参数
      fallback();
    }

    window.clearTimeout(this.lockTimer);
    this.lockTimer = window.setTimeout(() => {
      if (!this.locked) {
        this.lockBlocked = true;
        this.onLockBlocked?.();
      }
    }, 900);
  }

  exitLock(): void {
    if (document.pointerLockElement === this.element) document.exitPointerLock?.();
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  isMouseDown(button: number): boolean {
    return this.buttons.has(button);
  }

  consumeMouse(): { dx: number; dy: number } {
    const result = { dx: this.deltaX, dy: this.deltaY };
    this.deltaX = 0;
    this.deltaY = 0;
    return result;
  }

  /**
   * 光标离心偏移（-1..1，带死区）。未锁定鼠标时用它做“贴边持续转向”，
   * 效果接近 CS 里把鼠标推到桌面边缘后继续转身。
   */
  getSteer(): { x: number; y: number } {
    if (this.locked || !this.pointerInside) return { x: 0, y: 0 };
    const rect = this.element.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return { x: 0, y: 0 };
    const nx = (this.pointerX - rect.width / 2) / (rect.width / 2);
    const ny = (this.pointerY - rect.height / 2) / (rect.height / 2);
    const shape = (value: number): number => {
      const abs = Math.abs(clamp(value, -1, 1));
      if (abs < 0.16) return 0;
      return Math.sign(value) * Math.min(1, (abs - 0.16) / 0.44);
    };
    return { x: shape(nx), y: shape(ny) };
  }

  clear(): void {
    this.keys.clear();
    this.buttons.clear();
    this.deltaX = 0;
    this.deltaY = 0;
    this.dragging = false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.clearTimeout(this.lockTimer);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.element.removeEventListener('mousemove', this.handleMouseMove);
    this.element.removeEventListener('mouseenter', this.handleMouseEnter);
    this.element.removeEventListener('mouseleave', this.handleMouseLeave);
    this.element.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.element.removeEventListener('contextmenu', this.handleContextMenu);
    document.removeEventListener('pointerlockchange', this.handleLockChange);
    document.removeEventListener('pointerlockerror', this.handleLockError);
    this.exitLock();
  }
}
