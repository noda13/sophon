import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { routeTree } from '../../routeTree.gen';
import { makeQueryClient } from '../stock/stock.testutil';
import { article } from '../tech/testutil';

beforeAll(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 26, 12));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const kev = (cve: string, dateAdded: string) => ({
  cve,
  vendor: 'Acme',
  product: 'Gateway',
  name: cve,
  dateAdded,
  dueDate: '2027-01-15',
  ransomware: false,
});

const eol = (product: string, date: string) => ({ product, cycle: '1', eol: date, daysLeft: 0 });

const high = (n: number) =>
  article(`h${n}`, { category: 'security', importance: '高', publishedAt: `2026-12-2${n}T00:00:00.000Z` });

const advisory = (ghsaId: string, severity: 'critical' | 'high', name: string) => ({
  ghsaId,
  summary: ghsaId,
  severity,
  publishedAt: '2026-12-25T00:00:00.000Z',
  url: `https://github.com/advisories/${ghsaId}`,
  packages: [{ ecosystem: 'npm', name, range: '< 2.0.0', patched: '2.0.0' }],
  kev: false,
});

const event = (date: string, titleJa: string) => ({ date, titleJa, region: 'US', importance: 'high' });

const FILES: Record<string, unknown> = {
  '/data/tech/advisories.json': [advisory('GHSA-crit', 'critical', 'left'), advisory('GHSA-high', 'high', 'mine')],
  '/data/econ/events.json': [event('2027-01-02', 'within'), event('2027-01-03', 'beyond')],
  '/data/tech/meta.json': {
    source: 'tech',
    generatedAt: '2026-12-26T00:00:00.000Z',
    run: { status: 'partial', counts: {}, errors: [] },
  },
  '/data/tech/kev.json': [kev('CVE-2026-0007', '2026-12-19'), kev('CVE-2026-0008', '2026-12-18')],
  '/data/tech/articles.json': [
    ...[1, 2, 3, 4, 5, 6].map(high),
    article('old', { category: 'security', importance: '高', publishedAt: '2026-12-19T00:00:00.000Z' }),
    article('mid', { category: 'security', importance: '中' }),
    article('trend', { category: 'trend', importance: '高' }),
  ],
  '/data/tech/eol.json': [eol('near', '2027-03-26'), eol('far', '2027-03-27'), eol('ended', '2026-12-25')],
  '/data/econ/composite-risk.json': {
    compositeScore: 62,
    level: 'elevated',
    delta: 3,
    breakdown: [],
    updatedAt: '2026-12-26T00:00:00.000Z',
  },
};

function renderHome(files: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input instanceof Request ? input.url : input);
      const path = Object.keys(files).find((key) => url.endsWith(key));
      return path ? Response.json(files[path]) : new Response(null, { status: 404 });
    }),
  );
  const queryClient = makeQueryClient();
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/'] }),
    context: { queryClient },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const block = async (name: string) => (await screen.findByRole('region', { name })) as HTMLElement;

describe('今日の重要事項', () => {
  it('直近7日の KEV、重要度が高い security 記事5件、90日以内の EOL、総合リスクを出す', async () => {
    renderHome(FILES);

    const kevBlock = await block('直近7日に追加された KEV');
    expect(await within(kevBlock).findByText('CVE-2026-0007')).toBeTruthy();
    expect(within(kevBlock).queryByText('CVE-2026-0008')).toBeNull();

    const articles = await block('直近7日の重要度が高い security 記事');
    await within(articles).findByText('Title h6');
    expect(within(articles).getAllByRole('listitem').map((li) => li.textContent)).toEqual(
      [6, 5, 4, 3, 2].map((n) => `Title h${n}`),
    );

    const updates = await block('critical のセキュリティアップデート');
    expect(await within(updates).findByText('GHSA-crit')).toBeTruthy();
    expect(within(updates).queryByText('GHSA-high')).toBeNull();

    const events = await block('7日以内の経済予定');
    expect(await within(events).findByText('within')).toBeTruthy();
    expect(within(events).queryByText('beyond')).toBeNull();

    expect(await screen.findByText('tech: 一部の収集に失敗しています')).toBeTruthy();
    expect(screen.queryByText('新着')).toBeNull();

    const eolBlock = await block('90日以内の EOL');
    expect(await within(eolBlock).findByText('near 1')).toBeTruthy();
    expect(within(eolBlock).getByText('残90日')).toBeTruthy();
    expect(within(eolBlock).getAllByRole('listitem')).toHaveLength(1);

    const risk = await block('経済の総合リスク');
    expect(await within(risk).findByText('62')).toBeTruthy();
    expect(within(risk).getByText('やや高い')).toBeTruthy();
  });

  it('使用技術を登録していれば関係するアップデートを出す', async () => {
    localStorage.setItem(
      'sophon-tech-stack',
      JSON.stringify({ packages: [{ ecosystem: 'npm', name: 'mine' }], products: [] }),
    );
    renderHome(FILES);

    const updates = await block('使用技術に関係するセキュリティアップデート');
    expect(await within(updates).findByText('GHSA-high')).toBeTruthy();
    expect(within(updates).queryByText('GHSA-crit')).toBeNull();
  });

  it('前回の訪問で見ていない項目に新着の印を付ける', async () => {
    const visitedAt = new Date(2026, 11, 25, 12).getTime();
    localStorage.setItem(
      'sophon-home-visit',
      JSON.stringify({ visitedAt, previous: {}, current: { kev: ['CVE-2026-0008'] } }),
    );
    renderHome(FILES);

    const kevBlock = await block('直近7日に追加された KEV');
    expect(await within(kevBlock).findByText('新着')).toBeTruthy();
    // 前回の記録がない種類には付けない
    const updates = await block('critical のセキュリティアップデート');
    await within(updates).findByText('GHSA-crit');
    expect(within(updates).queryByText('新着')).toBeNull();
  });

  it('1つ取得に失敗しても他は出す', async () => {
    const { '/data/tech/kev.json': _, ...rest } = FILES;
    renderHome(rest);

    const kevBlock = await block('直近7日に追加された KEV');
    expect(await within(kevBlock).findByText('取得できませんでした')).toBeTruthy();
    expect(await within(await block('経済の総合リスク')).findByText('62')).toBeTruthy();
    expect(await within(await block('90日以内の EOL')).findByText('near 1')).toBeTruthy();
  });
});
