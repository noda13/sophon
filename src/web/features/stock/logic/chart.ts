import type { FinancialStatement } from '../../../../shared/schema/stock';
import { OKU_YEN } from './filters';

export interface FinancialPoint {
  period: string;
  netSales: number | null;
  profit: number | null;
  cash: number | null;
  equity: number | null;
}

const toOku = (n: number | null): number | null => (n === null ? null : n / OKU_YEN);

export function periodLabel(s: Pick<FinancialStatement, 'fiscalYear' | 'typeOfCurrentPeriod'>): string {
  return `${s.fiscalYear}${s.typeOfCurrentPeriod === 'FY' ? '' : s.typeOfCurrentPeriod}`;
}

// 対象期間末の昇順に並べるのは、古い期の訂正が後から開示されても折れ線の時系列を崩さないため
export function toFinancialPoints(history: readonly FinancialStatement[]): FinancialPoint[] {
  const time = (iso: string) => new Date(iso).getTime();
  const sorted = [...history].sort(
    (a, b) => time(a.periodEndDate) - time(b.periodEndDate) || time(a.disclosedDate) - time(b.disclosedDate),
  );
  const labels = sorted.map(periodLabel);
  return sorted.map((s) => {
    const label = periodLabel(s);
    const collides = labels.indexOf(label) !== labels.lastIndexOf(label);
    return {
      period: collides ? `${label} (${s.periodEndDate.slice(0, 7).replace('-', '/')})` : label,
      netSales: toOku(s.netSales),
      profit: toOku(s.profit),
      cash: toOku(s.cashAndEquivalents),
      equity: toOku(s.equity),
    };
  });
}
