import { defineApp } from '@byted-trae/trae-app-kit';
import { z } from 'zod';
import {
  BESTIARY, KILL_TARGET, QUEST_BRIEF, QUEST_TITLE, SHOP_ITEMS, START_GOLD, WEAPONS,
} from '../shared/game-config.js';
import { initial, runResultSchema, stateSchema } from '../shared/schema.js';

const bestiaryOutput = z.object({
  enemies: z.array(z.object({
    name: z.string(),
    kind: z.string(),
    hp: z.number(),
    damage: z.number(),
    gold: z.number(),
    desc: z.string(),
    tip: z.string(),
  })),
});

const briefOutput = z.object({
  title: z.string(),
  brief: z.string(),
  killTarget: z.number(),
  startGold: z.number(),
  route: z.array(z.object({ stage: z.string(), detail: z.string() })),
  weapons: z.array(z.object({ name: z.string(), price: z.number(), note: z.string() })),
});

export default defineApp({
  name: 'blood-hen',
  state: stateSchema,
  initial,
  message: state => (state.runs > 0
    ? `血母鸡讨伐：通关 ${state.clears} 次，最佳 ${(state.bestTimeMs / 1000).toFixed(1)} 秒，累计击杀 ${state.totalKills}`
    : '血母鸡讨伐：尚无战绩'),
  ui: {
    title: '消灭血母鸡',
    meta: {
      ui: {
        csp: { resourceDomains: [], connectDomains: [], frameDomains: [] },
      },
    },
  },
  tools: {
    get_progress: {
      description: '读取血母鸡讨伐的历史战绩：通关次数、最佳用时、累计击杀与最佳单局击杀。',
      input: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false },
      async run(_input, { storage }) {
        return storage.read();
      },
    },
    get_quest_brief: {
      description: '读取血母鸡讨伐的任务简报、关卡路线、通关目标，以及营地商店的武器价格。',
      input: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false },
      output: briefOutput,
      run() {
        return {
          title: QUEST_TITLE,
          brief: QUEST_BRIEF,
          killTarget: KILL_TARGET,
          startGold: START_GOLD,
          route: [
            { stage: '罗格营地', detail: '找女祭司接任务，向黑市商人买枪与补给' },
            { stage: '鲜血荒原', detail: `清剿 ${KILL_TARGET} 只堕落者与骷髅弓手，墓园铁门开启` },
            { stage: '埋骨之地', detail: '穿过墓园进入血巢' },
            { stage: '血母鸡', detail: '半血进入狂暴，击杀后回营地领赏' },
          ],
          weapons: Object.values(WEAPONS)
            .filter(weapon => weapon.price > 0)
            .map(weapon => ({
              name: weapon.name,
              price: weapon.price,
              note: `伤害 ${weapon.damage} · 爆头 ×${weapon.headshot} · 后坐 ${weapon.recoilPitch.toFixed(3)}`,
            })),
        };
      },
    },
    get_bestiary: {
      description: '读取血母鸡讨伐的敌人图鉴：血量、伤害、掉落金币与打法建议。',
      input: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false },
      output: bestiaryOutput,
      run() {
        return {
          enemies: BESTIARY.map(enemy => ({
            name: enemy.name,
            kind: enemy.kind,
            hp: enemy.hp,
            damage: enemy.damage,
            gold: enemy.gold,
            desc: enemy.desc,
            tip: enemy.tip,
          })),
        };
      },
    },
    get_shop: {
      description: '读取营地黑市商店的商品清单与价格。',
      input: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false },
      output: z.object({
        items: z.array(z.object({ name: z.string(), price: z.number(), desc: z.string() })),
      }),
      run() {
        return {
          items: SHOP_ITEMS.map(item => ({ name: item.name, price: item.price, desc: item.desc })),
        };
      },
    },
    submit_run: {
      description: '记录一局血母鸡讨伐的战绩，由应用界面在结算时提交。',
      input: runResultSchema,
      visibility: ['app'],
      annotations: { readOnlyHint: false, destructiveHint: false },
      async run(input, { storage }) {
        const run = runResultSchema.parse(input);
        const state = await storage.read();
        const bestTimeMs = run.cleared
          ? (state.bestTimeMs === 0 ? run.timeMs : Math.min(state.bestTimeMs, run.timeMs))
          : state.bestTimeMs;
        return storage.save({
          runs: state.runs + 1,
          clears: state.clears + (run.cleared ? 1 : 0),
          bestTimeMs,
          totalKills: state.totalKills + run.kills,
          bestKills: Math.max(state.bestKills, run.kills),
          updatedAt: new Date().toISOString().slice(0, 19) + 'Z',
        });
      },
    },
    reset_progress: {
      description: '清空血母鸡讨伐的历史战绩，回到从未通关的状态。',
      input: z.object({}),
      annotations: { readOnlyHint: false, destructiveHint: true },
      async run(_input, { storage }) {
        return storage.save({ ...initial });
      },
    },
  },
});
