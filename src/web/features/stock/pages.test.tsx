import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { HttpResponse, http } from 'msw';
import { type PerformanceFile, RankingFileSchema, StockDetailSchema } from '../../../shared/schema/stock';
import { readLegacyJson } from '../../../shared/schema/legacy-data.testutil';
import { makeQueryClient, useStockDataServer } from './stock.testutil';
import { routeTree } from '../../routeTree.gen';

const server = useStockDataServer();

const composite = RankingFileSchema.parse(readLegacyJson('stock', 'ranking-composite.json'));

// jsdom 未実装の window.scrollTo を、ルーターの遷移時のスクロール復元が呼ぶ
beforeAll(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(cleanup);

function renderAt(url: string) {
  const queryClient = makeQueryClient();
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const bodyRowCount = () => {
  const [, ...rows] = screen.getAllByRole('row');
  return rows.length;
};

const etf = (code: string, market: 'JP' | 'US', distributionYield: number | null) => ({
  code,
  name: `ETF ${code}`,
  market,
  category: 'index',
  price: 100,
  priceDate: '2026-12-25',
  distributionYield,
  return1y: 0.1,
  return3y: null,
  return5y: null,
  returnJpy1y: 0.1,
  returnJpy3y: null,
  returnJpy5y: null,
  maxDrawdown: null,
  volatility: null,
  expenseRatioPct: null,
  expenseRatioCheckedAt: null,
  expenseRatioUrl: null,
});

describe('/stock/etf', () => {
  const serve = () =>
    server.use(
      http.get('*/data/stock/etf.json', () =>
        HttpResponse.json({
          updatedAt: '2026-12-26T00:00:00Z',
          etfs: [etf('AAA', 'US', null), etf('BBB', 'JP', 0.01), etf('CCC', 'US', 0.03)],
        }),
      ),
    );
  const names = () => screen.getAllByText(/^ETF [A-Z]{3}$/).map((e) => e.textContent);

  it('初期の並びは円換算の分配金込み 5 年の降順で、値の無い行は末尾に置く', async () => {
    server.use(
      http.get('*/data/stock/etf.json', () =>
        HttpResponse.json({
          updatedAt: '2026-12-26T00:00:00Z',
          etfs: [
            etf('AAA', 'US', null),
            { ...etf('BBB', 'JP', 0.01), totalReturnJpy5y: 0.2 },
            { ...etf('CCC', 'US', 0.03), totalReturnJpy5y: 0.5 },
          ],
        }),
      ),
    );
    renderAt('/stock/etf');
    await waitFor(() => expect(names()).toEqual(['ETF CCC', 'ETF BBB', 'ETF AAA']));
    fireEvent.click(screen.getByRole('button', { name: /5年\(円\)/ }));
    await waitFor(() => expect(names()).toEqual(['ETF BBB', 'ETF CCC', 'ETF AAA']));
  });

  it('ドル建ての値は米国 ETF だけに添える', async () => {
    serve();
    renderAt('/stock/etf');
    await screen.findByText('3 / 3 件');
    const usd = (name: string) => within(screen.getByText(name).closest('tr')!).queryAllByText(/^ドル /);
    expect(usd('ETF AAA')).toHaveLength(3);
    expect(usd('ETF BBB')).toHaveLength(0);
  });

  it('分配金込みの項目が無い etf.json も表示する', async () => {
    serve();
    renderAt('/stock/etf?sort=r5');
    expect(await screen.findByText('3 / 3 件')).toBeTruthy();
    expect(names()).toEqual(['ETF AAA', 'ETF BBB', 'ETF CCC']);
  });

  it('列見出しで並べ替え、値の無い行は末尾に置く', async () => {
    serve();
    renderAt('/stock/etf');
    fireEvent.click(await screen.findByRole('button', { name: /分配利回り/ }));
    await waitFor(() => expect(names()).toEqual(['ETF CCC', 'ETF BBB', 'ETF AAA']));
    fireEvent.click(screen.getByRole('button', { name: /分配利回り/ }));
    await waitFor(() => expect(names()).toEqual(['ETF BBB', 'ETF CCC', 'ETF AAA']));
  });

  it('URL の市場で絞り込む', async () => {
    serve();
    renderAt('/stock/etf?market=US');
    expect(await screen.findByText('2 / 3 件')).toBeTruthy();
    expect(names()).toEqual(['ETF AAA', 'ETF CCC']);
  });

  it('データが未公開でもエラーにしない', async () => {
    renderAt('/stock/etf');
    expect(await screen.findByText('ETF のデータはまだありません')).toBeTruthy();
  });
});

describe('/stock', () => {
  it('ランキングを 50 件ずつ表に出し、鮮度と免責を上部に出す', async () => {
    renderAt('/stock');

    expect(await screen.findByRole('heading', { name: /総合スコアランキング/ })).toBeTruthy();
    expect(bodyRowCount()).toBe(50);
    expect(screen.getByText(`${composite.length} / ${composite.length} 件`)).toBeTruthy();
    expect(screen.getAllByText(/投資助言ではありません/).length).toBeGreaterThan(0);
    await screen.findByText(/更新/);
    expect(screen.getByRole('link', { name: composite[0]?.code ?? '' }).getAttribute('href')).toBe(
      `/stock/${composite[0]?.code}`,
    );
  });

  it('株価基準日があれば出し、無い旧データでは出さない', async () => {
    renderAt('/stock');
    await screen.findByRole('heading', { name: /総合スコアランキング/ });
    expect(screen.queryByText(/株価基準日/)).toBeNull();
    cleanup();

    server.use(
      http.get('*/data/stock/ranking-composite.json', () =>
        HttpResponse.json(composite.map((r) => ({ ...r, priceDate: '2026-10-02' }))),
      ),
    );
    renderAt('/stock');
    expect(await screen.findByText('株価基準日 2026-10-02')).toBeTruthy();
  });

  it('戦略タブを出し、URL の戦略で別のランキングを読む', async () => {
    renderAt('/stock?strategy=graham');

    expect(await screen.findByRole('heading', { name: /グレアム流ランキング/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '清原流' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'グレアム流' }).getAttribute('aria-selected')).toBe('true');
  });

  it('時価総額の下限を入力すると行が減り、URL に載る', async () => {
    const router = renderAt('/stock?pageSize=200');
    await screen.findByRole('heading', { name: /総合スコアランキング/ });
    expect(bodyRowCount()).toBe(composite.length);

    const expected = composite.filter((r) => r.marketCap >= 100 * 100_000_000).length;
    fireEvent.change(screen.getByLabelText('時価総額の下限（億円）'), { target: { value: '100' } });

    await waitFor(() => expect(bodyRowCount()).toBe(expected));
    expect(router.state.location.search).toMatchObject({ minCap: 100 });
    expect(screen.getByRole('button', { name: '絞り込みを解除' })).toBeTruthy();
  });

  it('時価総額に解釈できない文字列を入れると、その欄にエラーを出し URL は直前の値のまま', async () => {
    const router = renderAt('/stock?pageSize=200&minCap=100');
    await screen.findByRole('heading', { name: /総合スコアランキング/ });
    const input = screen.getByLabelText('時価総額の下限（億円）');
    expect(input.getAttribute('aria-invalid')).toBeNull();

    fireEvent.change(input, { target: { value: 'abc' } });

    expect(input.getAttribute('aria-invalid')).toBe('true');
    const message = screen.getByText('0 以上の数値を入力してください');
    expect(input.getAttribute('aria-describedby')).toBe(message.id);
    expect(screen.getByLabelText('時価総額の上限（億円）').getAttribute('aria-invalid')).toBeNull();
    expect((input as HTMLInputElement).value).toBe('abc');
    expect(router.state.location.search).toMatchObject({ minCap: 100 });

    fireEvent.change(input, { target: { value: '1.' } });

    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByText('0 以上の数値を入力してください')).toBeNull();
    expect((input as HTMLInputElement).value).toBe('1.');
    await waitFor(() => expect(router.state.location.search).toMatchObject({ minCap: 1 }));
  });

  it('時価総額の下限が上限を超えると両方の欄にエラーを出し、絞り込み自体は適用する', async () => {
    const router = renderAt('/stock?pageSize=200');
    await screen.findByRole('heading', { name: /総合スコアランキング/ });
    const min = screen.getByLabelText('時価総額の下限（億円）');
    const max = screen.getByLabelText('時価総額の上限（億円）');

    fireEvent.change(min, { target: { value: '200' } });
    fireEvent.change(max, { target: { value: '100' } });

    expect(min.getAttribute('aria-invalid')).toBe('true');
    expect(max.getAttribute('aria-invalid')).toBe('true');
    const message = screen.getByText('下限が上限を超えています');
    expect(min.getAttribute('aria-describedby')).toBe(message.id);
    expect(max.getAttribute('aria-describedby')).toBe(message.id);
    await waitFor(() => expect(router.state.location.search).toMatchObject({ minCap: 200, maxCap: 100 }));
    expect(await screen.findByText('条件に合う銘柄がありません')).toBeTruthy();

    fireEvent.change(min, { target: { value: '100' } });

    expect(min.getAttribute('aria-invalid')).toBeNull();
    expect(max.getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByText('下限が上限を超えています')).toBeNull();
  });

  it('除外セクターのチェックで該当銘柄が消える', async () => {
    renderAt('/stock?pageSize=200');
    await screen.findByRole('heading', { name: /総合スコアランキング/ });
    const sector = composite.find((r) => r.sector33Name)?.sector33Name as string;
    const expected = composite.filter((r) => r.sector33Name !== sector).length;

    fireEvent.click(screen.getByLabelText(sector));

    await waitFor(() => expect(bodyRowCount()).toBe(expected));
  });

  it('条件に合う銘柄がなければその旨を出す', async () => {
    renderAt('/stock?minCap=99999999');
    expect(await screen.findByText('条件に合う銘柄がありません')).toBeTruthy();
  });

  it('壊れた search params は無かったことにして表示する', async () => {
    renderAt('/stock?strategy=nope&minCap=abc');
    expect(await screen.findByRole('heading', { name: /総合スコアランキング/ })).toBeTruthy();
  });

  it('列見出しのクリックで並べ替え、URL に載る', async () => {
    const router = renderAt('/stock');
    await screen.findByRole('heading', { name: /総合スコアランキング/ });

    fireEvent.click(within(screen.getAllByRole('columnheader')[4] as HTMLElement).getByRole('button'));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ sort: 'marketCap', desc: true }));
  });
});

const performanceFile: PerformanceFile = {
  priceDate: '2026-12-10',
  strategies: {
    kiyohara: [
      { date: '2026-12-03', index: 100 },
      { date: '2026-12-10', index: 104.5 },
    ],
    graham: [
      { date: '2026-12-03', index: 100 },
      { date: '2026-12-10', index: 97 },
    ],
  },
  benchmark: [
    { date: '2026-12-03', index: 100 },
    { date: '2026-12-10', index: 101 },
  ],
};

describe('/stock の RSS 株価', () => {
  const serve = (latestPriceDate: string) =>
    server.use(
      http.get('*/data/stock/ranking-composite.json', () =>
        HttpResponse.json(composite.map((r) => ({ ...r, priceDate: '2026-10-02' }))),
      ),
      http.get('*/data/stock/latest.json', () =>
        HttpResponse.json({
          importedAt: '2026-12-25T00:00:00Z',
          priceDate: latestPriceDate,
          quotes: {
            [composite[0]!.code]: {
              price: 1234,
              quotedOn: '2026-12-25',
              change: 0.6,
              per: null,
              pbr: null,
              dividendYield: null,
              scores: null,
              suspectedSplit: true,
            },
          },
        }),
      ),
    );

  it('株価基準日が同じなら列と注記、分割の疑いを出す', async () => {
    serve('2026-10-02');
    renderAt('/stock');
    expect(await screen.findByRole('button', { name: /最新スコア/ })).toBeTruthy();
    expect(screen.getByText('1,234円')).toBeTruthy();
    expect(screen.getByText('分割の疑い')).toBeTruthy();
    expect(screen.getByText('RSS 株価 2026-12-25（1 銘柄）')).toBeTruthy();
    expect(screen.getByText(/上位 20 銘柄を合わせた範囲だけ/)).toBeTruthy();
  });

  it('株価基準日が違えば取り直しを促し、列を出さない', async () => {
    serve('2026-09-25');
    renderAt('/stock');
    expect(await screen.findByText(/RSS の株価を取り直してください/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /最新スコア/ })).toBeNull();
  });
});

describe('/stock の RSS 株価の読み込み', () => {
  const quote = (quotedOn: string | null) => ({
    price: 100,
    quotedOn,
    change: null,
    per: null,
    pbr: null,
    dividendYield: null,
    scores: null,
    suspectedSplit: false,
  });

  it('株価の日付が混ざれば範囲を出す', async () => {
    server.use(
      http.get('*/data/stock/ranking-composite.json', () =>
        HttpResponse.json(composite.map((r) => ({ ...r, priceDate: '2026-10-02' }))),
      ),
      http.get('*/data/stock/latest.json', () =>
        HttpResponse.json({
          importedAt: '2026-12-25T00:00:00Z',
          priceDate: '2026-10-02',
          quotes: { '9990': quote('2026-12-25'), '9991': quote('2026-12-24'), '9992': quote(null) },
        }),
      ),
    );
    renderAt('/stock?sort=latestScore');
    expect(await screen.findByText('RSS 株価 2026-12-24〜2026-12-25（3 銘柄）')).toBeTruthy();
  });

  it('壊れていれば取り込み直しを促す', async () => {
    server.use(
      http.get('*/data/stock/ranking-composite.json', () =>
        HttpResponse.json(composite.map((r) => ({ ...r, priceDate: '2026-10-02' }))),
      ),
      http.get('*/data/stock/latest.json', () => new HttpResponse('{', { status: 200 })),
    );
    renderAt('/stock');
    expect(await screen.findByText(/読み込めませんでした。pnpm quotes import/)).toBeTruthy();
  });

  it('404 なら何も出さずにページを出す', async () => {
    renderAt('/stock?sort=latestScore');
    expect((await screen.findAllByRole('row')).length).toBeGreaterThan(1);
    expect(screen.queryByText(/pnpm quotes import/)).toBeNull();
  });
});

describe('/stock の成績推移', () => {
  it('成績データがあればランキングの下にグラフと最新の騰落率を出す', async () => {
    server.use(http.get('*/data/stock/performance.json', () => HttpResponse.json(performanceFile)));
    renderAt('/stock');

    expect(await screen.findByRole('heading', { name: '戦略の成績推移' })).toBeTruthy();
    expect(screen.getByText('+4.50%')).toBeTruthy();
    expect(screen.getByText('-3.00%')).toBeTruthy();
    expect(screen.getByText('+1.00%')).toBeTruthy();
    expect(screen.getByText('全銘柄平均')).toBeTruthy();
    expect(screen.getByText(/過去の成績は将来の成果を保証しません/)).toBeTruthy();
    expect(bodyRowCount()).toBe(50);
  });

  it('1 点しかない間はグラフを出さず、蓄積中と伝える', async () => {
    server.use(
      http.get('*/data/stock/performance.json', () =>
        HttpResponse.json({
          priceDate: '2026-12-03',
          strategies: { kiyohara: [{ date: '2026-12-03', index: 100 }] },
          benchmark: [{ date: '2026-12-03', index: 100 }],
        } satisfies PerformanceFile),
      ),
    );
    renderAt('/stock');

    expect(await screen.findByText('成績データを蓄積中です（日次で更新されます）')).toBeTruthy();
    expect(screen.queryByText('最新の騰落率')).toBeNull();
  });

  it('performance.json が取れなくてもランキングはそのまま出る', async () => {
    renderAt('/stock');

    expect(await screen.findByRole('heading', { name: /総合スコアランキング/ })).toBeTruthy();
    expect(bodyRowCount()).toBe(50);
    expect(screen.queryByRole('heading', { name: '戦略の成績推移' })).toBeNull();
    expect(screen.queryByText('データ取得エラー')).toBeNull();
  });
});

describe('/stock/$code', () => {
  it('概要、財務グラフの見出し、スコア、外部リンクを出す', async () => {
    const detail = StockDetailSchema.parse(readLegacyJson('stock', 'stock-0001.json'));
    renderAt('/stock/0001');

    expect(await screen.findByRole('heading', { name: detail.profile.name })).toBeTruthy();
    expect(screen.getByText('財務推移（単位：億円）')).toBeTruthy();
    expect(screen.getByText('投資視点スコア')).toBeTruthy();
    expect(screen.getAllByRole('meter')).toHaveLength(Object.keys(detail.strategies).length);
    expect(screen.getByRole('link', { name: /kabutan/ }).getAttribute('href')).toContain('code=0001');
    expect(screen.getByRole('link', { name: /ランキングに戻る/ }).getAttribute('href')).toBe('/stock');
  });

  it('株価基準日があれば出し、無い旧データでは出さない', async () => {
    const detail = StockDetailSchema.parse(readLegacyJson('stock', 'stock-0001.json'));
    renderAt('/stock/0001');
    await screen.findByRole('heading', { name: detail.profile.name });
    expect(screen.queryByText(/株価基準日/)).toBeNull();
    cleanup();

    server.use(
      http.get('*/data/stock/stocks/0001.json', () => HttpResponse.json({ ...detail, priceDate: '2026-10-02' })),
    );
    renderAt('/stock/0001');
    expect(await screen.findByText('株価基準日 2026-10-02')).toBeTruthy();
  });

  it('存在しない銘柄はエラーを出し、ランキングへ戻れる', async () => {
    renderAt('/stock/0000');
    expect(await screen.findByText(/銘柄データの取得に失敗しました/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /ランキングに戻る/ })).toBeTruthy();
  });
});
