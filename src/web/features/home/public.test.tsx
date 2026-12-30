import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { routeTree } from '../../routeTree.gen';
import { makeQueryClient } from '../stock/stock.testutil';

const fetched: string[] = [];

beforeAll(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
beforeEach(() => {
  fetched.length = 0;
  vi.stubEnv('DEV', false);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      fetched.push(String(input instanceof Request ? input.url : input));
      return new Response(null, { status: 404 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function renderAt(path: string) {
  const queryClient = makeQueryClient();
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const marketFetches = () =>
  fetched.filter((url) => /data\/(stock\/|econ\/(indicators|composite-risk|risks|risk-history))/.test(url));

describe('本番ビルド', () => {
  it('ホームに stock と総合リスクを出さず、取得もしない', async () => {
    renderAt('/');

    await screen.findByRole('link', { name: /経済ニュースと今後の予定/ });
    await vi.waitFor(() => expect(fetched.some((url) => url.endsWith('/data/econ/events.json'))).toBe(true));
    expect(screen.queryByRole('link', { name: 'stock' })).toBeNull();
    expect(screen.queryByRole('link', { name: /銘柄ランキング/ })).toBeNull();
    expect(screen.queryByRole('region', { name: '経済の総合リスク' })).toBeNull();
    expect(marketFetches()).toEqual([]);
  });

  it.each(['/stock', '/stock/etf', '/stock/1301'])('%s はホームへ移る', async (path) => {
    const router = renderAt(path);

    await screen.findByRole('link', { name: /経済ニュースと今後の予定/ });
    expect(router.state.location.pathname).toBe('/');
    expect(marketFetches()).toEqual([]);
  });

  it('/econ はニュースと予定だけを出す', async () => {
    renderAt('/econ');

    await screen.findByRole('region', { name: '注目ニュース' });
    expect(screen.getByRole('region', { name: '今後の注目イベント' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: '経済指標' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'リスク評価' })).toBeNull();
    expect(marketFetches()).toEqual([]);
  });

  it('/econ は取得できたニュースと予定を表示する', async () => {
    const files: Record<string, unknown> = {
      'news.json': [
        {
          id: 'n1',
          source: 'boj',
          originalTitle: '架空のニュース',
          originalUrl: 'https://example.com/news',
          publishedAt: new Date().toISOString(),
          summaryJa: '架空の要約。',
          relevanceScore: 90,
          riskCategories: [],
        },
      ],
      'events.json': [{ date: '2999-01-01', titleJa: '架空の予定', region: 'JP', importance: 'high' }],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const name = String(input instanceof Request ? input.url : input).split('/').at(-1) ?? '';
        return name in files ? Response.json(files[name]) : new Response(null, { status: 404 });
      }),
    );

    renderAt('/econ');

    expect(await screen.findByText('架空のニュース')).toBeTruthy();
    expect(screen.getByText('架空の予定')).toBeTruthy();
  });
});
