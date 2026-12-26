import { z } from 'zod';

const idsSchema = z.record(z.string(), z.array(z.string()));

export const VisitSchema = z.object({
  visitedAt: z.number(),
  // 前回の訪問までに見えていた ID
  previous: idsSchema,
  current: idsSchema,
});
export type Visit = z.infer<typeof VisitSchema>;
export type ItemIds = Partial<Record<string, readonly string[]>>;

export const NO_VISIT: Visit = { visitedAt: 0, previous: {}, current: {} };

// この間隔内の再読み込みや画面の行き来は同じ訪問とみなし、新着の印を消さない
export const VISIT_GAP_MS = 30 * 60 * 1000;

// 公開日時ではなく ID で比べる。収集は公開より後なので、日時比較では前回訪問後に増えた項目を取りこぼす
export function recordVisit(visit: Visit, ids: ItemIds, now: number): Visit {
  const isNewVisit = now - visit.visitedAt > VISIT_GAP_MS;
  const previous = isNewVisit ? { ...visit.previous, ...visit.current } : visit.previous;
  const current = isNewVisit ? {} : { ...visit.current };
  for (const [kind, list] of Object.entries(ids)) {
    if (list) current[kind] = [...new Set([...(current[kind] ?? []), ...list])];
  }
  return { visitedAt: now, previous, current };
}

// 比較対象がない種類（初回訪問や、前回取得できなかったもの）には印を付けない
export function isNewItem(visit: Visit, kind: string, id: string): boolean {
  const seen = visit.previous[kind];
  return seen !== undefined && !seen.includes(id);
}
