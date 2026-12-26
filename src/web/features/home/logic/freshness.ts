import type { SourceId } from '../../../../shared/schema/meta';
import { STALE_AFTER_HOURS as ECON_STALE_AFTER_HOURS } from '../../econ/composables/useEconDashboard';

export const SOURCE_STALE_AFTER_HOURS: Record<SourceId, number> = {
  // 平日のみの収集なので、週末の 72 時間の空きを古いとみなさない
  stock: 80,
  tech: 36,
  issue: 36,
  econ: ECON_STALE_AFTER_HOURS,
};
