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
  article(`h${n}`, { category: 'security', importance: '高', publishedAt: `2026-12-0${n}T00:00:00.000Z` });

const FILES: Record<string, unknown> = {
  '/data/tech/kev.json': [kev('CVE-2026-0007', '2026-12-19'), kev('CVE-2026-0008', '2026-12-18')],
  '/data/tech/articles.json': [
    ...[1, 2, 3, 4, 5, 6].map(high),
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

    const articles = await block('重要度が高い security 記事');
    await within(articles).findByText('Title h6');
    expect(within(articles).getAllByRole('listitem').map((li) => li.textContent)).toEqual(
      [6, 5, 4, 3, 2].map((n) => `Title h${n}`),
    );

    const eolBlock = await block('90日以内の EOL');
    expect(await within(eolBlock).findByText('near 1')).toBeTruthy();
    expect(within(eolBlock).getByText('残90日')).toBeTruthy();
    expect(within(eolBlock).getAllByRole('listitem')).toHaveLength(1);

    const risk = await block('経済の総合リスク');
    expect(await within(risk).findByText('62')).toBeTruthy();
    expect(within(risk).getByText('やや高い')).toBeTruthy();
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
