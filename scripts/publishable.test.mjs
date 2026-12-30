import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPublishable } from './publishable.mjs';

const root = join('/tmp', 'data');
const check = (path) => isPublishable(root, join(root, path));

describe('isPublishable', () => {
  it('市場の数値を含む stock と econ のファイルは公開しない', () => {
    for (const path of [
      'stock',
      'stock/etf.json',
      'stock/meta.json',
      'stock/stocks/1301.json',
      'stock-published/etf.json',
      'econ/indicators.json',
      'econ/indicators-history.json',
      'econ/composite-risk.json',
      'econ/risks.json',
      'econ/risk-history.json',
      'econ/seen-ids.json',
    ]) {
      expect(check(path), path).toBe(false);
    }
  });

  it('econ のニュースと予定、tech、issue は公開する', () => {
    for (const path of ['econ', 'econ/news.json', 'econ/events.json', 'econ/meta.json', 'tech/articles.json', 'issue/meta.json']) {
      expect(check(path), path).toBe(true);
    }
    expect(check('tech/seen-ids.json')).toBe(false);
    expect(check('.git/config')).toBe(false);
  });
});
