import pRetry from 'p-retry';
import { z } from 'zod';
import { ADVISORY_RECENT_DAYS, type Advisory } from '../../../shared/schema/tech';
import { HttpStatusError } from '../../core/rss';
import { isRetryable, shortReason } from './eol';

export const ADVISORIES_URL = 'https://api.github.com/advisories';
const ECOSYSTEMS = new Set(['npm', 'pip', 'go', 'composer', 'rubygems', 'maven', 'actions', 'rust', 'nuget']);
// severity はカンマ区切りを受け付けず 422 になるので、値ごとに分けて取得する。
const SEVERITIES = ['critical', 'high'] as const;
const MAX_PAGES = 10;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_RETRIES = 2;
const DEFAULT_MIN_RETRY_DELAY_MS = 1_000;

const ScoreSchema = z.object({ score: z.number().nullish() }).nullish();

const PageSchema = z.array(
  z.object({
    ghsa_id: z.string(),
    cve_id: z.string().nullish(),
    summary: z.string(),
    severity: z.enum(SEVERITIES),
    html_url: z.string(),
    published_at: z.string(),
    withdrawn_at: z.string().nullish(),
    cvss_severities: z.object({ cvss_v3: ScoreSchema, cvss_v4: ScoreSchema }).nullish(),
    epss: z.object({ percentage: z.number().nullish() }).nullish(),
    vulnerabilities: z
      .array(
        z.object({
          package: z.object({ ecosystem: z.string().nullish(), name: z.string().nullish() }).nullish(),
          vulnerable_version_range: z.string().nullish(),
          first_patched_version: z.string().nullish(),
        }),
      )
      .nullish(),
  }),
);
type SourceAdvisory = z.infer<typeof PageSchema>[number];

export interface CollectAdvisoriesOptions {
  token?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  retries?: number;
  minRetryDelayMs?: number;
}

export type CollectAdvisoriesResult = { ok: true; items: Advisory[] } | { ok: false; reason: string };

function toAdvisory(a: SourceAdvisory, kevCves: ReadonlySet<string>): Advisory | null {
  const packages = (a.vulnerabilities ?? []).flatMap((v) => {
    const { ecosystem, name } = v.package ?? {};
    if (!ecosystem || !name || !ECOSYSTEMS.has(ecosystem)) return [];
    return [
      {
        ecosystem,
        name,
        range: v.vulnerable_version_range ?? '',
        ...(v.first_patched_version ? { patched: v.first_patched_version } : {}),
      },
    ];
  });
  if (packages.length === 0) return null;
  // 未採点は null ではなく 0 で返ることがある。
  const cvss = a.cvss_severities?.cvss_v4?.score || a.cvss_severities?.cvss_v3?.score;
  const epss = a.epss?.percentage;
  return {
    ghsaId: a.ghsa_id,
    ...(a.cve_id ? { cve: a.cve_id } : {}),
    summary: a.summary,
    severity: a.severity,
    ...(cvss ? { cvss } : {}),
    ...(epss != null ? { epss } : {}),
    publishedAt: a.published_at,
    url: a.html_url,
    packages,
    kev: a.cve_id ? kevCves.has(a.cve_id) : false,
  };
}

// Authorization を付けたまま追うので、api.github.com 以外の URL は返さない。
function nextPage(link: string | null): string | null {
  const next = link?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
  return next?.startsWith('https://api.github.com/') ? next : null;
}

async function fetchPage(url: string, opts: CollectAdvisoriesOptions) {
  return pRetry(
    async () => {
      const timeout = AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Sophon/1.0',
          Accept: 'application/vnd.github+json',
          ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
        },
        signal: opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout,
      });
      if (!res.ok) {
        await res.body?.cancel();
        throw new HttpStatusError(res.status, ADVISORIES_URL);
      }
      return { body: (await res.json()) as unknown, next: nextPage(res.headers.get('link')) };
    },
    {
      retries: opts.retries ?? DEFAULT_RETRIES,
      minTimeout: opts.minRetryDelayMs ?? DEFAULT_MIN_RETRY_DELAY_MS,
      signal: opts.signal,
      shouldRetry: ({ error }) => isRetryable(error),
    },
  );
}

export async function collectAdvisories(
  now: Date,
  kevCves: ReadonlySet<string>,
  opts: CollectAdvisoriesOptions = {},
): Promise<CollectAdvisoriesResult> {
  try {
    const since = new Date(now.getTime() - ADVISORY_RECENT_DAYS * MS_PER_DAY).toISOString().slice(0, 10);
    const items = new Map<string, Advisory>();
    for (const severity of SEVERITIES) {
      const query = new URLSearchParams({ type: 'reviewed', severity, published: `>=${since}`, per_page: '100' });
      let url: string | null = `${ADVISORIES_URL}?${query}`;
      for (let page = 0; url && page < MAX_PAGES; page++) {
        const { body, next }: { body: unknown; next: string | null } = await fetchPage(url, opts);
        for (const source of PageSchema.parse(body)) {
          if (source.withdrawn_at) continue;
          const advisory = toAdvisory(source, kevCves);
          if (advisory) items.set(advisory.ghsaId, advisory);
        }
        url = next;
      }
    }
    return { ok: true, items: [...items.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)) };
  } catch (e) {
    return { ok: false, reason: shortReason(e) };
  }
}
