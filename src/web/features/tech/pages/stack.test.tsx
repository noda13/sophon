import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { TECH_STACK_STORAGE_KEY } from '../composables/useTechStack';
import { articlesSearchSchema } from '../search';
import { article, renderRoute, stubScrollTo } from '../testutil';
import { ArticlesPage } from './ArticlesPage';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
  window.localStorage.clear();
});
afterAll(() => server.close());
stubScrollTo();

function serve() {
  server.use(
    http.get('*/data/tech/meta.json', () => new HttpResponse(null, { status: 404 })),
    http.get('*/data/tech/kev.json', () => HttpResponse.json([])),
    http.get('*/data/tech/advisories.json', () => HttpResponse.json([])),
    http.get('*/data/tech/eol.json', () => HttpResponse.json([])),
    http.get('*/data/tech/articles.json', () =>
      HttpResponse.json([
        article('1', { originalTitle: 'Other post' }),
        article('2', { originalTitle: 'React post', cves: ['CVE-2026-2222'] }),
      ]),
    ),
  );
}

const renderPage = (url: string) =>
  renderRoute({ url, schema: articlesSearchSchema, component: (route) => <ArticlesPage route={route} /> });
const titles = () => screen.getAllByRole('link', { name: / post$/ }).map((a) => a.textContent);
const register = () =>
  window.localStorage.setItem(TECH_STACK_STORAGE_KEY, JSON.stringify({ packages: [], products: ['React'] }));

describe('使用技術の絞り込み', () => {
  it('未登録なら mine を無視して今の並びのまま出す', async () => {
    serve();
    renderPage('/tech?category=all&mine=true');

    await screen.findByRole('link', { name: 'Other post' });
    expect(titles()).toEqual(['Other post', 'React post']);
    expect(screen.queryByText('関係あり')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('登録ありなら該当を先頭にし、切り替えを URL に反映する', async () => {
    register();
    serve();
    const t = renderPage('/tech?category=all');

    await screen.findByRole('link', { name: 'React post' });
    expect(titles()).toEqual(['React post', 'Other post']);
    expect(screen.getAllByText('関係あり')).toHaveLength(1);

    fireEvent.click(screen.getByRole('checkbox', { name: '関係ありだけ表示' }));
    await waitFor(() => expect(titles()).toEqual(['React post']));
    expect(t.router.state.location.search).toEqual({ category: 'all', mine: true });
  });

  it('package.json を取り込んで保存する', async () => {
    serve();
    renderPage('/tech');

    fireEvent.click(await screen.findByRole('button', { name: '使用技術を設定' }));
    const textarea = await screen.findByRole('textbox', { name: 'package.json' });
    fireEvent.change(textarea, { target: { value: '{' } });
    fireEvent.click(screen.getByRole('button', { name: '取り込む' }));
    expect(screen.getByRole('alert').textContent).toBe('JSON として読めません');

    fireEvent.change(textarea, { target: { value: '{"dependencies":{"react":"19"}}' } });
    fireEvent.click(screen.getByRole('button', { name: '取り込む' }));
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    expect(JSON.parse(window.localStorage.getItem(TECH_STACK_STORAGE_KEY)!)).toEqual({
      packages: [{ ecosystem: 'npm', name: 'react' }],
      products: [],
    });
  });

  it('CVE で検索できる', async () => {
    serve();
    renderPage('/tech?category=all&q=cve-2026-2222');

    await screen.findByRole('link', { name: 'React post' });
    expect(titles()).toEqual(['React post']);
  });
});
