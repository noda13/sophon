import type { IndicatorHistory } from '../../../shared/schema/econ';

const RETENTION_DAYS = 90;
const BACKFILL_IF_YOUNGER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const daysAgo = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS).toISOString().slice(0, 10);

// 古い値がない指標は過去分を取り直す。取得に失敗しても次の回に再び対象になる
export function needsBackfill(history: IndicatorHistory, codes: readonly string[], now: Date): Set<string> {
  const limit = daysAgo(now, BACKFILL_IF_YOUNGER_DAYS);
  return new Set(codes.filter((code) => !history[code]?.some((p) => p.date <= limit)));
}

// 1 日 1 件（後から取得した値を採用する）
export function updateIndicatorHistory(history: IndicatorHistory, fresh: IndicatorHistory, now: Date): IndicatorHistory {
  const cutoff = daysAgo(now, RETENTION_DAYS);
  const next: IndicatorHistory = {};
  for (const code of new Set([...Object.keys(history), ...Object.keys(fresh)])) {
    const byDay = new Map<string, number>();
    for (const p of [...(history[code] ?? []), ...(fresh[code] ?? [])]) {
      if (p.date > cutoff) byDay.set(p.date, p.value);
    }
    if (byDay.size === 0) continue;
    next[code] = [...byDay]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, value]) => ({ date, value }));
  }
  return next;
}
