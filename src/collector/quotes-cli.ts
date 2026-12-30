import { sourceDir } from './core/io';
import { exportWatchlist, importQuotes } from './sources/stock/quotes-files';

const command = process.argv[2];
if (command !== 'export' && command !== 'import') {
  console.error('usage: pnpm quotes <export|import>');
  process.exit(2);
}

try {
  const dir = sourceDir('stock');
  if (command === 'export') {
    const { path, count } = exportWatchlist(dir);
    console.log(`${count} stocks written to ${path}`);
  } else {
    const { count, skipped, suspected, missing, previousClose, undated } = importQuotes(dir, new Date());
    console.log(`${count} quotes imported`);
    console.log(`${previousClose} used the previous close, ${undated} had no readable date`);
    if (missing.length > 0) {
      console.warn(`warning: ${missing.length} watchlist stocks missing from quotes.csv: ${missing.join(', ')}`);
    }
    if (skipped.length > 0) console.log(`${skipped.length} skipped without a price or not in stocks.json: ${skipped.join(', ')}`);
    if (suspected.length > 0) console.log(`${suspected.length} suspected splits: ${suspected.join(', ')}`);
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
