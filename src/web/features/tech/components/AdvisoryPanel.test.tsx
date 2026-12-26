import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Advisory } from '../../../../shared/schema/tech';
import { ADVISORY_INITIAL_COUNT, AdvisoryPanel } from './AdvisoryPanel';

afterEach(cleanup);

const advisory = (n: number, over: Partial<Advisory> = {}): Advisory => ({
  ghsaId: `GHSA-${n}`,
  summary: `概要 ${n}`,
  severity: 'high',
  publishedAt: '2026-12-20T00:00:00Z',
  url: `https://github.com/advisories/GHSA-${n}`,
  packages: [{ ecosystem: 'npm', name: `pkg-${n}`, range: '< 2.0.0', patched: '2.0.0' }],
  kev: false,
  ...over,
});

describe('AdvisoryPanel', () => {
  it('KEV、severity、EPSS の順に並べ、超過分は折りたたむ', () => {
    const items = [
      ...Array.from({ length: ADVISORY_INITIAL_COUNT }, (_, i) => advisory(i + 1, { epss: i / 10 })),
      advisory(20, { severity: 'critical' }),
      advisory(30, { kev: true, packages: [{ ecosystem: 'pip', name: 'nofix', range: '< 1' }] }),
    ];
    render(<AdvisoryPanel items={items} />);

    const links = screen.getAllByRole('link', { hidden: true }).map((a) => a.textContent);
    expect(links.slice(0, 3)).toEqual(['GHSA-30', 'GHSA-20', `GHSA-${ADVISORY_INITIAL_COUNT}`]);
    expect(screen.getByText('修正版なし')).toBeTruthy();
    expect(screen.getByText('他 2 件')).toBeTruthy();
  });

  it('https 以外の URL はリンクにしない', () => {
    render(<AdvisoryPanel items={[advisory(1, { url: 'javascript:alert(1)' }), advisory(2, { url: 'http://e.com' })]} />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('0件と取得できない場合を区別して出す', () => {
    const view = render(<AdvisoryPanel items={[]} />);
    expect(screen.getByText('直近14日に公開された重大な脆弱性はありません')).toBeTruthy();
    view.rerender(<AdvisoryPanel items={undefined} />);
    expect(screen.getByText('セキュリティアップデートの情報を取得できません')).toBeTruthy();
  });
});
