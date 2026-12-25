import type { AdjustmentsFile } from '../../../shared/schema/stock';
import {
  formatIsoDate,
  isWeekend,
  JQuantsRateLimitBudgetError,
  MAX_CONSECUTIVE_FAILED_DAYS,
  type JQuantsClient,
} from './jquants';

export const RETENTION_DAYS = 200;
// 13 秒間隔で約 13 分。通常の収集と合わせて stock の timeout に収まる量にする。
export const MAX_DAYS_PER_RUN = 60;
const MS_PER_DAY = 24 * 3_600_000;

export interface UpdateAdjustmentsInput {
  prev: AdjustmentsFile | null;
  client: Pick<JQuantsClient, 'fetchAdjustments'>;
  priceDate: string;
  signal?: AbortSignal;
  log?: (line: string) => void;
}

export async function updateAdjustments(input: UpdateAdjustmentsInput): Promise<{ file: AdjustmentsFile; errors: string[] }> {
  const { prev, client, signal } = input;
  const log = input.log ?? (() => undefined);
  const end = Date.parse(input.priceDate);
  const window: string[] = [];
  for (let i = 0; i < RETENTION_DAYS; i++) {
    const day = new Date(end - i * MS_PER_DAY);
    if (!isWeekend(day)) window.push(formatIsoDate(day));
  }

  const oldest = formatIsoDate(new Date(end - (RETENTION_DAYS - 1) * MS_PER_DAY));
  const dates = new Set((prev?.dates ?? []).filter((d) => d >= oldest));
  const entries = (prev?.entries ?? []).filter((e) => e.date >= oldest);
  const missing = window.filter((d) => !dates.has(d));
  const errors: string[] = [];
  let consecutiveFailures = 0;

  for (const date of missing.slice(0, MAX_DAYS_PER_RUN)) {
    signal?.throwIfAborted();
    try {
      entries.push(...(await client.fetchAdjustments(new Date(date))));
      dates.add(date);
      consecutiveFailures = 0;
    } catch (e) {
      if (signal?.aborted) throw e;
      errors.push(`adjustments for ${date}: ${e instanceof Error ? e.message : String(e)}`);
      consecutiveFailures++;
      if (e instanceof JQuantsRateLimitBudgetError || consecutiveFailures >= MAX_CONSECUTIVE_FAILED_DAYS) break;
    }
  }

  const remaining = window.filter((d) => !dates.has(d)).length;
  if (remaining > 0) {
    log(`adjustments: backfill incomplete, ${remaining} of ${window.length} weekdays not fetched yet; splits on those days are not applied`);
  }

  return { file: { dates: [...dates].sort(), entries }, errors };
}
