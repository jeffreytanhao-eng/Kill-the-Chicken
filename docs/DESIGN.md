# 消灭血母鸡 · 项目设计与开发说明

本文档描述《消灭血母鸡》（Kill the Chicken）的整体设计、模块职责、运行机制、资源与构建链路，以及后续扩展时需要遵守的约定。

- 版本：0.1.0
- 引擎：three.js 0.181（WebGL2）
- 语言与工具链：TypeScript 7.0.2、Vite 5.4.21、Node.js ≥ 20、ESLint 8
- 在线预览（私有）：<https://37pur6aje1pklbkw3zf.traesite.cn>

---

## 1. 产品定位

### 1.1 目标

做一个**浏览器里能直接玩、且能嵌进 TRAE App 面板**的 3D 第一人称射击小游戏。题材取自暗黑破坏神 II 第一幕「杀血鸦」，把血鸦替换为「血母鸡」，保留「营地接任务 → 野外清怪 → 开门 → 打 Boss → 回营交差」的经典流程。

### 1.2 必须满足的约束

| 约束 | 来源 | 影响 |
| --- | --- | --- |
| 端内单 HTML ≤ 4 MiB | `@byted-trae/trae-app-tools` 的 `MAX_HTML_BYTES` 校验 | 端内不能内联大模型，只能内联小体积角色资源 |
| 纯静态可托管 | 部署到 traesite 静态站点 | 不能有自建后端、不能依赖服务端渲染 |
| 无外部音频文件 | 体积考虑 | 音效全部用 WebAudio 合成 |
| 端内 iframe 可能禁用 Pointer Lock | TRAE App 沙箱 | 必须提供锁定失败时的降级操作方案 |

### 1.3 为何不用 UE5

UE5 没有官方 Web 导出目标（Epic 在 UE4.23 之后放弃了 HTML5），网页上只能走 Pixel Streaming：需要 GPU 服务器 + 信令服务，端到端约 40–100 ms 延迟，对一个靠鼠标精确瞄准的 FPS 是致命的；同时打包体积从 12 MB 级跳到 GB 级，也无法塞进 App 面板。UE5 的优势（Lumen、Nanite、成熟的关卡与动画编辑器）属于「PC 独立端游」这种交付形态，与本项目的交付通道不匹配。因此维持 three.js，画质提升走「后处理 + 更高质量资产」的路线。

---

## 2. 总体架构

### 2.1 运行时分層

```
                 ┌──────────────────────────────────────────────┐
                 │  web/main.ts（启动引导）                      │
                 │  预加载角色/道具 → new Game → 战绩上报分流     │
                 └───────────────┬──────────────────────────────┘
                                 │
                 ┌───────────────▼──────────────────────────────┐
                 │  web/game/game.ts（编排层）                   │
                 │  renderer / camera / 主循环 / 任务状态机       │
                 │  经济系统 / 键位分发 / HUD 刷新节流            │
                 └──┬───────┬────────┬────────┬────────┬────────┘
                    │       │        │        │        │
        ┌───────────▼─┐ ┌───▼────┐ ┌─▼──────┐ ┌▼──────┐ ┌▼──────┐
        │  world.ts   │ │player  │ │weapons │ │enemies│ │  fx   │
        │ 场景/碰撞/门 │ │控制器  │ │开火/枪 │ │AI/命中│ │粒子   │
        └─────────────┘ └────────┘ └────────┘ └───────┘ └───────┘
                    │                    │        │
        ┌───────────▼──────────┐  ┌──────▼────────▼───────┐
        │ props.ts / actors.ts │  │ models.ts（程序化兜底）│
        │ 外部 GLB 加载与归一化 │  │ textures.ts / audio.ts │
        └──────────────────────┘  └───────────────────────┘
                                 │
                 ┌───────────────▼──────────────────────────────┐
                 │  shared/game-config.ts（纯数值，前后端共用）   │
                 └──────────────────────────────────────────────┘
```

### 2.2 模块职责

| 模块 | 职责 | 不做什么 |
| --- | --- | --- |
| `web/main.ts` | 解析内联角色资源、预加载道具、创建 `Game`、连接 TRAE 宿主或本地存档 | 不含玩法逻辑 |
| `web/game/game.ts` | 渲染器与主循环、相机、任务阶段机、金币与药剂、键位分发、HUD 节流刷新 | 不实现 AI、不实现建模 |
| `world.ts` | 静态场景、光照、天空、碰撞体、门与区域划分 | 不持有敌人和玩家状态 |
| `player.ts` | 移动、跳跃、碰撞解算、后坐、镜头摇晃 | 不处理输入事件本身 |
| `input.ts` | 键盘/鼠标事件、Pointer Lock、锁定失败降级与边缘转向 | 不解释按键语义 |
| `weapons.ts` | 视图模型渲染、开火判定、散布/后坐、换弹、弹药状态 | 不决定敌人掉多少金币 |
| `enemies.ts` | 敌人与 Boss 状态机、抛射物、射线与近战命中 | 不管 UI 与结算 |
| `actors.ts` | 角色 GLB（内联或 fetch）加载、材质转换、骨骼动画片段映射 | 不管摆放位置 |
| `props.ts` | 场景 GLB 多清单加载、按 `height_m` 归一化、动画道具 | 不管哪些道具需要碰撞 |
| `models.ts` | 全部程序化兜底模型与材质工具 | 不加载外部文件 |
| `fx.ts` | GPU 粒子池、地面血迹、曳光、镜头震动 | 不产生伤害 |
| `hud.ts` | DOM HUD 与覆盖层读写 | 不持有游戏状态 |
| `audio.ts` | WebAudio 合成音效 | 不加载音频文件 |
| `shared/game-config.ts` | 武器/敌人/商店/任务的唯一数值来源 | 不引入 three 或 DOM |

**关键约定**：`shared/` 下不允许出现 three.js 或浏览器 API，因为 `server/main.ts` 会引用它生成 MCP 工具的回答。

---

## 3. 主循环与数据流

### 3.1 帧循环

`Game.animate` 用 `requestAnimationFrame` 驱动，`dt` 被钳制在 50 ms 以内，避免切后台回来后出现大步长穿透。

```
每帧：
  dt = min(0.05, clock.getDelta())
  if state === 'playing':
      mouse = input.consumeMouse()
      player.look(mouse)                       // 鼠标转向
      player.look(input.getSteer() * dt * …)   // 未锁定时的边缘持续转向
      player.update(dt, input, walls, circles) // 移动 + 碰撞
      fire = arsenal.update(dt, player, input, {enemies, blockers, sfx}, mouse)
      if fire.hit: hud.hitmarker(); fx.hitBlood()
      if fire:     fx.shake(); fx.tracer(muzzle → hit)
      enemies.update(dt, player, hooks)        // AI + 抛射物 + 死亡清理
      player.applyToCamera(camera)
      fx.update(dt); fx.applyShake(camera)
      updateQuest()                            // 阶段推进 + Boss 血条 + 交互提示
  world.update(dt)                             // 火焰闪烁、云漂移、NPC 摆动
  playerLight.position = camera.position       // 近身补光跟随
  renderer.clear()
  renderer.render(world.scene, camera)         // Pass 1：世界
  if 需要显示武器：
      arsenal.render(renderer, aspect)         // Pass 2：武器视图
```

### 3.2 双 pass 渲染

武器视图是独立的 `Scene` + `PerspectiveCamera(58°, 0.01, 12)`，每帧 `clearDepth()` 后单独渲染。这样枪械永远画在世界之上，不会因为贴墙被裁切，也不需要为视图模型单独做碰撞。

代价是 `renderer.autoClear = false`，清屏改为手动，否则第二遍 `render()` 会把世界画面擦掉。

### 3.3 状态机

游戏有两条正交的状态线：

```
任务阶段 Phase : briefing → hunt → graveyard → boss → return → done
运行状态 State : idle → playing ⇄ paused / dead / result
```

| Phase | 进入条件 | 退出条件 |
| --- | --- | --- |
| `briefing` | 开局 / 重置 | 与女祭司交互（`E`） |
| `hunt` | 接取任务 | 堕落者 + 弓手击杀数 ≥ 8 |
| `graveyard` | 击杀达标，铁门开启 | 玩家 z ≤ -152（进入血巢） |
| `boss` | 进入血巢，生成 Boss | Boss 死亡 |
| `return` | Boss 死亡 | 回营地与女祭司交互 |
| `done` | 交付完成 | 结算界面点「再来一局」 |

`State` 与 `Phase` 解耦的好处：暂停、死亡、结算不会打乱任务进度，复活后继续当前阶段。

---

## 4. 玩法设计

### 4.1 关卡布局

全部用一个 `World` 类生成，坐标沿 -Z 方向推进：

| 区域 | 坐标区间 | 内容 |
| --- | --- | --- |
| 罗格营地 | z ≥ 6 | 女祭司、黑市商人与摊位、篝火、帐篷、木箱木桶、水井、板车、旗帜、火把 |
| 鲜血荒原 | 6 > z > -110 | 14 棵枯树、18 块岩石、10 段栅栏残骸、两处血巢鸡窝、4 个火盆 |
| 墓园铁门 | z = -110 | 双开木门 + 石柱门框，清剿达标后 `open()` 关闭碰撞体并播放开门动画 |
| 埋骨之地 | -110 > z > -152 | 两侧石墙、26 座墓碑、3 段残墙、中央祭坛与血焰 |
| 血巢 | z ≤ -152 | 入口拱门、20 根环形石柱、血池、骨拱、血巢与 9 颗血卵 |

边界用四面不可见墙封闭（x = ±44，z = 50 / -212）。

### 4.2 玩家

| 参数 | 值 | 位置 |
| --- | --- | --- |
| 碰撞半径 | 0.42 m | `player.ts` |
| 眼高 | 1.68 m | `player.ts` |
| 行走 / 冲刺速度 | 5.4 / 7.8 m/s | `player.ts` |
| 加速度 | 14（离地时 ×0.25） | `player.ts` |
| 重力 / 起跳速度 | 20 / 5.4 | `player.ts` |
| 鼠标灵敏度 | 0.0022 rad/px | `player.ts` |
| 俯仰限制 | ±1.45 rad | `player.ts` |
| 生命上限 | 100 | `player.ts` |

碰撞解算对 AABB 墙做两次「最小推出」，对圆形障碍做径向推出；玩家移动是速度插值（指数衰减）而非直接位移，因此松键后有轻微惯性。

受伤有 0.22 s 无敌帧，避免被一群怪同帧打死。

### 4.3 武器

数值全部在 `shared/game-config.ts` 的 `WEAPONS` 里：

| 武器 | 槽位 | 伤害 | 爆头 | 弹匣 | 备弹 | 射速间隔 | 换弹 | 价格 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 匕首 | 1 | 55 | ×1.5 | — | — | 0.38 s | — | 初始 |
| 手枪 | 2 | 26 | ×2.5 | 20 | 120 | 0.15 s | 1.45 s | 初始 |
| 冲锋枪 | 3 | 18 | ×2.0 | 30 | 180 | 0.075 s | 2.0 s | 800 |
| AK-47 | 3 | 36 | ×2.2 | 30 | 180 | 0.10 s | 2.3 s | 1500 |

**命中判定**

- 枪械：从眼睛沿视线做射线。先对 `blockers`（可阻挡的静态物体）求最近距离，再以该距离截断对敌人的射线，避免隔墙命中。敌人用「身体球 + 头部球」做球体求交，头部半径取 `clamp(0.2, 0.45, 半径 × 0.42)`。
- 匕首：以视线水平投影为中心、`cos(0.85)`（约 ±31.8°）为半角、2.6 m 为半径的扇形判定，命中最近的敌人。

**散布与后坐**

```
spread = 基础散布 + 连发累积 + 移动惩罚(速度系数 × 0.014)
累积   = min(0.09, 累积 + 每发增量)，随时间以 0.055/s 衰减
方向   = 视线 + 圆盘内随机偏移(半径 = sqrt(rand) × spread)
后坐   = pitch 抬枪 + yaw 随机抖动，指数衰减(7/s)
```

AK 的 `recoilPitch` 是冲锋枪的 5 倍，所以连发会明显「抬头」，必须点射。

**视图模型**

优先使用 `web-public/assets/weapons/*.glb`，用 `GLB_POSE` 校准每把枪的位置与朝向；加载失败时回退到 `models.ts` 里的程序化枪械，用 `REST_POSE`。两套坐标系不同，`poseFor(id)` 负责按来源选择。

**弹药状态**

`Arsenal.states` 保存四把枪的 `owned / mag / reserve`，写入 `localStorage` 的 `blood-hen-save-v1`。回营地会调用 `campResupply()`，保证每把已持有的枪至少有一个弹匣的备弹。

### 4.4 敌人与 Boss

| 敌人 | 生命 | 移速 | 伤害 | 索敌 | 攻击距离 | 金币 | 判定半径 | 头部高度 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 堕落者 | 60 | 3.2 | 9 | 19 m | 2 m | 100 | 0.5 | 1.55 |
| 骷髅弓手 | 48 | 2.3 | 11 | 30 m | 26 m | 120 | 0.5 | 1.60 |
| 血鸡 | 14 | 5.4 | 4 | 22 m | 1.4 m | 30 | 0.35 | 0.55 |
| 血母鸡（Boss） | 1500 | 3.6 | 22 | 60 m | 4.2 m | 600 | 1.9 | 3.70 |

**普通敌人状态机**：`idle → chase → windup → attack → chase`，死亡后播放 1.4 s 倒地动画再移除。

- 近战敌人追到 `攻击距离 × 0.75` 停下，蓄力 0.34 s 后出手。
- 弓手保持约 14 m，被贴到 7 m 内会后撤；蓄力 0.5 s 后发射速度 26 m/s 的箭，4 s 后失效。
- 每只怪有 34 m 的牵引半径，超过就被拉回出生点附近，防止全图串联。

**Boss 状态机**：`chase → {windup→charge | volley | summon} → recover → chase`

- 半血进入二阶段：移速 ×1.28，动作间隔缩短，光晕更亮。
- 冲锋：速度 19 m/s，持续 0.55 s，撞到玩家造成一次伤害。
- 血弹：从 3.2 m 高处向玩家方向发射 3 颗（+16°/-16° 偏角）速度 20 的球，单发 14 伤害。
- 召唤：一阶段 3 只、二阶段 4 只血鸡，在 3.2 m 半径内随机落点。
- 近身每 1.3 s 造成 0.75 倍伤害的啄击。
- 战场是以 (0, -188) 为圆心、半径 22 m 的圆，Boss 和玩家都被限制在内。

### 4.5 经济与补给

| 商品 | 价格 | 效果 |
| --- | --- | --- |
| 手枪弹 ×20 | 60 | 补充备弹 |
| 治疗药剂 | 80 | 上限 3 瓶，`F` 使用回复 50 生命 |
| 冲锋枪 | 800 | 解锁并给 30 发弹匣 + 90 发备弹 |
| 冲锋枪弹 ×30 | 100 | 补充备弹 |
| AK-47 | 1500 | 解锁并给 30 发弹匣 + 90 发备弹 |
| AK 弹 ×30 | 140 | 补充备弹 |

初始 600 金，正常打完荒原的 9 只怪能拿到约 900 金，刚好够买冲锋枪加一次补给。

---

## 5. 输入系统

### 5.1 Pointer Lock 优先

1. 调用 `element.requestPointerLock({ unadjustedMovement: true })`，关闭系统鼠标加速，获得 CS 式原始输入。
2. 浏览器不支持参数时捕获异常，退回无参调用。
3. 失败（端内 iframe 常见）时触发 `onLockBlocked`，**不弹窗**，仅显示一行提示。
4. 锁定成功后若被释放（ESC / 切窗），`onLockLost` 触发自动暂停；为避免同一次 ESC 既解锁又立即恢复，暂停逻辑加了 300 ms 冷却。

### 5.2 降级策略

未锁定时仍然可以用鼠标转视角：直接取 `clientX/clientY` 帧间位移（单帧钳制 ±140 px）。同时 `getSteer()` 返回光标相对屏幕中心的归一化偏移，带 0.16 死区，越靠边转向越快，效果接近把鼠标推到桌面边缘继续转身。

方向键也能转视角（2.4 rad/s），作为完全无鼠标时的兜底。

### 5.3 键位语义

`input.ts` 只负责「按下了什么」，语义在 `game.ts` 的 `handleKeyPress` 里解释：`B` 商店、`E` 交互、`R` 换弹、`F` 药剂、`1/2/3` 切武器、`ESC` 暂停。移动键由 `player.update` 每帧轮询。

---

## 6. 渲染与表现

### 6.1 渲染器

| 设置 | 值 | 说明 |
| --- | --- | --- |
| 抗锯齿 | MSAA（`antialias: true`） | 未启用后处理 AA |
| 色调映射 | ACES Filmic，曝光 1.55 | 暗场提亮的主要手段 |
| 像素比 | `min(devicePixelRatio, 1.6)` | 高分屏性能与清晰度折中 |
| 自动清屏 | 关闭 | 双 pass 需要 |
| 主相机 | 76° FOV，0.06–420 | |
| 武器相机 | 58° FOV，0.01–12 | |

### 6.2 光照

- 半球光 + 方向光构成基础环境，`FogExp2(0x1a1726, 0.0092)` 让远处融入血雾。
- 篝火、火把、火盆是 `PointLight`，强度带正弦叠加的闪烁（`world.update`）。
- 血巢有独立的红色 `PointLight`，强度周期性脉动。
- 玩家身上挂一盏 `PointLight(0xffd2ac, 14, 22)` 跟随相机，保证暗处能看清脚边与近身敌人。
- `applyEnvironment()` 用 Canvas 画一张渐变 + 血月的等距柱状图，经 PMREM 生成环境贴图，让金属和皮革有反射而不是「塑料感」。

### 6.3 天空

球体内侧渐变穹顶（紫黑 → 血月地平线）+ 720 颗星点 + 圆形月亮 + 5 层半透明血色云，云以不同速度横向漂移并循环。

### 6.4 特效

| 特效 | 实现 |
| --- | --- |
| 血雾 / 火花 / 火星 | 三个固定容量 GPU 粒子池（320 / 260 / 220），自定义 ShaderMaterial，CPU 更新位置，环形游标分配不产生 GC |
| 地面血迹 | 20 个 `PlaneGeometry` + 程序化 blob 贴图，轮流复用，透明度随时间衰减 |
| 子弹曳光 | 10 条 `Line`，从枪口到命中点，70 ms 内淡出 |
| 镜头震动 | trauma 模型（`trauma² × 0.16`），每帧把偏移增量写回相机，结束后精确归零 |
| 受击闪白 | 遍历敌人材质改 `emissive`，0.12 s 衰减 |
| 枪口火焰 | 视图场景里的一个 Sprite，50 ms 可见 |

粒子池之所以固定容量并复用，是因为在射击游戏里每秒都可能触发命中特效，频繁 `new BufferGeometry` 会造成明显的 GC 抖动。

### 6.5 HUD

HUD 是纯 DOM，不是 WebGL 叠加层：血球、弹药、金币、药剂、任务面板、准星、命中标记、Boss 血条、交互提示、Toast 都在 `web/index.html` 里，`hud.ts` 只做读写。

刷新节流到 80 ms 一次（`refreshLiveHud`），准星扩散由 CSS 变量 `--spread` 控制，避免每帧触发一次 DOM 布局。

---

## 7. 资源管线

### 7.1 两套来源

| 环境 | 角色 | 场景道具 | 实现 |
| --- | --- | --- | --- |
| 端内 TRAE App | `characters.ts` 内联 base64 | 无（程序化兜底） | `preloadActors()` 解 base64 |
| 端外静态站点 | `assets/*.glb` | `assets/**/*.glb` | `fetch` + `GLTFLoader.parse` |

`props.ts` 会并发拉取五份清单：

```
assets/props/manifest.json
assets/npc/manifest.json
assets/npc2/manifest.json
assets/scenery/manifest.json
assets/weapons/manifest.json
```

每条记录形如：

```json
{ "file": "dead_tree.glb", "name": "Gnarled Tree", "author": "Meemoe_",
  "license": "cc-by", "source_uid": "7bdf…", "bytes": 363480,
  "height_m": 5.0, "size": [3.5, 5.0, 3.5] }
```

### 7.2 归一化规则

`createProp(file)` 返回的是**包装节点**，不直接返回模型本身，避免覆盖调用方设置的位置：

1. 若设置了 `height_m`，按包围盒高度缩放到目标高度。
2. 水平居中到原点，底部贴地（`-box.min.y`）。
3. **蒙皮网格跳过缩放**（见 7.3）。
4. 用 `SkeletonUtils.clone` 克隆，保证每个实例的骨骼独立。

### 7.3 已踩过的坑（重要）

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| NPC 被放大几十倍，玩家站在巨人的脚边 | `Box3.setFromObject` 对 `SkinnedMesh` 返回几何局部空间包围盒，与世界矩阵缩放不一致，运行时二次缩放会翻倍放大 | 蒙皮模型跳过运行时缩放，高度改在资源侧离线规范化 |
| 枯树只有 0.05 m、残墙 4.45 m、拱门侧躺 90° | 离线脚本只读了原始几何坐标，忽略节点变换矩阵 | 用世界矩阵遍历顶点重算 bbox，必要时先转动 90° 再归一化 |
| 血鸡 0.20 m、Boss 0.77 m，与判定半径严重不符 | 缩放系数按错误基准（9.75）计算 | 公鸡资源实高约 2.09 单位，改为小鸡 0.26、Boss 1.7（约 3.55 m），对齐半径 1.9 / 头高 3.7 |
| 尸鬼整只全黑 | 源模型用 `MeshBasicMaterial`，在暗场里不受光照 | 转成 `MeshStandardMaterial`，把贴图同时接到 `map` 与 `emissiveMap`，`emissiveIntensity` 0.42 |
| 量化网格量出的高度是 65534 | `KHR_mesh_quantization` 让顶点是整数量化坐标 | 这类模型不依赖离线测量，只做人工校准 |

**结论**：凡是蒙皮或量化模型，尺寸必须在资源侧用世界矩阵离线测量后再写进 manifest，不要指望运行时的 `Box3`。

### 7.4 动画片段映射

`actors.ts` 按角色类型挑片段，名字对不上就留空（退化为静止）：

| 角色 | idle | move | attack | death |
| --- | --- | --- | --- | --- |
| 骷髅战士 | `Idle` / `Idle_B` | `Running_A` / `Walking_A` | `1H_Melee_Attack_Chop` | `Death_A` / `Death_B` |
| 骷髅弓手（rogue） | 同上 | 同上 | `1H_Ranged_Shoot` | 同上 |
| 公鸡 | `chik\|chikWalk` / `chik\|eat` | `chik\|chikRun` | — | — |
| 尸鬼（brute） | `ghoul_idle1/2` | `ghoul_run1` / `ghoul_walk1` | `ghoul_attack1/2` | `ghoul_death1/2` |
| 幽魂（shooter） | `wraith_idle1` | `wraith_run1` / `wraith_walk1` | `wraith_attack1` | `wraith_death1` |

`enemies.syncAnimation` 根据 AI 状态切片段：`attack`/`windup`/`volley` → 攻击动作（一次性播放），`chase`/`charge` → 移动动作，其余 → idle；死亡统一走 `death`。

---

## 8. 构建与部署

### 8.1 两条构建链路

```
npm run build        → lint + typecheck + trae-app build → dist/index.html（≤4 MiB）
npm run build:web    → vite build                        → site/（外部 GLB）
```

### 8.2 端外构建的三个自定义插件

`vite.config.ts` 里按顺序生效：

| 插件 | 作用 |
| --- | --- |
| `resolveTsFromJs` | 把 NodeNext 风格的 `./x.js` 导入解析到 `./x.ts`，让同一份源码既能被 tsc 编译也能被 Vite 打包 |
| `stubInlineAssets` | 把 `web/game/characters.ts`（约 2.5 MB 的 base64）替换成三个空串，端外改走 `fetch`，显著减小包体 |
| `injectWebEntry` | `transformIndexHtml`（`order: 'pre'`）把 `<!-- TRAE_PAGE_ENTRY -->` 换成 `<script type="module" src="./main.ts">`；TRAE 端内构建会自己注入入口，所以端外必须自己补 |

`assetsInlineLimit: 0` 确保 GLB 不被内联成 base64。

### 8.3 运行时开关

`__STANDALONE__` 由 Vite `define` 注入为 `true`：

- `actors.ts`：从 `fetch('assets/...')` 加载，而不是解 base64。
- `props.ts`：允许加载外部道具；端内直接返回 `null`。
- `web/main.ts`：不调用 `mountApp`，不连宿主，战绩写 `localStorage`（`blood-hen-profile-v1`）。

### 8.4 部署

端外产物用 `deployment` 插件的静态站点通道发布：

```bash
trae-deploy deployments create --site-id <SITE_ID> --title "<版本说明>" \
  --type static-web --app-tags <TAGS>
trae-deploy deployments wait <DEPLOYMENT_ID>
```

含中文参数时必须写成 UTF-8 无 BOM 的 `.cmd` 批处理（首行 `chcp 65001>nul`）再执行，否则引号会被吞掉或乱码。

当前站点：`37pur6aje1pklbkw3zf`，产物 12.3 MB，私有可见。

### 8.5 已发布版本

| 版本 | 内容 |
| --- | --- |
| V1–V2 | 首版上线、修复黑屏与轴向 |
| V3 | 提亮暗场、替换怪物与商人模型 |
| V4–V5 | 武器与打击效果、场景细节 |
| V6 | 帐篷/木箱/木桶/墓碑/水井/板车、荒原枯树与火盆、墓园残墙与血巢柱阵 |
| V7 | 修复 NPC 被放大几十倍（蒙皮缩放问题） |
| V8 | 修正血鸡与 Boss 尺寸，对齐碰撞判定 |
| V9 | 换幽魂/尸鬼、提亮全黑怪物、枪位下移 |
| V10 | 冲锋枪整体翻转 180° 并前移，修正朝向 |

---

## 9. 服务端与 MCP

`server/main.ts` 用 `defineApp` 声明六个工具，前端与 Agent 共用同一份配置：

| 工具 | 可见性 | 作用 |
| --- | --- | --- |
| `get_progress` | 全部 | 读取通关次数、最佳用时、累计击杀 |
| `get_quest_brief` | 全部 | 任务简报、关卡路线、通关目标、武器价格 |
| `get_bestiary` | 全部 | 敌人血量、伤害、金币、打法建议 |
| `get_shop` | 全部 | 商店清单与价格 |
| `submit_run` | 仅 App | 结算时上报单局战绩（`runResultSchema` 校验） |
| `reset_progress` | 全部 | 清空战绩（破坏性，需先确认） |

状态 schema 定义在 `shared/schema.ts`：`runs / clears / bestTimeMs / totalKills / bestKills / updatedAt`。存储按验证过的用户身份隔离，匿名写入被拒绝；`submit_run` 只接受页面在结算时提交，避免在对话里伪造成绩。

`skills/blood-hen/SKILL.md` 负责路由：用户说「打开游戏」调 `show_app`，问「怎么打」「买什么枪」「通关几次」分别对应上面的读取工具。

---

## 10. 音效

`audio.ts` 不加载任何音频文件：

- 主增益 0.42，首次用户手势后 `unlock()` 解锁 `AudioContext`。
- 枪声、爆炸、嘶吼：噪声源 + 带通/低通滤波 + 频率扫频。
- 金币、换弹、点击：振荡器 + 指数包络。
- 首次交互必须在用户手势回调里触发，否则浏览器会挂起音频上下文。

---

## 11. 性能实践

| 措施 | 目的 |
| --- | --- |
| 粒子固定容量 + 环形游标 | 避免每帧分配，减少 GC |
| 血迹/曳光对象池 | 同上 |
| HUD 刷新节流 80 ms | 减少 DOM 重排 |
| 像素比上限 1.6 | 高分屏下控制填充率 |
| 敌人材质共享 `flatShading` 程序化材质 | 降低 draw call 与状态切换 |
| `frustumCulled = false`（蒙皮/量化模型） | 量化网格包围盒不可靠，宁可多画也不能整只消失 |
| 静态道具只在初始化时克隆 | 运行时不重复解析 GLB |

端外 `site/` 约 12.3 MB，首屏需要先 `fetch` 五份 manifest 和全部 GLB（`Promise.allSettled` 并发），失败项自动跳过并由程序化模型兜底，所以弱网下也能进游戏，只是画面降级。

---

## 12. 已知问题与技术债

1. **武器姿态靠手调**：`GLB_POSE` 里每把枪的位置/旋转都是试出来的，换模型必须重校；冲锋枪曾因源模型枪口朝 +Z 而反向，需要整体旋转 180°。
2. **女祭司模型质量一般**：目前仍是最早的 `priest.glb`，尚未找到更好的替代。
3. **无后处理**：只有 ACES + MSAA，没有 Bloom / SSAO / SMAA。加 `EffectComposer` 是观感提升性价比最高的下一步。
4. **贴图未压缩**：GLB 内仍是普通 PNG/JPEG，改 KTX2/Basis + meshopt 可以显著减小体积。
5. **端内模型缺失**：4 MiB 限制下怪物与场景模型只在端外可用，端内是程序化几何体。
6. **`characters.ts` 体积大**：2.5 MB 的 base64 单文件，端外构建靠插件置空才不影响包体。
7. **无单元测试**：目前靠 `lint + typecheck + 人工试玩` 验收。

---

## 13. 扩展指南

### 13.1 新增一把武器

1. `shared/game-config.ts` 的 `WeaponId` 增加 id，并在 `WEAPONS` 补全套数值（含 `price`）。
2. 若需要商店出售，在 `SHOP_ITEMS` 增加 `weapon` 条目；子弹另加 `ammo` 条目。
3. `web/game/weapons.ts`：在 `WEAPON_GLB`、`GLB_POSE`、`REST_POSE`、`BUILDERS` 中各补一条。
4. 放到 `web-public/assets/weapons/` 并在 `manifest.json` 登记作者与许可证。
5. `game.ts` 的 `handleKeyPress` 若涉及新槽位，补键位分发。

### 13.2 新增一种敌人

1. `shared/game-config.ts` 的 `EnemyKind` 与 `ENEMIES` 补配置（血量、移速、伤害、判定半径、头部高度必须与模型实际尺寸一致）。
2. `web/game/actors.ts` 的 `ActorKind`、`FILE_NAME`、`DEFAULT_SCALE`、`clipMap` 补一条。
3. `enemies.ts` 的 `makeEnemy` 决定用哪个 actor，`updateMob` 里决定 AI 行为（近战 / 远程）。
4. `world.ts` 的 `spawnPoints` 增加生成点，或在 Boss 的 `summon` 里生成。

### 13.3 新增场景道具

1. 把 GLB 放进 `web-public/assets/props/`（或其他分类目录）。
2. 在对应 `manifest.json` 写入 `file / name / author / license / height_m`。
3. 在 `world.ts` 用 `createProp('xxx.glb') ?? 程序化兜底` 的方式摆放；需要阻挡就 `blockers.push()`，需要碰撞就 `addWall()` 或 `addCircle()`。

### 13.4 调整关卡

区域边界由 `CAMP_GATE_Z`、`MOOR_GATE_Z`、`ARENA_GATE_Z` 三个常量决定，Boss 与战场中心写死在 `world.ts` 的 `bossPoint` 和 `enemies.ts` 的 `ARENA_CENTER`，改动时两边要同步。

---

## 14. 验收清单

改动合入前至少确认：

- [ ] `npm run lint`、`npm run typecheck` 通过
- [ ] `npm run dev:web` 能进营地、接任务、清怪、开门、打 Boss、交任务
- [ ] 端内 `npm run build` 产物 `dist/index.html` 小于 4 MiB
- [ ] 端外 `npm run build:web` 产物在 `site/`，`file://` 之外的静态服务下模型能加载
- [ ] 新增/替换的资源已在 manifest 记录作者与许可证
- [ ] 鼠标锁定被禁用时仍能转视角（改过输入逻辑时必查）
- [ ] 敌人与 Boss 的视觉尺寸和碰撞半径一致（改过模型时必查）
