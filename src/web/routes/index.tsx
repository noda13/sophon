import { createFileRoute } from '@tanstack/react-router';
import { Highlights } from '../features/home/components/Highlights';
import { SourceCard } from '../features/home/components/SourceCard';

const SOURCES = [
  { source: 'stock', to: '/stock', description: '戦略別の銘柄ランキング' },
  { source: 'tech', to: '/tech', description: '脆弱性・セキュリティ情報とダイジェスト、EOL' },
  { source: 'issue', to: '/issue', description: '課題とアイデアのダッシュボード' },
  { source: 'econ', to: '/econ', description: 'グローバル経済リスクモニター' },
] as const;

function Home() {
  return (
    <div className="space-y-4">
      <Highlights />
      <div className="grid gap-4 sm:grid-cols-2">
        {SOURCES.map((s) => (
          <SourceCard key={s.source} {...s} />
        ))}
      </div>
    </div>
  );
}

export const Route = createFileRoute('/')({
  component: Home,
});
