import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EconomicIndicator, NewsArticle, RiskAssessment, RiskCategory } from '../../../shared/schema/econ';
import { generateStructured, type LlmConfig } from '../../core/llm';
import { assess as assessWith, computeQuantSignal, mergeRisks } from './assess';

vi.mock('../../core/llm', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../core/llm')>()),
  generateStructured: vi.fn(),
}));

const CONFIG: LlmConfig = { provider: 'groq', model: 'm', apiKey: 'k' };
const NOW = new Date('2026-10-24T09:00:00.000Z');
const assess = (news: NewsArticle[], indicators: EconomicIndicator[], prev: RiskAssessment[], opts?: { signal?: AbortSignal }) =>
  assessWith(news, indicators, prev, CONFIG, NOW, opts);

function risk(category: string, score: number, level: RiskAssessment['level'] = 'low'): RiskAssessment {
  return { category: category as RiskCategory, score, level, summaryJa: '', factorsJa: [], assessedAt: '' };
}

function ind(code: string, value: number, previousValue: number | null = null): EconomicIndicator {
  return { code, name: code, value, previousValue, unit: '', source: 'test', recordedAt: '2026-10-24T00:00:00.000Z' };
}

describe('computeQuantSignal: currency_finance', () => {
  it('uses VIX alone as round(vix / 60 * 100)', () => {
    expect(computeQuantSignal('currency_finance', [ind('VIX', 30)])).toBe(50);
    expect(computeQuantSignal('currency_finance', [ind('VIX', 20)])).toBe(33);
    expect(computeQuantSignal('currency_finance', [ind('VIX', 21)])).toBe(35);
    expect(computeQuantSignal('currency_finance', [ind('VIX', 60)])).toBe(100);
  });

  it('caps the VIX signal at 100', () => {
    expect(computeQuantSignal('currency_finance', [ind('VIX', 61)])).toBe(100);
    expect(computeQuantSignal('currency_finance', [ind('VIX', 90)])).toBe(100);
  });

  it('treats a VIX of 0 as a present indicator with signal 0, not as missing', () => {
    expect(computeQuantSignal('currency_finance', [ind('VIX', 0)])).toBe(0);
  });

  it('scores an inverted curve (UST10Y < UST3M) as round(abs(spread) / 3 * 100)', () => {
    const curve = (t10y: number, t3m: number) => [ind('UST10Y', t10y), ind('UST3M', t3m)];
    expect(computeQuantSignal('currency_finance', curve(4.5, 5))).toBe(17);
    expect(computeQuantSignal('currency_finance', curve(3, 5))).toBe(67);
    expect(computeQuantSignal('currency_finance', curve(2, 5))).toBe(100);
  });

  it('caps the yield-curve signal at 100 for spreads below -3', () => {
    expect(computeQuantSignal('currency_finance', [ind('UST10Y', 1), ind('UST3M', 5)])).toBe(100);
  });

  it('scores a non-inverted curve as 0 and still counts it as a component', () => {
    expect(computeQuantSignal('currency_finance', [ind('UST10Y', 4), ind('UST3M', 3)])).toBe(0);
  });

  it('scores a flat curve (spread exactly 0) as 0', () => {
    expect(computeQuantSignal('currency_finance', [ind('UST10Y', 4), ind('UST3M', 4)])).toBe(0);
  });

  it('ignores a lone UST10Y or UST3M because the spread needs both', () => {
    expect(computeQuantSignal('currency_finance', [ind('UST10Y', 3)])).toBeNull();
    expect(computeQuantSignal('currency_finance', [ind('UST3M', 5)])).toBeNull();
    expect(computeQuantSignal('currency_finance', [ind('VIX', 30), ind('UST3M', 5)])).toBe(50);
  });

  it('averages VIX and an inverted curve', () => {
    const indicators = [ind('VIX', 30), ind('UST10Y', 3), ind('UST3M', 5)];
    expect(computeQuantSignal('currency_finance', indicators)).toBe(59);
  });

  it('averages VIX with a non-inverted curve at zero rather than dropping the curve', () => {
    const indicators = [ind('VIX', 30), ind('UST10Y', 4), ind('UST3M', 3)];
    expect(computeQuantSignal('currency_finance', indicators)).toBe(25);
  });

  it('returns null when neither VIX nor a full curve is available', () => {
    expect(computeQuantSignal('currency_finance', [])).toBeNull();
    expect(computeQuantSignal('currency_finance', [ind('WTI', 80, 70), ind('GOLD', 2000, 1900)])).toBeNull();
  });
});

describe('computeQuantSignal: geopolitics_supply_chain', () => {
  it('scores WTI as round(abs(change %) / 10 * 100)', () => {
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('WTI', 103, 100)])).toBe(30);
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('WTI', 109, 100)])).toBe(90);
  });

  it('treats price drops the same as price rises', () => {
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('WTI', 97, 100)])).toBe(30);
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('GOLD', 90, 100)])).toBe(100);
  });

  it('reaches 100 at exactly a 10% move', () => {
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('GOLD', 110, 100)])).toBe(100);
  });

  it('caps the signal at 100 for moves above 10%', () => {
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('WTI', 150, 100)])).toBe(100);
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('WTI', 10, 100)])).toBe(100);
  });

  it('averages WTI and GOLD', () => {
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('WTI', 103, 100), ind('GOLD', 110, 100)])).toBe(65);
  });

  it('contributes 0 but still counts the indicator when previousValue is null', () => {
    const indicators = [ind('WTI', 80, null), ind('GOLD', 105, 100)];
    expect(computeQuantSignal('geopolitics_supply_chain', indicators)).toBe(25);
  });

  it('contributes 0 but still counts the indicator when previousValue is 0', () => {
    const indicators = [ind('WTI', 80, 0), ind('GOLD', 105, 100)];
    expect(computeQuantSignal('geopolitics_supply_chain', indicators)).toBe(25);
  });

  it('returns 0 rather than null for a single indicator without a previous value', () => {
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('WTI', 80, null)])).toBe(0);
  });

  it('uses a single available indicator on its own', () => {
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('GOLD', 105, 100)])).toBe(50);
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('WTI', 105, 100)])).toBe(50);
  });

  it('returns null when neither WTI nor GOLD is available', () => {
    expect(computeQuantSignal('geopolitics_supply_chain', [])).toBeNull();
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('VIX', 40, 20)])).toBeNull();
  });
});

describe('computeQuantSignal: stale indicators', () => {
  it('ignores indicators flagged stale', () => {
    expect(computeQuantSignal('currency_finance', [{ ...ind('VIX', 60), stale: true }])).toBeNull();
    expect(computeQuantSignal('currency_finance', [{ ...ind('VIX', 60), stale: true }, ind('UST10Y', 3), ind('UST3M', 5)])).toBe(67);
  });
});

describe('computeQuantSignal: other categories', () => {
  const all = [
    ind('VIX', 40, 20),
    ind('UST10Y', 3, 4),
    ind('UST3M', 5, 5),
    ind('WTI', 120, 100),
    ind('GOLD', 2200, 2000),
  ];

  it.each(['technology', 'social_policy', 'unknown', ''])('returns null for %j even with full data', (category) => {
    expect(computeQuantSignal(category, all)).toBeNull();
  });

  it('does not let geopolitics indicators leak into currency_finance', () => {
    expect(computeQuantSignal('currency_finance', [ind('VIX', 30), ind('WTI', 150, 100)])).toBe(50);
  });

  it('does not let currency indicators leak into geopolitics_supply_chain', () => {
    expect(computeQuantSignal('geopolitics_supply_chain', [ind('WTI', 105, 100), ind('VIX', 90)])).toBe(50);
  });
});

describe('assess', () => {
  const generateMock = vi.mocked(generateStructured);

  function news(id: string): NewsArticle {
    return {
      id,
      source: 'test',
      originalTitle: `title ${id}`,
      originalUrl: `https://example.com/${id}`,
      publishedAt: '2026-10-24T00:00:00.000Z',
      summaryJa: `summary ${id}`,
      relevanceScore: 50,
      riskCategories: [],
    };
  }

  function llmEntry(category: string, score: number, extra: Record<string, unknown> = {}) {
    return { category, score, summary: `${category} summary`, factors: ['f1'], changeReasonJa: null, sourceNewsIds: null, ...extra };
  }

  function respondWith(assessments: unknown[]) {
    generateMock.mockImplementation(async (schema) => schema.parse({ assessments }));
  }

  beforeEach(() => {
    generateMock.mockReset();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blends the LLM score (0.7) with the quantitative signal (0.3)', async () => {
    respondWith([llmEntry('currency_finance', 80)]);
    const [result] = await assess([], [ind('VIX', 30)], []);
    expect(result?.score).toBe(71);
    expect(result?.level).toBe('high');
    expect(result?.assessedAt).toBe(NOW.toISOString());
  });

  it('caps the output size and forwards the abort signal', async () => {
    respondWith([llmEntry('technology', 80)]);
    const controller = new AbortController();
    await assess([], [], [], { signal: controller.signal });
    expect(generateMock.mock.calls[0]![2]).toMatchObject({ maxOutputTokens: 4096, signal: controller.signal });
  });

  it('puts the most relevant of the newest 50 news into the prompt', async () => {
    respondWith([llmEntry('technology', 80)]);
    const list = Array.from({ length: 60 }, (_, i) => news(`n${i}`));
    list[30]!.relevanceScore = 90;
    list[55]!.relevanceScore = 100;
    await assess(list, [], []);
    const ids = [...(generateMock.mock.calls[0]![1] as string).matchAll(/\[id:(n\d+)\]/g)].map((m) => m[1]);
    expect(ids).toHaveLength(20);
    expect(ids.slice(0, 2)).toEqual(['n30', 'n0']);
    expect(ids).not.toContain('n55');
  });

  it('uses the LLM score unchanged when no quantitative signal exists', async () => {
    respondWith([llmEntry('technology', 80), llmEntry('currency_finance', 64)]);
    const results = await assess([], [], []);
    expect(results.map(r => [r.category, r.score])).toEqual([
      ['technology', 80],
      ['currency_finance', 64],
    ]);
  });

  it('derives the level from the blended score', async () => {
    respondWith([llmEntry('technology', 20), llmEntry('social_policy', 21)]);
    const results = await assess([], [], []);
    expect(results.map(r => r.level)).toEqual(['low', 'moderate']);
  });

  it('sets delta from the previous score of the same category and omits it when there is none', async () => {
    respondWith([llmEntry('technology', 50), llmEntry('social_policy', 30)]);
    const prev = [risk('technology', 60, 'elevated')];
    const [tech, social] = await assess([], [], prev);
    expect(tech?.delta).toBe(-10);
    expect(social).not.toHaveProperty('delta');
  });

  it('keeps delta 0 when the score is unchanged', async () => {
    respondWith([llmEntry('technology', 50)]);
    const prev = [risk('technology', 50, 'elevated')];
    const [tech] = await assess([], [], prev);
    expect(tech?.delta).toBe(0);
  });

  it('keeps only source news ids that exist and limits them to 3', async () => {
    respondWith([
      llmEntry('technology', 50, { sourceNewsIds: ['a', 'ghost', 'b', 'c', 'd'] }),
      llmEntry('social_policy', 50, { sourceNewsIds: ['ghost'] }),
    ]);
    const [tech, social] = await assess([news('a'), news('b'), news('c'), news('d')], [], []);
    expect(tech?.sourceNewsIds).toEqual(['a', 'b', 'c']);
    expect(social).not.toHaveProperty('sourceNewsIds');
  });

  it('omits changeReasonJa and sourceNewsIds from the result when the model returns null', async () => {
    respondWith([llmEntry('technology', 50)]);
    const [tech] = await assess([news('a')], [], []);
    expect(tech).not.toHaveProperty('changeReasonJa');
    expect(tech).not.toHaveProperty('sourceNewsIds');
  });

  it('lists every response property in required, as Groq strict response_format demands', async () => {
    const { z } = await import('zod');
    respondWith([llmEntry('technology', 50)]);
    await assess([], [], []);
    const schema = generateMock.mock.calls[0]?.[0] as import('zod').ZodType;
    const item = (z.toJSONSchema(schema) as any).properties.assessments.items;
    expect([...item.required].sort()).toEqual(Object.keys(item.properties).sort());
  });

  it('drops entries that fail validation and keeps the valid ones', async () => {
    respondWith([
      llmEntry('technology', 101),
      llmEntry('technology', 50.5),
      llmEntry('mystery', 50),
      llmEntry('social_policy', 40),
    ]);
    const results = await assess([], [], []);
    expect(results.map(r => r.category)).toEqual(['social_policy']);
  });

  it('keeps only the first entry when the LLM repeats a category', async () => {
    respondWith([llmEntry('technology', 40), llmEntry('technology', 90), llmEntry('social_policy', 10)]);
    const results = await assess([], [], []);
    expect(results.map(r => [r.category, r.score])).toEqual([['technology', 40], ['social_policy', 10]]);
  });

  it('accepts the score bounds 0 and 100', async () => {
    respondWith([llmEntry('technology', 0), llmEntry('social_policy', 100)]);
    const results = await assess([], [], []);
    expect(results.map(r => r.score)).toEqual([0, 100]);
  });

  it('throws when no entry is valid', async () => {
    respondWith([llmEntry('mystery', 50)]);
    await expect(assess([], [], [])).rejects.toThrow('LLM assessment returned no valid entries');
  });

  it('throws when the LLM response has no assessments array', async () => {
    generateMock.mockImplementation(async (schema) => schema.parse({ result: [] }));
    await expect(assess([], [], [])).rejects.toThrow();
  });

  it('passes the numbered news, indicators and previous scores to the LLM', async () => {
    respondWith([llmEntry('technology', 50)]);
    const prev = [risk('technology', 60, 'elevated')];
    await assess([news('n1')], [ind('VIX', 30, 25)], prev);
    const userMessage = generateMock.mock.calls[0]![1];
    expect(userMessage).toContain('[id:n1] [test] summary n1');
    expect(userMessage).toContain('- VIX: 30 (前回:25)');
    expect(userMessage).toContain('- technology: 60');
  });

  it('calls the LLM with the configured provider and the analyst system prompt', async () => {
    respondWith([llmEntry('technology', 50)]);
    await assess([], [], []);
    const opts = generateMock.mock.calls[0]![2];
    expect(opts?.config).toBe(CONFIG);
    expect(opts?.system).toContain('リスクアナリスト');
  });

  it('propagates an LLM failure so the caller can keep the previous assessment', async () => {
    generateMock.mockRejectedValue(new Error('429'));
    await expect(assess([], [], [])).rejects.toThrow('429');
  });

  it('sends only the 20 most recent news items that have a summary', async () => {
    respondWith([llmEntry('technology', 50)]);
    const articles = Array.from({ length: 25 }, (_, i) => news(`n${i}`));
    articles.unshift({ ...news('unsummarized'), summaryJa: '' });
    await assess(articles, [], []);
    const userMessage = generateMock.mock.calls[0]![1];
    expect(userMessage).not.toContain('unsummarized');
    expect(userMessage).toContain('[id:n19]');
    expect(userMessage).not.toContain('[id:n20]');
  });
});

describe('mergeRisks', () => {
  const entry = (category: string, score: number): RiskAssessment => risk(category, score);

  it('carries forward previous entries for categories missing from the fresh result', () => {
    const prev = [entry('currency_finance', 10), entry('technology', 20), entry('social_policy', 30)];
    const merged = mergeRisks(prev, [entry('technology', 99)]);
    expect(merged.map(r => [r.category, r.score])).toEqual([
      ['currency_finance', 10],
      ['technology', 99],
      ['social_policy', 30],
    ]);
  });

  it('drops unknown categories and leaves categories with no data out', () => {
    const merged = mergeRisks([entry('mystery', 1)], [entry('technology', 5)]);
    expect(merged.map(r => r.category)).toEqual(['technology']);
  });
});
