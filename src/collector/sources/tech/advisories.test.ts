import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ADVISORIES_URL, collectAdvisories } from './advisories';

const now = new Date('2026-11-07T03:00:00.000Z');
const fast = { minRetryDelayMs: 1, retries: 1 };

const advisory = (ghsa: string, over: Record<string, unknown> = {}) => ({
  ghsa_id: ghsa,
  cve_id: 'CVE-2026-1111',
  summary: 'RCE',
  severity: 'critical',
  html_url: `https://github.com/advisories/${ghsa}`,
  published_at: '2026-11-05T00:00:00Z',
  withdrawn_at: null,
  cvss_severities: { cvss_v3: { score: 9.8 }, cvss_v4: { score: 0 } },
  epss: { percentage: 0.5, percentile: 0.9 },
  vulnerabilities: [
    { package: { ecosystem: 'npm', name: 'left' }, vulnerable_version_range: '< 1.2.0', first_patched_version: '1.2.0' },
    { package: { ecosystem: 'pip', name: 'right' }, vulnerable_version_range: '< 2.0', first_patched_version: null },
    { package: { ecosystem: 'erlang', name: 'other' }, vulnerable_version_range: '< 1', first_patched_version: '1' },
    { package: null, vulnerable_version_range: null, first_patched_version: null },
  ],
  ...over,
});

describe('collectAdvisories', () => {
  const server = setupServer();
  beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());

  it('converts, follows pages, and skips withdrawn or out-of-scope advisories', async () => {
    const seen: string[] = [];
    server.use(
      http.get(ADVISORIES_URL, ({ request }) => {
        const q = new URL(request.url).searchParams;
        seen.push(`${q.get('severity')} ${q.get('published')} ${q.get('after') ?? ''} ${request.headers.get('authorization')}`);
        if (q.get('severity') === 'high') return HttpResponse.json([]);
        if (q.get('after') === 'x') {
          return HttpResponse.json([
            advisory('GHSA-2', {
              cve_id: null,
              epss: null,
              published_at: '2026-11-06T00:00:00Z',
              cvss_severities: { cvss_v3: { score: 7 }, cvss_v4: { score: 8.1 } },
            }),
          ]);
        }
        return HttpResponse.json(
          [
            advisory('GHSA-1'),
            advisory('GHSA-withdrawn', { withdrawn_at: '2026-11-06T00:00:00Z' }),
            advisory('GHSA-erlang', {
              vulnerabilities: [{ package: { ecosystem: 'erlang', name: 'o' }, vulnerable_version_range: '< 1' }],
            }),
          ],
          { headers: { Link: `<${ADVISORIES_URL}?severity=critical&after=x>; rel="next"` } },
        );
      }),
    );

    const result = await collectAdvisories(now, new Set(['CVE-2026-1111']), { ...fast, token: 'secret' });
    if (!result.ok) throw new Error(result.reason);
    expect(result.items.map((a) => a.ghsaId)).toEqual(['GHSA-2', 'GHSA-1']);
    expect(result.items[0]).toMatchObject({ cvss: 8.1, kev: false });
    expect(result.items[0]!.epss).toBeUndefined();
    expect(result.items[1]).toMatchObject({ cve: 'CVE-2026-1111', cvss: 9.8, epss: 0.5, kev: true });
    expect(result.items[1]!.packages).toEqual([
      { ecosystem: 'npm', name: 'left', range: '< 1.2.0', patched: '1.2.0' },
      { ecosystem: 'pip', name: 'right', range: '< 2.0' },
    ]);
    expect(seen).toEqual([
      'critical >=2026-10-24  Bearer secret',
      'critical null x Bearer secret',
      'high >=2026-10-24  Bearer secret',
    ]);
  });

  it('does not follow a next link outside api.github.com and works without a token', async () => {
    let calls = 0;
    server.use(
      http.get(ADVISORIES_URL, ({ request }) => {
        calls++;
        expect(request.headers.get('authorization')).toBeNull();
        return HttpResponse.json([], { headers: { Link: '<https://evil.test/next>; rel="next"' } });
      }),
    );
    expect(await collectAdvisories(now, new Set(), fast)).toEqual({ ok: true, items: [] });
    expect(calls).toBe(2);
  });

  it('retries a 503 and then reports the failure without the token', async () => {
    let calls = 0;
    server.use(
      http.get(ADVISORIES_URL, () => {
        calls++;
        return new HttpResponse(null, { status: 503 });
      }),
    );
    expect(await collectAdvisories(now, new Set(), { ...fast, token: 'secret' })).toEqual({ ok: false, reason: 'HTTP 503' });
    expect(calls).toBe(2);
  });
});
