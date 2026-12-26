import type { EconomicEvent } from '../../../../shared/schema/econ';
import type { Advisory, Article, EolItem, KevItem } from '../../../../shared/schema/tech';
import { upcomingEvents, type UpcomingEvent } from '../../econ/logic/dashboard';
import { compareAdvisories } from '../../tech/logic/advisories';
import { filterArticles } from '../../tech/logic/articles';
import { daysUntilEol, EOL_CRITICAL_DAYS, groupEol } from '../../tech/logic/eol';
import type { StackMatcher } from '../../tech/logic/stack';

export const HIGHLIGHT_LIMIT = 5;
export const KEV_RECENT_DAYS = 7;
export const ARTICLE_RECENT_DAYS = 7;
export const EVENT_AHEAD_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export function topAdvisories(items: readonly Advisory[], matcher: StackMatcher): Advisory[] {
  return items
    .filter((item) => (matcher.registered ? matcher.advisory(item) : item.severity === 'critical'))
    .sort(compareAdvisories);
}

export function nearEvents(events: readonly EconomicEvent[], today: Date): UpcomingEvent[] {
  return upcomingEvents(events, today)
    .filter(({ days }) => days <= EVENT_AHEAD_DAYS)
    .sort((a, b) => a.days - b.days);
}

export function recentKev(items: readonly KevItem[], today: Date): KevItem[] {
  return items
    .filter((item) => daysUntilEol(item.dateAdded, today) >= -KEV_RECENT_DAYS)
    .sort((a, b) => b.dateAdded.localeCompare(a.dateAdded) || b.cve.localeCompare(a.cve));
}

export function topSecurityArticles(articles: readonly Article[], today: Date): Article[] {
  const since = today.getTime() - ARTICLE_RECENT_DAYS * DAY_MS;
  return filterArticles(articles, { category: 'security', importance: '高' })
    .filter((item) => Date.parse(item.publishedAt) >= since)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, HIGHLIGHT_LIMIT);
}

export function nearEol(items: readonly EolItem[], today: Date): EolItem[] {
  return groupEol(items, today).upcoming.filter((item) => item.daysLeft <= EOL_CRITICAL_DAYS);
}
