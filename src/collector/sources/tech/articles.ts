import type { Article } from '../../../shared/schema/tech';
import type { FeedItem } from '../../core/rss';
import type { TechFeed } from './feeds';
import { extractCves } from './kev';
import type { SummaryResponse } from './prompts';

export const MAX_ARTICLES = 200;
export const MAX_FRESH_PER_FEED = 30;
export const MIN_PER_SOURCE = 5;
export const EXCERPT_MAX_LENGTH = 300;

// コードポイント単位で切り、サロゲートペアを分断しない。
export const toExcerpt = (text: string): string => Array.from(text).slice(0, EXCERPT_MAX_LENGTH).join('');

export function toArticle(item: FeedItem, feed: TechFeed): Article {
  const excerpt = toExcerpt(item.summary);
  const cves = extractCves(`${item.title} ${excerpt}`);
  return {
    id: item.id,
    source: feed.source,
    category: feed.hint,
    importance: '中',
    originalTitle: item.title,
    originalUrl: item.url,
    publishedAt: item.publishedAt,
    summaryJa: '',
    ...(excerpt ? { excerpt } : {}),
    ...(cves.length > 0 ? { cves } : {}),
  };
}

const byNewest = (a: Article, b: Article) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();

// arXiv のように 1 回で大量に返す feed が枠を占めないよう、新着は feed ごとに新しい順で上限を設ける。
export function capFreshPerFeed(fresh: readonly Article[], cap = MAX_FRESH_PER_FEED): Article[] {
  const counts = new Map<string, number>();
  return [...fresh].sort(byNewest).filter((a) => {
    const n = (counts.get(a.source) ?? 0) + 1;
    counts.set(a.source, n);
    return n <= cap;
  });
}

// 要約済みを優先して残し、未要約には最低でも 1 回の要約上限と同じ数だけ枠を空ける。
// 新着の未要約を先頭にするのは、溜まった古い未要約に押し出されて要約の機会を失わないため。
function fillSlots(
  pool: readonly Article[],
  freshIds: ReadonlySet<string>,
  max: number,
  opts: { unsummarizedSlots: number; maxAttempts: number },
): Article[] {
  const summarized = pool.filter((a) => a.summaryJa.length > 0);
  const pending = pool.filter((a) => a.summaryJa.length === 0);
  const gaveUp = (a: Article) => (a.summaryAttempts ?? 0) >= opts.maxAttempts;
  const unsummarized = [
    ...pending.filter((a) => freshIds.has(a.id)),
    ...pending.filter((a) => !freshIds.has(a.id) && !gaveUp(a)),
    ...pending.filter((a) => !freshIds.has(a.id) && gaveUp(a)),
  ];
  // 要約済みが少ないうちは、空いた枠を未要約で埋める。
  const slots = Math.min(unsummarized.length, Math.max(opts.unsummarizedSlots, max - summarized.length));
  return [...summarized.slice(0, max - slots), ...unsummarized.slice(0, slots)];
}

// 投稿頻度の高い feed だけで枠が埋まり、低頻度の feed（セキュリティ情報など）が窓から消えないよう、
// source ごとに新しい順の先頭 perSourceFloor 件を先に確保する。確保分の未要約は未要約枠に数えない。
export function retainArticles(
  all: readonly Article[],
  freshIds: ReadonlySet<string>,
  opts: { max?: number; perSourceFloor?: number; unsummarizedSlots: number; maxAttempts: number },
): Article[] {
  const max = opts.max ?? MAX_ARTICLES;
  const floor = opts.perSourceFloor ?? MIN_PER_SOURCE;
  const sorted = [...all].sort(byNewest);
  if (sorted.length <= max) return sorted;

  const taken = new Map<string, number>();
  const reserved: Article[] = [];
  const rest: Article[] = [];
  for (const a of sorted) {
    const n = taken.get(a.source) ?? 0;
    if (n < floor) {
      taken.set(a.source, n + 1);
      reserved.push(a);
    } else {
      rest.push(a);
    }
  }
  if (reserved.length >= max) return reserved.slice(0, max);

  return [...reserved, ...fillSlots(rest, freshIds, max - reserved.length, opts)].sort(byNewest);
}

// 要約は 1 回の実行で件数に上限があり、先頭から取られる。tech の目的はセキュリティリスクの把握なので、
// 投稿頻度の高い feed の新着に押し出されないよう security を先に回す。要約前の category は feed の hint。
export function prioritizeSecurity(articles: readonly Article[]): Article[] {
  return [...articles.filter((a) => a.category === 'security'), ...articles.filter((a) => a.category !== 'security')];
}

/** 範囲外の index と重複した index は捨て、反映した件数を返す。 */
export function applySummaries(batch: Article[], response: SummaryResponse): number {
  const filled = new Set<number>();
  for (const r of response.results) {
    const target = batch[r.index];
    if (!target || filled.has(r.index) || r.summaryJa.trim().length === 0) continue;
    target.summaryJa = r.summaryJa;
    target.category = r.category;
    target.importance = target.kev ? '高' : r.importance;
    delete target.summaryAttempts;
    delete target.excerpt;
    filled.add(r.index);
  }
  return filled.size;
}
