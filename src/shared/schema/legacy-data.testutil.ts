import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// 移行前の配信 JSON の形（キー・型）にスキーマが通ることを確かめる。
// stock と econ はリポジトリが公開のため市場データを再配布できず、同じ形の架空の値を置いている。tech と issue は実データのまま。
type LegacyApp = 'stock' | 'tech' | 'issue' | 'econ';

export const legacyDataDir = (app: LegacyApp) => resolve(import.meta.dirname, '../testdata/legacy', app);

export const readLegacyJson = (app: LegacyApp, file: string): unknown =>
  JSON.parse(readFileSync(join(legacyDataDir(app), file), 'utf-8'));

export const listLegacyFiles = (app: LegacyApp): string[] =>
  readdirSync(legacyDataDir(app)).filter((f) => f.endsWith('.json'));
