import { useNavigate } from '@tanstack/react-router';
import { Tabs } from '../../../ui/Tabs';

const ITEMS = [
  { value: '/stock', label: '個別株' },
  { value: '/stock/etf', label: 'ETF' },
] as const;

export function StockNav({ current }: { current: (typeof ITEMS)[number]['value'] }) {
  const navigate = useNavigate();
  return (
    <Tabs
      items={ITEMS}
      value={current}
      onChange={(value) => void navigate({ to: value === '/stock/etf' ? '/stock/etf' : '/stock' })}
      ariaLabel="株の種類"
    />
  );
}
