import type { StrategyMeta, StrategyScore } from '../../../../shared/schema/stock';

export interface LabeledScore {
  id: string;
  label: string;
  score: StrategyScore;
  components: { id: string; label: string; value: number | null }[];
}

const COMPONENT_LABELS: Record<string, string> = {
  grahamProductScore: 'PBR×PER',
  pbrScore: 'PBR',
  perScore: 'PER',
  ncrBonus: 'ネットキャッシュ加点',
  roeScore: 'ROE',
  qualityBonus: '財務健全性加点',
  valuationPenalty: '割高減点',
  sizeBonus: '規模の加減点',
  pbrPenalty: '高PBR減点',
  earningsYieldScore: '益回り',
  stabilityBonus: '安定性加点',
  ncrScore: 'NCR',
  cnperScore: 'CNPER',
};

// strategies.json の並びを優先し、そこに無い戦略 ID は末尾に ID のまま出す
export function labelScores(
  scores: Readonly<Record<string, StrategyScore>>,
  strategies: readonly StrategyMeta[],
): LabeledScore[] {
  const order = new Map(strategies.map((s, i) => [s.id as string, i]));
  const names = new Map(strategies.map((s) => [s.id as string, s.displayName]));
  return Object.entries(scores)
    .map(([id, score]) => ({
      id,
      label: names.get(id) ?? id,
      score,
      // 総合の内訳は戦略 ID がキーになる
      components: Object.entries(score.components).map(([key, value]) => ({
        id: key,
        label: COMPONENT_LABELS[key] ?? names.get(key) ?? key,
        value,
      })),
    }))
    .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
}
