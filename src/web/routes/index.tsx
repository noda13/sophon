import { createFileRoute } from '@tanstack/react-router';
import { Highlights } from '../features/home/components/Highlights';
import { SourceCard } from '../features/home/components/SourceCard';
import { showsMarketData } from '../features/stock/logic/visibility';

const sources = () => [
  { source: 'stock', to: '/stock', description: '戦略別の銘柄ランキング' },
  { source: 'tech', to: '/tech', description: '脆弱性・セキュリティ情報とダイジェスト、EOL' },
  { source: 'issue', to: '/issue', description: '課題とアイデアのダッシュボード' },
  {
    source: 'econ',
    to: '/econ',
    description: showsMarketData() ? 'グローバル経済リスクモニター' : '経済ニュースと今後の予定',
  },
] as const;

function Home() {
  return (
    <div className="space-y-4">
      <Highlights />
      <div className="grid gap-4 sm:grid-cols-2">
        {sources()
          .filter((s) => s.source !== 'stock' || showsMarketData())
          .map((s) => (
            <SourceCard key={s.source} {...s} />
          ))}
      </div>
    </div>
  );
}

export const Route = createFileRoute('/')({
  component: Home,
});
