import type { Advisory } from '../../../../shared/schema/tech';

const SEVERITY_RANK = { critical: 0, high: 1 } as const;

export function compareAdvisories(a: Advisory, b: Advisory): number {
  return (
    Number(b.kev) - Number(a.kev) ||
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
    (b.epss ?? -1) - (a.epss ?? -1)
  );
}
