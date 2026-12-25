import { EOL_NO_DATE_DAYS, type EolItem } from '../../../../shared/schema/tech';

export type EolTone = 'unknown' | 'expired' | 'critical' | 'warning' | 'safe';

export const EOL_CRITICAL_DAYS = 90;
export const EOL_WARNING_DAYS = 180;

export interface EolStatus {
  tone: EolTone;
  label: string;
}

export function eolStatus(daysLeft: number): EolStatus {
  if (daysLeft >= EOL_NO_DATE_DAYS) return { tone: 'unknown', label: 'EOL未定' };
  if (daysLeft < 0) return { tone: 'expired', label: 'EOL済' };
  const label = `残${daysLeft}日`;
  if (daysLeft < EOL_CRITICAL_DAYS) return { tone: 'critical', label };
  if (daysLeft < EOL_WARNING_DAYS) return { tone: 'warning', label };
  return { tone: 'safe', label };
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// 収集時の daysLeft は日が経つと古くなるので、閲覧者の暦日で数え直す
export function daysUntilEol(eol: EolItem['eol'], today: Date): number {
  if (eol === false) return EOL_NO_DATE_DAYS;
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((Date.parse(eol) - todayUtc) / MS_PER_DAY);
  return Number.isNaN(days) ? EOL_NO_DATE_DAYS : Math.min(days, EOL_NO_DATE_DAYS - 1);
}

export const EOL_NEAR_DAYS = 180;

export interface EolGroups {
  upcoming: EolItem[];
  ended: EolItem[];
  later: EolItem[];
}

// 返す daysLeft は today 時点の値。終了から EOL_NEAR_DAYS を超えた版は、収集側の保持条件と同じく落とす
export function groupEol(items: readonly EolItem[], today: Date): EolGroups {
  const sorted = items
    .map((item) => ({ ...item, daysLeft: daysUntilEol(item.eol, today) }))
    .sort((a, b) => a.daysLeft - b.daysLeft);
  return {
    upcoming: sorted.filter((i) => i.daysLeft >= 0 && i.daysLeft <= EOL_NEAR_DAYS),
    ended: sorted.filter((i) => i.daysLeft < 0 && i.daysLeft >= -EOL_NEAR_DAYS).reverse(),
    later: sorted.filter((i) => i.daysLeft > EOL_NEAR_DAYS),
  };
}

export function formatEolDate(eol: EolItem['eol']): string {
  return eol === false ? '—' : eol;
}
