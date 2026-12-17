import { mountApp } from '@byted-trae/trae-app-kit/web';
import { stateSchema } from '../shared/schema.js';
import { preloadActors } from './game/actors.js';
import { Game } from './game/game.js';
import { Hud } from './game/hud.js';
import { preloadProps } from './game/props.js';

const hud = new Hud();
let game: Game | null = null;
let started = false;
let mounted: ReturnType<typeof mountApp> | null = null;

function formatTime(ms: number): string {
  if (!ms) return '—';
  const seconds = ms / 1000;
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds % 60).toFixed(1);
  return minutes > 0 ? `${minutes} 分 ${rest} 秒` : `${rest} 秒`;
}

async function boot(): Promise<void> {
  if (started) return;
  started = true;
  const container = document.getElementById('viewport');
  if (!container) return;
  try {
    // 先解析内联的角色资源（失败也能玩，会自动退回程序化模型）
    await preloadActors();
    // 端外网页额外加载场景道具资源（端内自动跳过）
    await preloadProps();
    game = new Game({
      container,
      hud,
      onRunComplete: result => {
        void submitRun(result);
      },
    });
  } catch (error) {
    started = false;
    hud.fatalError(`当前环境无法创建 3D 画布：${error instanceof Error ? error.message : String(error)}`);
  }
}

declare const __STANDALONE__: boolean;
/** Vite 构建时为 true：不连接 TRAE 宿主，战绩存本机。 */
const STANDALONE = typeof __STANDALONE__ !== 'undefined' && __STANDALONE__ === true;

const PROFILE_KEY = 'blood-hen-profile-v1';

interface LocalProfile {
  runs: number;
  clears: number;
  bestTimeMs: number;
  totalKills: number;
}

function readProfile(): LocalProfile {
  const fallback: LocalProfile = { runs: 0, clears: 0, bestTimeMs: 0, totalKills: 0 };
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<LocalProfile>) };
  } catch {
    return fallback;
  }
}

function renderProfile(): void {
  const profile = readProfile();
  if (profile.runs > 0) {
    hud.setProfile(`历史最佳 ${formatTime(profile.bestTimeMs)} · 通关 ${profile.clears} 次 · 累计击杀 ${profile.totalKills}`);
  } else {
    hud.setProfile('尚无历史战绩，血月下的第一场狩猎。');
  }
}

async function submitRun(result: { timeMs: number; kills: number; deaths: number; cleared: boolean }): Promise<void> {
  if (!mounted) {
    if (!STANDALONE) return;
    const profile = readProfile();
    profile.runs += 1;
    profile.totalKills += result.kills;
    if (result.cleared) {
      profile.clears += 1;
      if (!profile.bestTimeMs || result.timeMs < profile.bestTimeMs) profile.bestTimeMs = result.timeMs;
    }
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    } catch {
      // 本地存储不可用时忽略
    }
    renderProfile();
    return;
  }
  try {
    const response = await mounted.callTool({ name: 'submit_run', arguments: result });
    if (!response.isError) await mounted.reload();
  } catch {
    // 战绩上报失败不影响本局结算
  }
}

if (!STANDALONE) {
  try {
    mounted = mountApp({
      name: 'blood-hen',
      state: stateSchema,
      render(state) {
        if (state.runs > 0) {
          hud.setProfile(`历史最佳 ${formatTime(state.bestTimeMs)} · 通关 ${state.clears} 次 · 累计击杀 ${state.totalKills}`);
        } else {
          hud.setProfile('尚无历史战绩，血月下的第一场狩猎。');
        }
      },
      onDispose() {
        game?.dispose();
        game = null;
        started = false;
      },
    });
  } catch (error) {
    hud.fatalError(`应用连接失败：${error instanceof Error ? error.message : String(error)}`);
  }
} else {
  renderProfile();
}

void boot();

window.addEventListener('error', event => {
  const message = event.message || '未知脚本错误';
  hud.fatalError(`运行出错：${message}。请刷新应用重试，并把这条信息反馈给开发者。`);
});
window.addEventListener('unhandledrejection', event => {
  const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
  hud.fatalError(`运行出错：${reason}。请刷新应用重试，并把这条信息反馈给开发者。`);
});

void mounted?.ready?.catch(() => {
  // 宿主连接失败时仍允许单机试玩，战绩仅保存在本地
});
