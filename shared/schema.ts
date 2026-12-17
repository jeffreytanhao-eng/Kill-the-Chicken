import { z } from 'zod';

/** 单局战绩上报：页面在结算时提交，服务端只接受可信身份写入。 */
export const runResultSchema = z.object({
  timeMs: z.number().int().min(0).max(86_400_000),
  kills: z.number().int().min(0).max(10_000),
  deaths: z.number().int().min(0).max(10_000),
  cleared: z.boolean(),
});
export type RunResult = z.infer<typeof runResultSchema>;

export const stateSchema = z.object({
  runs: z.number().int().min(0),
  clears: z.number().int().min(0),
  bestTimeMs: z.number().int().min(0),
  totalKills: z.number().int().min(0),
  bestKills: z.number().int().min(0),
  updatedAt: z.string().max(40),
});
export type AppState = z.infer<typeof stateSchema>;

export const initial: AppState = {
  runs: 0,
  clears: 0,
  bestTimeMs: 0,
  totalKills: 0,
  bestKills: 0,
  updatedAt: '',
};
