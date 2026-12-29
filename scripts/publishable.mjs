import { relative, sep } from 'node:path';

// サイトは公開されているため、市場の数値（J-Quants、Yahoo とその派生）を含みうるものは出さず、許可した分だけ配る
const PUBLIC_DIRS = new Set(['tech', 'issue']);
const PUBLIC_ECON_FILES = new Set(['news.json', 'events.json', 'meta.json']);

export function isPublishable(dataDir, path) {
  const [source, ...rest] = relative(dataDir, path).split(sep);
  if (source === '') return true;
  if (rest.includes('.git') || rest.at(-1) === 'seen-ids.json') return false;
  if (PUBLIC_DIRS.has(source)) return true;
  if (source !== 'econ') return false;
  return rest.length === 0 || (rest.length === 1 && PUBLIC_ECON_FILES.has(rest[0]));
}
