import type { SourceId } from '../../../../shared/schema/meta';
import { STALE_AFTER_HOURS as ECON_STALE_AFTER_HOURS } from '../../econ/composables/useEconDashboard';

export const SOURCE_STALE_AFTER_HOURS: Record<SourceId, number> = {
  // 手元で手動収集するので、週末をまたぐ程度の空きは警告しない
  stock: 80,
  tech: 36,
  issue: 36,
  econ: ECON_STALE_AFTER_HOURS,
};
