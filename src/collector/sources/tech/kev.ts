import pRetry from 'p-retry';
import { z } from 'zod';
import type { Article, KevItem } from '../../../shared/schema/tech';
import { HttpStatusError } from '../../core/rss';
import { isRetryable, shortReason } from './eol';

export const KEV_URL = 'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json';
export const KEV_RECENT_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_RETRIES = 2;
const DEFAULT_MIN_RETRY_DELAY_MS = 1_000;

const KevSourceSchema = z.object({
  // 0 件は配信側の異常とみなし、前回の kev.json を空で上書きしない。
  vulnerabilities: z
    .array(
      z.object({
        cveID: z.string(),
        vendorProject: z.string(),
        product: z.string(),
        vulnerabilityName: z.string(),
        dateAdded: z.string(),
        dueDate: z.string(),
        knownRansomwareCampaignUse: z.string(),
        requiredAction: z.string().optional(),
      }),
    )
    .min(1),
});

export interface CollectKevOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  retries?: number;
  minRetryDelayMs?: number;
}

export type CollectKevResult =
  | { ok: true; recent: KevItem[]; allCves: ReadonlySet<string> }
  | { ok: false; reason: string };

export async function collectKev(now: Date, opts: CollectKevOptions = {}): Promise<CollectKevResult> {
  try {
    const body = await pRetry(
      async () => {
        const timeout = AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
        const res = await fetch(KEV_URL, {
          headers: { 'User-Agent': 'Sophon/1.0' },
          signal: opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout,
        });
        if (!res.ok) {
          await res.body?.cancel();
          throw new HttpStatusError(res.status, KEV_URL);
        }
        return res.json();
      },
      {
        retries: opts.retries ?? DEFAULT_RETRIES,
        minTimeout: opts.minRetryDelayMs ?? DEFAULT_MIN_RETRY_DELAY_MS,
        signal: opts.signal,
        shouldRetry: ({ error }) => isRetryable(error),
      },
    );
    const { vulnerabilities } = KevSourceSchema.parse(body);
    const since = new Date(now.getTime() - KEV_RECENT_DAYS * MS_PER_DAY).toISOString().slice(0, 10);
    const recent = vulnerabilities
      .filter((v) => v.dateAdded >= since)
      .sort((a, b) => b.dateAdded.localeCompare(a.dateAdded))
      .map((v) => ({
        cve: v.cveID,
        vendor: v.vendorProject,
        product: v.product,
        name: v.vulnerabilityName,
        dateAdded: v.dateAdded,
        dueDate: v.dueDate,
        ransomware: v.knownRansomwareCampaignUse === 'Known',
        ...(v.requiredAction ? { requiredAction: v.requiredAction } : {}),
      }));
    return { ok: true, recent, allCves: new Set(vulnerabilities.map((v) => v.cveID)) };
  } catch (e) {
    return { ok: false, reason: shortReason(e) };
  }
}

export function extractCves(text: string): string[] {
  return [...new Set((text.match(/CVE-\d{4}-\d{4,}/gi) ?? []).map((id) => id.toUpperCase()))];
}

// 一度付けた kev は外さない。取得失敗の回は照合先が直近分だけになり、古い KEV に一致しなくなるため。
export function markKev(articles: readonly Article[], kevCves: ReadonlySet<string>): void {
  for (const a of articles) {
    const cves = [...new Set([...(a.cves ?? []), ...extractCves(`${a.originalTitle} ${a.excerpt ?? ''}`)])];
    if (cves.length > 0) a.cves = cves;
    if (cves.some((id) => kevCves.has(id))) a.kev = true;
    if (a.kev) a.importance = '高';
  }
}
