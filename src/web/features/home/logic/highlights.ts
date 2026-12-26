import type { Article, EolItem, KevItem } from '../../../../shared/schema/tech';
import { filterArticles } from '../../tech/logic/articles';
import { daysUntilEol, EOL_CRITICAL_DAYS, groupEol } from '../../tech/logic/eol';

export const HIGHLIGHT_LIMIT = 5;
export const KEV_RECENT_DAYS = 7;

export function recentKev(items: readonly KevItem[], today: Date): KevItem[] {
  return items
    .filter((item) => daysUntilEol(item.dateAdded, today) >= -KEV_RECENT_DAYS)
    .sort((a, b) => b.dateAdded.localeCompare(a.dateAdded) || b.cve.localeCompare(a.cve));
}

export function topSecurityArticles(articles: readonly Article[]): Article[] {
  return filterArticles(articles, { category: 'security', importance: '高' })
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, HIGHLIGHT_LIMIT);
}

export function nearEol(items: readonly EolItem[], today: Date): EolItem[] {
  return groupEol(items, today).upcoming.filter((item) => item.daysLeft <= EOL_CRITICAL_DAYS);
}
