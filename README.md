# 消灭血母鸡 · Kill the Chicken

暗黑破坏神 II 第一幕「杀血鸦」改编的浏览器 3D 第一人称射击游戏。

在罗格营地接过女祭司的悬赏，穿过鲜血荒原清剿被血巢唤醒的怪物，打开墓园铁门，进入埋骨之地的血巢杀死血母鸡，再回营地领赏。操作按 CS 的习惯设计：鼠标控视角、WASD 走位、数字键切武器；主武器需要在营地向黑市商人购买。

- 引擎：three.js 0.181 + TypeScript（WebGL2）
- 在线预览（私有站点）：<https://37pur6aje1pklbkw3zf.traesite.cn>
- 设计与开发细节：[docs/DESIGN.md](docs/DESIGN.md)

## 玩法循环

| 阶段 | 区域 | 目标 |
| --- | --- | --- |
| 接任务 | 罗格营地（z ≥ 6） | 在营地中央火堆旁找女祭司按 `E` 接取悬赏；向黑市商人买枪、弹药和药剂 |
| 清剿 | 鲜血荒原（6 > z > -110） | 击杀 8 只堕落者或骷髅弓手，每只都掉金币 |
| 开门 | 墓园铁门（z = -110） | 清剿达标后铁门自动开启，血雾退去 |
| 决战 | 埋骨之地 / 血巢（z ≤ -152） | 血母鸡半血进入狂暴：啄击冲锋、三连血弹、召唤小鸡 |
| 交差 | 回到营地 | 找女祭司交付任务，结算用时、击杀、死亡与金币 |

初始只有匕首与手枪、600 金币。冲锋枪 800 金、AK-47 1500 金，伤害与后坐力差异明显：AK 单发伤害高但跳动大，需要点射控制。

## 操作

| 按键 | 功能 |
| --- | --- |
| `W` `A` `S` `D` | 移动 |
| `Shift` | 前进时冲刺 |
| `Space` | 跳跃 |
| 鼠标移动 | 转视角（Pointer Lock；被沙箱禁用时光标贴边持续转向） |
| 鼠标左键 | 开火 / 挥刀 |
| `1` `2` `3` | 匕首 / 手枪 / 主武器 |
| `R` | 换弹 |
| `B` | 营地商店 |
| `E` | 交互（接任务、交任务、与商人对话） |
| `F` | 喝治疗药剂 |
| `ESC` | 暂停 |

## 快速开始

需要 Node.js ≥ 20。

```bash
npm install

# 本地开发（Vite 热更新，浏览器打开 http://localhost:5173）
npm run dev:web

# 端外网页构建：产物在 site/，模型作为外部 GLB 运行时加载
npm run build:web

# 端内 TRAE App 构建：产物在 dist/，模型 base64 内联进单 HTML
npm run build

# 质量检查
npm run lint
npm run typecheck
```

## 两种交付形态

同一套源码用两条构建链路产出两种产物，差异只在模型怎么加载：

| | 端内 TRAE App | 端外静态站点 |
| --- | --- | --- |
| 命令 | `npm run build` | `npm run build:web` |
| 产物 | `dist/index.html`（单文件） | `site/`（约 12 MB，33 个文件） |
| 模型来源 | `web/game/characters.ts` 内联 base64 | `web-public/assets/**/*.glb` 运行时 fetch |
| 体积上限 | 4 MiB（`trae-app build` 内 `MAX_HTML_BYTES` 校验） | 无硬限制 |
| 场景道具 | 回退到程序化几何体 | 全部使用外部 GLB |
| 部署 | TRAE App 平台 | 任意静态托管（当前 traesite） |

端外构建通过 Vite 插件把 `characters.ts` 置空（`stubInlineAssets`）、注入 `<script type="module" src="./main.ts">`（`injectWebEntry`），并定义 `__STANDALONE__=true`，让运行时改走 `fetch` 加载模型，同时把战绩存到 `localStorage` 而不连宿主。

## 目录结构

```
web/
  index.html          页面骨架、HUD 与各类覆盖层的 DOM 样式
  main.ts             启动入口：预加载资源 → 建 Game；端内接宿主 / 端外存本机
  game/
    game.ts           游戏编排：渲染器、主循环、任务状态机、经济与输入事件分发
    world.ts          场景搭建：营地 / 荒原 / 墓园 / 血巢 + 碰撞体与门
    player.ts         FPS 控制器：移动、跳跃、碰撞、后坐、镜头摇晃
    input.ts          键鼠与 Pointer Lock（含锁定失败降级）
    weapons.ts        武器系统：视图模型、开火判定、后坐与散布、换弹
    enemies.ts        敌人与 Boss AI、抛射物、命中判定
    actors.ts         外部/内联 GLB 角色加载与骨骼动画
    props.ts          场景道具 GLB 多清单加载与尺寸归一化
    models.ts         程序化兜底模型（敌人、NPC、帐篷、篝火等）
    textures.ts       Canvas 生成的程序化贴图
    fx.ts             GPU 粒子池、血迹贴片、曳光、镜头震动
    hud.ts            DOM HUD 与开始 / 暂停 / 商店 / 结算 / 死亡界面
    audio.ts          WebAudio 合成音效（不加载音频文件）
    characters.ts     端内内联的 base64 角色资源（构建时被端外链路置空）
shared/
  game-config.ts      武器 / 敌人 / 商店 / 任务的纯数值配置（前后端共用）
  schema.ts           战绩状态 schema 与单局上报 schema
server/main.ts        MCP 工具：任务简报、图鉴、商店、战绩读写
web-public/assets/    端外网页运行时加载的 GLB 与 manifest.json
skills/blood-hen/     Agent 调用路由说明
vite.config.ts        端外构建配置（三个自定义插件）
docs/DESIGN.md        详细设计与开发说明
```

## 技术要点

- **双 pass 渲染**：世界用主相机渲染，武器视图单独一个 `Scene` + 58° 相机做第二遍绘制（`clearDepth` 后叠加），因此枪械不会被墙体裁切；渲染器为此关闭了 `autoClear`，每帧手动清屏。
- **数值与表现分离**：`shared/game-config.ts` 只放纯数据，前端用它驱动战斗，服务端用它回答「有什么怪、多少钱、怎么打」。
- **资产归一化**：所有外部 GLB 按 manifest 里的 `height_m` 在运行时缩放到真实身高、水平居中、底部贴地；蒙皮模型跳过缩放（`Box3` 对 `SkinnedMesh` 返回的是几何局部空间包围盒，重复缩放会把 NPC 放大几十倍），高度改在资源侧用世界矩阵离线规范化。
- **输入降级**：优先 `requestPointerLock({ unadjustedMovement: true })`；端内沙箱禁止锁定时不弹窗，改为「鼠标移动即转视角 + 光标贴边持续转向」，并隐藏系统光标只保留中央准星。
- **无外部音频资源**：所有枪声、脚步、金币、嘶吼都由 WebAudio 振荡器与噪声实时合成。

## 资源与授权

外部 3D 资源来自 Sketchfab，逐件记录在 `web-public/assets/*/manifest.json`（含作者与许可证）：

| 类别 | 资源 | 作者 | 许可证 |
| --- | --- | --- | --- |
| 角色 | KayKit Skeletons | Kay Lousberg | CC0 |
| 角色 | Handpainted Rooster | rukh3d | CC BY 4.0 |
| NPC | Hooded Cultist / Daggerfall Innkeeper / Camp Trader | DJMaesen / Anticipateants / Butcher | CC BY |
| 场景 | 帐篷、木桶、木箱、墓碑、板车、水井、篱笆 | 见 manifest | CC BY |
| 场景 | 拱门、残墙、石柱、枯树、火盆 | 见 manifest | CC BY / CC0 |
| 武器 | 匕首、手枪、冲锋枪、AK-47 | 见 manifest | CC BY |

新增或替换资源时，请同步更新对应的 `manifest.json`，保留作者与许可证信息。

## 已知限制

- 端内单 HTML 受 4 MiB 限制：怪物与场景模型只在端外网页启用，端内回退到程序化模型。
- 武器手持姿态是逐把手工调参（`GLB_POSE`），更换武器模型后需要重新校准位置与朝向。
- 没有后处理管线：目前只有 ACES 色调映射与 MSAA，未启用 Bloom / SSAO / SMAA。
- 贴图未做 KTX2 压缩，`site/` 中 GLB 仍占主要体积。
- 需要 WebGL2；不支持 WebGL2 的环境会直接报错。

## License

[Apache-2.0](LICENSE)
