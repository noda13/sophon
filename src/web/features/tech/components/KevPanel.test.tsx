import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { KevItem } from '../../../../shared/schema/tech';
import { KEV_INITIAL_COUNT, KevPanel } from './KevPanel';

afterEach(cleanup);

const kev = (n: number, over: Partial<KevItem> = {}): KevItem => ({
  cve: `CVE-2026-${1000 + n}`,
  vendor: 'Acme',
  product: 'Gateway',
  name: `脆弱性 ${n}`,
  dateAdded: `2026-12-${String(n).padStart(2, '0')}`,
  dueDate: '2027-01-15',
  ransomware: false,
  ...over,
});

describe('KevPanel', () => {
  it('追加日の新しい順に出し、超過分は折りたたむ', () => {
    const items = Array.from({ length: KEV_INITIAL_COUNT + 2 }, (_, i) => kev(i + 1, { ransomware: i === 6 }));
    render(<KevPanel items={items} />);

    const links = screen.getAllByRole('link', { hidden: true });
    expect(links[0]!.textContent).toBe('CVE-2026-1007');
    expect(links[0]!.getAttribute('href')).toBe('https://nvd.nist.gov/vuln/detail/CVE-2026-1007');
    expect(screen.getByText('ランサムウェア悪用')).toBeTruthy();
    expect(screen.getByText('他 2 件')).toBeTruthy();
    expect(screen.getByText('CVE-2026-1001').closest('details')).not.toBeNull();
  });

  it('0件と取得できない場合を区別して出す', () => {
    const view = render(<KevPanel items={[]} />);
    expect(screen.getByText('直近30日に追加された脆弱性はありません')).toBeTruthy();
    view.rerender(<KevPanel items={undefined} />);
    expect(screen.getByText('KEV の情報を取得できません')).toBeTruthy();
  });
});
