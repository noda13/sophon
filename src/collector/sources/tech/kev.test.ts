import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Article } from '../../../shared/schema/tech';
import { collectKev, extractCves, KEV_URL, markKev } from './kev';

const now = new Date('2026-11-07T03:00:00.000Z');
const fast = { minRetryDelayMs: 1, retries: 1 };

const entry = (cveID: string, dateAdded: string) => ({
  cveID,
  vendorProject: 'Acme',
  product: 'Widget',
  vulnerabilityName: 'Widget RCE',
  dateAdded,
  dueDate: '2026-11-30',
  knownRansomwareCampaignUse: 'Unknown',
});

const article = (over: Partial<Article> = {}): Article => ({
  id: 'a',
  source: 's',
  category: 'security',
  importance: '中',
  originalTitle: 't',
  originalUrl: 'https://e.com/a',
  publishedAt: '2026-11-06T00:00:00.000Z',
  summaryJa: '',
  ...over,
});

describe('extractCves', () => {
  it('uppercases, deduplicates and reads IDs next to Japanese text', () => {
    expect(extractCves('脆弱性CVE-2026-1234を修正、cve-2026-1234 と CVE-2025-1234567。CVE-2026-12 は対象外')).toEqual([
      'CVE-2026-1234',
      'CVE-2025-1234567',
    ]);
    expect(extractCves('no id')).toEqual([]);
  });
});

describe('markKev', () => {
  it('matches title and excerpt, pins importance, and leaves other articles alone', () => {
    const hit = article({ excerpt: 'exploits CVE-2026-1111', importance: '低' });
    const miss = article({ originalTitle: 'CVE-2026-2222' });
    const plain = article();
    markKev([hit, miss, plain], new Set(['CVE-2026-1111']));
    expect(hit).toMatchObject({ cves: ['CVE-2026-1111'], kev: true, importance: '高' });
    expect(miss).toMatchObject({ cves: ['CVE-2026-2222'], importance: '中' });
    expect(miss.kev).toBeUndefined();
    expect(plain).toEqual(article());
  });
});

describe('collectKev', () => {
  const server = setupServer();
  beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());

  it('lists the last 30 days newest first and returns every CVE for matching', async () => {
    server.use(
      http.get(KEV_URL, () =>
        HttpResponse.json({
          vulnerabilities: [entry('CVE-2020-0001', '2026-10-07'), entry('CVE-2026-0002', '2026-10-08'), entry('CVE-2026-0003', '2026-11-05')],
        }),
      ),
    );
    const result = await collectKev(now, fast);
    if (!result.ok) throw new Error(result.reason);
    expect(result.recent.map((k) => k.cve)).toEqual(['CVE-2026-0003', 'CVE-2026-0002']);
    expect(result.allCves.has('CVE-2020-0001')).toBe(true);
  });

  it('retries a 503 and then reports the failure', async () => {
    let calls = 0;
    server.use(
      http.get(KEV_URL, () => {
        calls++;
        return new HttpResponse(null, { status: 503 });
      }),
    );
    expect(await collectKev(now, fast)).toEqual({ ok: false, reason: 'HTTP 503' });
    expect(calls).toBe(2);
  });

  it('treats an empty catalog as a failure', async () => {
    server.use(http.get(KEV_URL, () => HttpResponse.json({ vulnerabilities: [] })));
    expect(await collectKev(now, fast)).toEqual({ ok: false, reason: 'unexpected response shape' });
  });
});
