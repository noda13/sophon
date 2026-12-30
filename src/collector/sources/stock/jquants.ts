import pRetry from 'p-retry';
import type { Adjustment } from '../../../shared/schema/stock';

const DEFAULT_BASE_URL = 'https://api.jquants.com/v2';
const MS_PER_DAY = 24 * 3_600_000;

// The free tier serves data 12 weeks behind real time and rejects later dates with HTTP 400.
export const FREE_TIER_LAG_DAYS = 84;
export const DEFAULT_HISTORY_DAYS = 500;

// Free tier allows 5 requests/min; J-Quants blocks for ~5 minutes when that is exceeded by a wide margin.
const DEFAULT_REQUEST_INTERVAL_MS = 13_000;
// /fins/summary has its own limit of 60 requests/min on every plan.
const SUMMARY_PATH = '/fins/summary';
const SUMMARY_REQUEST_INTERVAL_MS = 1_200;
const MIN_SLOW_INTERVAL_MS = 20_000;
const SLOW_DURATION_MS = 10 * 60 * 1000;
const CONSECUTIVE_OK_TO_SPEEDUP = 30;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_RATE_LIMIT_DELAYS_MS = [10_000, 30_000, 60_000];
const DEFAULT_SERVER_ERROR_DELAYS_MS = [2_000, 4_000, 8_000];
export const MAX_RETRY_AFTER_MS = 120_000;
// Sustained 429s mean J-Quants is blocking this key; waiting longer only extends the block and burns the job's time budget.
export const DEFAULT_MAX_RATE_LIMIT_WAIT_MS = 5 * 60 * 1000;
export const MAX_CONSECUTIVE_FAILED_DAYS = 3;
const MAX_PAGES = 500;
// Individual weekdays may fail (e.g. a holiday the API rejects); a larger share (skipped days included) means the data is unreliable.
const MAX_FAILED_STATEMENT_DAY_RATIO = 0.1;

export interface StockInfo {
  code: string;
  name: string;
  sector33Name?: string;
  sector33Code?: string;
  sector17Code?: string;
  marketSegment?: string;
  scaleCategory?: string;
  sharesOutstanding: number;
}

export interface StatementRaw {
  code: string;
  fiscalYear: number;
  typeOfCurrentPeriod: string;
  disclosedDate: Date;
  periodEndDate: Date;
  periodStartDate: Date;
  fiscalYearStartDate: Date;
  fiscalYearEndDate: Date;
  netSales: number | null;
  operatingProfit: number | null;
  ordinaryProfit: number | null;
  profit: number | null;
  totalAssets: number | null;
  equity: number | null;
  currentAssets: number | null;
  cashAndEquivalents: number | null;
  sharesOutstanding: number | null;
}

export interface PriceRaw {
  code: string;
  date: Date;
  close: number;
  adjFactor: number;
}

export interface MarketData {
  stocks: StockInfo[];
  statements: Map<string, StatementRaw[]>;
  prices: Map<string, PriceRaw>;
  priceDate: string;
  apiCalls: number;
  errors: string[];
}

export interface JQuantsOptions {
  apiKey: string;
  baseUrl?: string;
  requestIntervalMs?: number;
  timeoutMs?: number;
  rateLimitDelaysMs?: number[];
  serverErrorDelaysMs?: number[];
  maxRateLimitWaitMs?: number;
  signal?: AbortSignal;
  fetch?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export class JQuantsHttpError extends Error {
  constructor(
    readonly status: number,
    readonly label: string,
    body: string,
    readonly retryAfterMs?: number,
  ) {
    super(`[jquants] HTTP ${status} [${label}]: ${body.slice(0, 200)}`);
    this.name = 'JQuantsHttpError';
  }
}

export class JQuantsRateLimitBudgetError extends Error {
  constructor(waitedMs: number, cause: unknown) {
    super(`[jquants] gave up after waiting ${Math.round(waitedMs / 1000)}s in total on HTTP 429`, { cause });
    this.name = 'JQuantsRateLimitBudgetError';
  }
}

type Row = Record<string, string | number | undefined>;

function parseNum(v: string | number | undefined | null): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isNaN(v) ? null : v;
  if (v.trim() === '') return null;
  const n = parseFloat(v);
  return Number.isNaN(n) ? null : n;
}

function parseDate(v: string | undefined): Date {
  if (!v) return new Date(0);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? new Date(0) : d;
}

// J-Quants returns 5-digit codes ("72030"); the app uses the 4-digit form.
export function normalizeCode(rawCode: string): string {
  return rawCode.slice(0, 4);
}

function parseAdjFactor(item: Row): number {
  const adj = parseNum(item['AdjFactor'] ?? item['AdjustmentFactor']);
  return adj !== null && Number.isFinite(adj) && adj > 0 ? adj : 1;
}

function isRetryable(error: Error): boolean {
  if (error instanceof JQuantsHttpError) return error.status === 429 || error.status >= 500;
  return error instanceof TypeError || error.name === 'TimeoutError';
}

// Retry-After is either delta-seconds or an HTTP-date (RFC 9110 10.2.3).
export function parseRetryAfter(value: string | null, nowMs: number = Date.now()): number | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text) * 1000;
  if (!/[a-z]/i.test(text)) return undefined;
  const at = Date.parse(text);
  return Number.isNaN(at) ? undefined : Math.max(0, at - nowMs);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function formatIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function formatDate(d: Date): string {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function isWeekend(d: Date): boolean {
  return d.getUTCDay() === 0 || d.getUTCDay() === 6;
}

function previousWeekday(d: Date): Date {
  const out = new Date(d);
  while (isWeekend(out)) out.setTime(out.getTime() - MS_PER_DAY);
  return out;
}

function toStatement(code: string, item: Row): StatementRaw | null {
  const docType = String(item['DocType'] ?? item['TypeOfDocument'] ?? '');
  if (!docType.includes('FinancialStatements')) return null;

  const issued = parseNum(
    item['ShOutFY'] ?? item['NumberOfIssuedAndOutstandingSharesAtTheEndOfFiscalYearIncludingTreasuryStock'],
  );
  const treasury = parseNum(item['TrShFY'] ?? item['NumberOfTreasuryStockAtTheEndOfFiscalYear']);
  const periodEndRaw = (item['CurPerEn'] ?? item['CurrentPeriodEndDate']) as string | undefined;
  const periodEndDate = parseDate(periodEndRaw);

  return {
    code,
    fiscalYear: periodEndRaw ? periodEndDate.getUTCFullYear() : 0,
    typeOfCurrentPeriod: String(item['CurPerType'] ?? item['TypeOfCurrentPeriod'] ?? ''),
    disclosedDate: parseDate((item['DiscDate'] ?? item['DisclosedDate']) as string | undefined),
    periodEndDate,
    periodStartDate: parseDate((item['CurPerSt'] ?? item['CurrentPeriodStartDate']) as string | undefined),
    fiscalYearStartDate: parseDate((item['CurFYSt'] ?? item['CurrentFiscalYearStartDate']) as string | undefined),
    fiscalYearEndDate: parseDate((item['CurFYEn'] ?? item['CurrentFiscalYearEndDate']) as string | undefined),
    netSales: parseNum(item['Sales'] ?? item['NetSales']),
    operatingProfit: parseNum(item['OP'] ?? item['OperatingProfit']),
    ordinaryProfit: parseNum(item['OdP'] ?? item['OrdinaryProfit']),
    profit: parseNum(item['NP'] ?? item['Profit']),
    totalAssets: parseNum(item['TA'] ?? item['TotalAssets']),
    equity: parseNum(item['Eq'] ?? item['Equity']),
    // /fins/summary carries no current assets.
    currentAssets: null,
    cashAndEquivalents: parseNum(item['CashEq'] ?? item['CashAndEquivalents']),
    sharesOutstanding: issued !== null && treasury !== null ? issued - treasury : issued,
  };
}

export interface JQuantsClient {
  readonly requestCount: number;
  listStocks(): Promise<StockInfo[]>;
  fetchPrices(date: Date): Promise<Map<string, PriceRaw>>;
  fetchStatementsOn(date: Date): Promise<StatementRaw[]>;
  fetchAdjustments(date: Date): Promise<Adjustment[]>;
}

interface Endpoint {
  interval: number;
  slowInterval: number;
  lastRequestAt: number;
  slowModeUntil: number;
  consecutiveOk: number;
  pacing: Promise<void>;
}

export function createJQuantsClient(opts: JQuantsOptions): JQuantsClient {
  const baseUrl = opts.baseUrl ?? DEFAULT_BASE_URL;
  const normalInterval = opts.requestIntervalMs ?? DEFAULT_REQUEST_INTERVAL_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const rateLimitDelays = opts.rateLimitDelaysMs ?? DEFAULT_RATE_LIMIT_DELAYS_MS;
  const serverErrorDelays = opts.serverErrorDelaysMs ?? DEFAULT_SERVER_ERROR_DELAYS_MS;
  const maxRateLimitWait = opts.maxRateLimitWaitMs ?? DEFAULT_MAX_RATE_LIMIT_WAIT_MS;
  const signal = opts.signal;
  const doFetch = opts.fetch ?? fetch;
  const wait = opts.sleep ?? sleep;

  let requestCount = 0;
  let rateLimitWaitedMs = 0;
  const endpoints = new Map<string, Endpoint>();

  function endpointFor(path: string): Endpoint {
    let endpoint = endpoints.get(path);
    if (!endpoint) {
      const isSummary = path === SUMMARY_PATH;
      const interval = isSummary && normalInterval > 0 ? SUMMARY_REQUEST_INTERVAL_MS : normalInterval;
      const slowFloor = isSummary || interval === 0 ? 0 : MIN_SLOW_INTERVAL_MS;
      endpoint = {
        interval,
        slowInterval: Math.max(interval * 2, slowFloor),
        lastRequestAt: 0,
        slowModeUntil: 0,
        consecutiveOk: 0,
        pacing: Promise.resolve(),
      };
      endpoints.set(path, endpoint);
    }
    return endpoint;
  }

  function throttle(endpoint: Endpoint): Promise<void> {
    const next = endpoint.pacing.then(async () => {
      const interval = Date.now() < endpoint.slowModeUntil ? endpoint.slowInterval : endpoint.interval;
      const delay = interval - (Date.now() - endpoint.lastRequestAt);
      if (delay > 0) await wait(delay, signal);
      endpoint.lastRequestAt = Date.now();
    });
    endpoint.pacing = next.catch(() => undefined);
    return next;
  }

  async function request(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
    const url = new URL(`${baseUrl}${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const label = `${path}${url.search}`;
    const endpoint = endpointFor(path);

    return pRetry(
      async () => {
        signal?.throwIfAborted();
        await throttle(endpoint);
        requestCount++;
        const timeout = AbortSignal.timeout(timeoutMs);
        const res = await doFetch(url, {
          headers: { 'x-api-key': opts.apiKey },
          signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
        });
        if (!res.ok) {
          const body = await res.text().catch(() => '');
          throw new JQuantsHttpError(res.status, label, body, parseRetryAfter(res.headers.get('retry-after')));
        }
        endpoint.consecutiveOk++;
        if (endpoint.consecutiveOk >= CONSECUTIVE_OK_TO_SPEEDUP) endpoint.slowModeUntil = 0;
        return (await res.json()) as Record<string, unknown>;
      },
      {
        retries: Math.max(rateLimitDelays.length, serverErrorDelays.length),
        signal,
        // p-retry's exponential backoff cannot express "10s/30s/60s for 429, 2s/4s/8s for 5xx",
        // so the wait happens in onFailedAttempt and p-retry only counts attempts.
        minTimeout: 0,
        shouldRetry: ({ error }) => isRetryable(error),
        onFailedAttempt: async ({ error, attemptNumber, retriesLeft }) => {
          const index = attemptNumber - 1;
          let delay: number | undefined;
          if (error instanceof JQuantsHttpError && error.status === 429) {
            endpoint.consecutiveOk = 0;
            endpoint.slowModeUntil = Date.now() + SLOW_DURATION_MS;
            delay = error.retryAfterMs !== undefined
              ? Math.min(error.retryAfterMs, MAX_RETRY_AFTER_MS)
              : rateLimitDelays[index];
          } else if (isRetryable(error)) {
            delay = serverErrorDelays[index];
          }
          // p-retry calls this before deciding whether to retry; waiting before the final throw only delays the failure.
          if (retriesLeft > 0 && isRetryable(error) && delay !== undefined && delay > 0) {
            if (error instanceof JQuantsHttpError && error.status === 429) {
              if (rateLimitWaitedMs + delay > maxRateLimitWait) {
                throw new JQuantsRateLimitBudgetError(rateLimitWaitedMs, error);
              }
              rateLimitWaitedMs += delay;
            }
            await wait(delay, signal);
          }
        },
      },
    );
  }

  async function getPaginated(path: string, params: Record<string, string>): Promise<Row[]> {
    const results: Row[] = [];
    const query = { ...params };
    for (let page = 1; page <= MAX_PAGES; page++) {
      const response = await request(path, query);
      const items = response['data'];
      if (Array.isArray(items)) results.push(...(items as Row[]));
      const next = response['pagination_key'];
      if (typeof next !== 'string' || next === '') return results;
      query['pagination_key'] = next;
    }
    throw new Error(`[jquants] pagination exceeded ${MAX_PAGES} pages for ${path}`);
  }

  return {
    get requestCount() {
      return requestCount;
    },

    async listStocks() {
      const items = await getPaginated('/equities/master', {});
      return items.map((item) => ({
        code: normalizeCode(String(item['Code'] ?? '')),
        name: String(item['CoName'] ?? item['CompanyName'] ?? item['Name'] ?? ''),
        sector33Code: asString(item['S33'] ?? item['Sector33Code']),
        sector33Name: asString(item['S33Nm'] ?? item['Sector33CodeName']),
        sector17Code: asString(item['S17'] ?? item['Sector17Code']),
        marketSegment: asString(item['MktNm'] ?? item['MarketCodeName'] ?? item['MarketSegment']),
        scaleCategory: asString(item['ScaleCat'] ?? item['ScaleCategory']),
        // /equities/master has no share count; it comes from each statement.
        sharesOutstanding: 0,
      }));
    },

    async fetchPrices(date) {
      const items = await getPaginated('/equities/bars/daily', { date: formatDate(date) });
      const prices = new Map<string, PriceRaw>();
      for (const item of items) {
        const close = parseNum(item['C'] ?? item['Close']);
        const dateStr = item['Date'] as string | undefined;
        if (!close || !dateStr) continue;
        const code = normalizeCode(String(item['Code'] ?? ''));
        prices.set(code, { code, date: parseDate(dateStr), close, adjFactor: parseAdjFactor(item) });
      }
      return prices;
    },

    // Unlike fetchPrices this keeps rows without a close: a stock may not trade on its ex-rights date.
    async fetchAdjustments(date) {
      const items = await getPaginated('/equities/bars/daily', { date: formatDate(date) });
      return items.flatMap((item) => {
        const factor = parseAdjFactor(item);
        if (factor === 1) return [];
        return [{ code: normalizeCode(String(item['Code'] ?? '')), date: formatIsoDate(date), factor }];
      });
    },

    async fetchStatementsOn(date) {
      const items = await getPaginated(SUMMARY_PATH, { date: formatDate(date) });
      const out: StatementRaw[] = [];
      for (const item of items) {
        const stmt = toStatement(normalizeCode(String(item['Code'] ?? '')), item);
        if (stmt) out.push(stmt);
      }
      return out;
    },
  };
}

function asString(v: string | number | undefined): string | undefined {
  return v === undefined || v === '' ? undefined : String(v);
}

export interface FetchMarketDataOptions {
  now: Date;
  lagDays?: number;
  historyDays?: number;
  signal?: AbortSignal;
  log?: (line: string) => void;
}

// A date-based bulk fetch needs ~400 calls instead of one per stock and code (~8000).
// The most recent weekday can be a market holiday with no bars, so up to a week of earlier days is tried.
export async function fetchMarketData(client: JQuantsClient, opts: FetchMarketDataOptions): Promise<MarketData> {
  const log = opts.log ?? (() => undefined);
  const historyDays = opts.historyDays ?? DEFAULT_HISTORY_DAYS;
  const errors: string[] = [];

  const stocks = await client.listStocks();
  if (stocks.length === 0) throw new Error('[jquants] /equities/master returned 0 stocks; check the API key and plan');

  let priceDay = previousWeekday(new Date(opts.now.getTime() - (opts.lagDays ?? FREE_TIER_LAG_DAYS) * MS_PER_DAY));
  let prices = await client.fetchPrices(priceDay);
  for (let tries = 0; prices.size === 0 && tries < 5; tries++) {
    priceDay = previousWeekday(new Date(priceDay.getTime() - MS_PER_DAY));
    prices = await client.fetchPrices(priceDay);
  }
  if (prices.size === 0) throw new Error('[jquants] no daily bars found for the latest available weekdays');
  log(`prices: ${prices.size} codes on ${formatDate(priceDay)}`);

  const days: Date[] = [];
  for (let t = priceDay.getTime() - historyDays * MS_PER_DAY; t <= priceDay.getTime(); t += MS_PER_DAY) {
    const d = new Date(t);
    if (!isWeekend(d)) days.push(d);
  }

  const statements = new Map<string, StatementRaw[]>();
  let failedDays = 0;
  let consecutiveFailedDays = 0;
  let skippedDays = 0;
  for (const [index, day] of days.entries()) {
    opts.signal?.throwIfAborted();
    try {
      for (const stmt of await client.fetchStatementsOn(day)) {
        const list = statements.get(stmt.code);
        if (list) list.push(stmt);
        else statements.set(stmt.code, [stmt]);
      }
      consecutiveFailedDays = 0;
    } catch (e) {
      if (opts.signal?.aborted) throw e;
      failedDays++;
      consecutiveFailedDays++;
      errors.push(`statements for ${formatDate(day)}: ${e instanceof Error ? e.message : String(e)}`);
      const budgetSpent = e instanceof JQuantsRateLimitBudgetError;
      if (budgetSpent || consecutiveFailedDays >= MAX_CONSECUTIVE_FAILED_DAYS) {
        skippedDays = days.length - index - 1;
        const reason = budgetSpent ? 'the rate-limit wait budget was spent' : `${consecutiveFailedDays} consecutive days failed`;
        errors.push(`statements: stopped after ${formatDate(day)} because ${reason}; ${skippedDays} remaining days were skipped`);
        break;
      }
    }
  }
  if (failedDays + skippedDays > days.length * MAX_FAILED_STATEMENT_DAY_RATIO) {
    throw new Error(
      `[jquants] statements failed for ${failedDays} of ${days.length} days (${skippedDays} more skipped): ${errors[0]}`,
    );
  }
  log(`statements: ${statements.size} codes over ${days.length} weekdays`);

  return { stocks, statements, prices, priceDate: formatIsoDate(priceDay), apiCalls: client.requestCount, errors };
}
