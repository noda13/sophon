import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LatestFileSchema, RankingFileSchema, StocksFileSchema, type RankingRow } from '../../../shared/schema/stock';
import { readJson, writeJson } from '../../core/io';
import { buildLatestQuote, buildWatchlistCsv, parseQuotesCsv, selectWatchlist } from './quotes';
import { activeStrategies } from './strategies';

const RSS_DIR = 'rss';

function readRankings(dir: string): RankingRow[][] {
  return activeStrategies().map((s) => readJson(dir, `ranking-${s.meta.id}.json`, RankingFileSchema, []));
}

export function exportWatchlist(dir: string): { path: string; count: number } {
  const entries = selectWatchlist(readRankings(dir));
  if (entries.length === 0) throw new Error(`no ranking in ${dir}; run "pnpm collect:local stock" first`);
  const path = join(dir, RSS_DIR, 'watchlist.csv');
  mkdirSync(join(dir, RSS_DIR), { recursive: true });
  writeFileSync(path, buildWatchlistCsv(entries));
  return { path, count: entries.length };
}

export interface ImportResult {
  count: number;
  skipped: string[];
  suspected: string[];
  missing: string[];
  previousClose: number;
  undated: number;
}

export function importQuotes(dir: string, now: Date): ImportResult {
  const path = join(dir, RSS_DIR, 'quotes.csv');
  let text: string;
  try {
    text = readFileSync(path, 'utf-8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new Error(`${path} does not exist`);
    throw e;
  }
  const parsed = parseQuotesCsv(text);
  const stocks = readJson(dir, 'stocks.json', StocksFileSchema, []);
  if (stocks.length === 0) throw new Error(`no stocks.json in ${dir}; run "pnpm collect:local stock" first`);
  const metrics = new Map(stocks.map((m) => [m.code, m]));
  const quotes = parsed.quotes.filter((q) => metrics.has(q.code));
  const skipped = [...parsed.skipped, ...parsed.quotes.filter((q) => !metrics.has(q.code)).map((q) => q.code)];
  if (quotes.length === 0) {
    throw new Error(`no usable quote in ${path} (${skipped.length} stocks skipped); latest.json was left unchanged`);
  }

  const rankings = readRankings(dir);
  const listed = new Set([...parsed.quotes.map((q) => q.code), ...parsed.skipped]);
  const strategies = activeStrategies();
  const latest = Object.fromEntries(
    quotes.map((q) => [q.code, buildLatestQuote(q, metrics.get(q.code), strategies)]),
  );
  writeJson(dir, 'latest.json', LatestFileSchema, {
    importedAt: now.toISOString(),
    priceDate: rankings.flat().find((row) => row.priceDate)?.priceDate ?? null,
    quotes: latest,
  });
  return {
    count: Object.keys(latest).length,
    skipped,
    suspected: Object.keys(latest).filter((code) => latest[code]?.suspectedSplit),
    missing: selectWatchlist(rankings)
      .map((e) => e.code)
      .filter((code) => !listed.has(code)),
    previousClose: quotes.filter((q) => q.usedPreviousClose).length,
    undated: quotes.filter((q) => q.quotedOn === null).length,
  };
}
