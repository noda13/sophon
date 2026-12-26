import pRetry from 'p-retry';

const YAHOO_TIMEOUT_MS = 10_000;
// 多数の銘柄を同時に撃つと一過性の 429 を踏みやすいので並行数を絞る。
export const YAHOO_CONCURRENCY = 3;
const YAHOO_RETRIES = 2;
const YAHOO_MIN_RETRY_DELAY_MS = 500;

class YahooHttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
    this.name = 'YahooHttpError';
  }
}

export class YahooPayloadError extends Error {}

function isRetryable(error: Error): boolean {
  if (error instanceof YahooHttpError) return error.status === 429 || error.status >= 500;
  // fetch は network 障害で TypeError、timeout で TimeoutError を投げる。
  return error instanceof TypeError || error.name === 'TimeoutError';
}

export function describeYahooFailure(error: unknown): string {
  if (error instanceof YahooHttpError || error instanceof YahooPayloadError) return error.message;
  if (error instanceof Error && error.name === 'TimeoutError') return 'timeout';
  if (error instanceof TypeError) return 'network error';
  if (error instanceof SyntaxError) return 'invalid JSON';
  return 'unexpected error';
}

export interface YahooFetchOptions {
  signal?: AbortSignal;
  retries?: number;
  minRetryDelayMs?: number;
}

// parse も retry の内側で呼ぶ。parse が投げた YahooPayloadError は再試行しない。
export async function fetchYahooChart<R, T>(
  symbol: string,
  query: string,
  opts: YahooFetchOptions,
  parse: (result: R | undefined) => T,
): Promise<T> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`;
  return pRetry(
    async () => {
      const timeout = AbortSignal.timeout(YAHOO_TIMEOUT_MS);
      const r = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Sophon/1.0)' },
        signal: opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout,
      });
      if (!r.ok) {
        await r.body?.cancel();
        throw new YahooHttpError(r.status);
      }
      const data = (await r.json()) as { chart?: { result?: R[] } };
      return parse(data.chart?.result?.[0]);
    },
    {
      retries: opts.retries ?? YAHOO_RETRIES,
      minTimeout: opts.minRetryDelayMs ?? YAHOO_MIN_RETRY_DELAY_MS,
      signal: opts.signal,
      shouldRetry: ({ error }) => isRetryable(error),
    },
  );
}

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
