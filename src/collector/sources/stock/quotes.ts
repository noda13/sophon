import type { LatestQuote, StockMetrics, StrategyScore } from '../../../shared/schema/stock';
import { computeRatios } from './metrics';
import type { InvestmentStrategy } from './strategies';

export const WATCHLIST_TOP = 20;
const SPLIT_DROP = -0.3;
const SPLIT_RISE = 0.5;
// Keeps a move of exactly -30% from escaping the threshold through floating-point rounding.
const EPSILON = 1e-9;

const CODE_HEADER = '銘柄コード';
const NAME_HEADER = '銘柄名';
const VALUE_HEADERS = ['現在値', '現在日付', '前日終値', '前日日付', '配当'] as const;
const HEADERS = [CODE_HEADER, NAME_HEADER, ...VALUE_HEADERS];

export interface WatchlistEntry {
  code: string;
  name: string;
}

export function selectWatchlist(
  rankings: ReadonlyArray<ReadonlyArray<WatchlistEntry & { rank: number }>>,
): WatchlistEntry[] {
  const entries = new Map<string, WatchlistEntry>();
  for (const rows of rankings) {
    for (const { code, name } of [...rows].sort((a, b) => a.rank - b.rank).slice(0, WATCHLIST_TOP)) {
      entries.set(code, { code, name });
    }
  }
  return [...entries.values()];
}

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

// Excel shows the result of ="..." verbatim, so codes are not turned into numbers
// and names are not run as formulas.
function textFormula(value: string): string {
  return `="${value.replaceAll('"', '""')}"`;
}

export function buildWatchlistCsv(entries: readonly WatchlistEntry[]): string {
  const rows = entries.map(({ code, name }) => [
    textFormula(code),
    /^[=+\-@\t\r]/.test(name) ? textFormula(name) : name,
    ...VALUE_HEADERS.map((item) => `=RssMarket("${code}.T","${item}")`),
  ]);
  // The BOM makes Excel read the file as UTF-8.
  return `\uFEFF${[HEADERS, ...rows].map((row) => row.map(csvField).join(',')).join('\r\n')}\r\n`;
}

export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i] as string;
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && field === '') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      rows.push([...row, field]);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) rows.push([...row, field]);
  return rows;
}

export function parseNumber(value: string): number | null {
  const text = value.trim().replaceAll(',', '');
  return /^[+-]?\d+(\.\d+)?$/.test(text) ? Number(text) : null;
}

export function parseDate(value: string): string | null {
  const match = /^(\d{4})(?:[/.-]|年)(\d{1,2})(?:[/.-]|月)(\d{1,2})日?(?:\s.*)?$/.exec(value.trim());
  if (!match) return null;
  const iso = `${match[1]}-${match[2]?.padStart(2, '0')}-${match[3]?.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

export interface QuoteInput {
  code: string;
  price: number;
  quotedOn: string | null;
  dividend: number | null;
  usedPreviousClose: boolean;
}

export interface ParsedQuotes {
  quotes: QuoteInput[];
  skipped: string[];
}

export function parseQuotesCsv(text: string): ParsedQuotes {
  const [header = [], ...rows] = parseCsv(text);
  const names = header.map((h) => h.trim());
  const missing = HEADERS.filter((h) => h !== NAME_HEADER && !names.includes(h));
  if (missing.length > 0) {
    throw new Error(`quotes.csv has no column ${missing.join(', ')}; save it from Excel as "CSV UTF-8"`);
  }

  const result: ParsedQuotes = { quotes: [], skipped: [] };
  for (const row of rows) {
    const cell = (name: string) => (row[names.indexOf(name)] ?? '').trim();
    const code = cell(CODE_HEADER).replace(/^="(.*)"$/, '$1');
    if (code === '') continue;

    const current = parseNumber(cell('現在値'));
    const useCurrent = current !== null && current > 0;
    const price = useCurrent ? current : parseNumber(cell('前日終値'));
    if (price === null || price <= 0) {
      result.skipped.push(code);
      continue;
    }
    const dividend = parseNumber(cell('配当'));
    result.quotes.push({
      code,
      price,
      quotedOn: parseDate(cell(useCurrent ? '現在日付' : '前日日付')),
      dividend: dividend !== null && dividend >= 0 ? dividend : null,
      usedPreviousClose: !useCurrent,
    });
  }
  return result;
}

function reprice(metrics: StockMetrics, close: number, price: number): StockMetrics {
  const marketCap = metrics.marketCap * (price / close);
  return {
    ...metrics,
    marketCap,
    close: price,
    ...computeRatios(marketCap, metrics.netCash, metrics.profit, metrics.equity),
  };
}

export function buildLatestQuote(
  input: QuoteInput,
  metrics: StockMetrics | undefined,
  strategies: readonly InvestmentStrategy[],
): LatestQuote {
  const { price, quotedOn, dividend } = input;
  const close = metrics?.close ?? null;
  const change = close !== null && close > 0 ? price / close - 1 : null;
  const base = { price, quotedOn, change };
  const suspectedSplit = change !== null && (change <= SPLIT_DROP + EPSILON || change >= SPLIT_RISE - EPSILON);
  if (suspectedSplit) {
    return { ...base, per: null, pbr: null, dividendYield: null, scores: null, suspectedSplit };
  }

  const latest = metrics && close !== null && close > 0 ? reprice(metrics, close, price) : null;
  let scores: Record<string, StrategyScore> | null = null;
  if (latest) scores = Object.fromEntries(strategies.map((s) => [s.meta.id, s.score(latest)]));
  return {
    ...base,
    per: latest?.per ?? null,
    pbr: latest?.pbr ?? null,
    dividendYield: dividend === null ? null : dividend / price,
    scores,
    suspectedSplit,
  };
}
