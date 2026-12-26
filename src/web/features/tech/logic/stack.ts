import { z } from 'zod';
import type { Advisory, Article, EolItem, KevItem } from '../../../../shared/schema/tech';

export const ECOSYSTEMS = ['npm', 'pip', 'go', 'composer', 'rubygems', 'maven', 'actions', 'rust', 'nuget'] as const;
export type Ecosystem = (typeof ECOSYSTEMS)[number];

export const MAX_PACKAGES = 1000;
export const MAX_PRODUCTS = 100;
// npm のパッケージ名の上限
export const MAX_NAME_LENGTH = 214;
export const MAX_PACKAGE_JSON_LENGTH = 200_000;

export const PRODUCT_CANDIDATES = [
  'Node.js', 'Python', 'PHP', 'Go', 'Java', 'Ruby', 'React', 'Vue', 'Next.js', 'Django', 'Laravel',
  'PostgreSQL', 'MySQL', 'Redis', 'nginx', 'Apache', 'Docker Engine', 'Kubernetes', 'Ubuntu',
  'Windows', 'Linux', 'Chrome', 'GitHub', 'GitLab', 'Jenkins',
] as const;

const nameSchema = z.string().min(1).max(MAX_NAME_LENGTH);

export const TechStackSchema = z.object({
  packages: z.array(z.object({ ecosystem: z.enum(ECOSYSTEMS), name: nameSchema })),
  products: z.array(nameSchema),
});
export type TechStack = z.infer<typeof TechStackSchema>;
export type StackPackage = TechStack['packages'][number];

export const EMPTY_STACK: TechStack = { packages: [], products: [] };

export function packageKey(ecosystem: string, name: string): string {
  switch (ecosystem) {
    // PEP 503 の正規化
    case 'pip':
      return `${ecosystem}:${name.toLowerCase().replace(/[-_.]+/g, '-')}`;
    case 'composer':
    case 'nuget':
    case 'actions':
    case 'rust':
      return `${ecosystem}:${name.toLowerCase()}`;
    default:
      return `${ecosystem}:${name}`;
  }
}

export function addPackages(stack: TechStack, added: readonly StackPackage[]): TechStack {
  const seen = new Set(stack.packages.map((p) => packageKey(p.ecosystem, p.name)));
  const packages = [...stack.packages];
  for (const { ecosystem, name: raw } of added) {
    const name = raw.trim();
    const key = packageKey(ecosystem, name);
    if (!nameSchema.safeParse(name).success || seen.has(key) || packages.length >= MAX_PACKAGES) continue;
    seen.add(key);
    packages.push({ ecosystem, name });
  }
  return { ...stack, packages };
}

export function addProduct(stack: TechStack, raw: string): TechStack {
  const name = raw.trim();
  if (!nameSchema.safeParse(name).success || stack.products.length >= MAX_PRODUCTS) return stack;
  if (stack.products.some((p) => p.toLowerCase() === name.toLowerCase())) return stack;
  return { ...stack, products: [...stack.products, name] };
}

export type PackageJsonResult = { ok: true; names: string[] } | { ok: false; error: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function parsePackageJson(text: string): PackageJsonResult {
  if (text.length > MAX_PACKAGE_JSON_LENGTH) {
    return { ok: false, error: `貼り付けは ${MAX_PACKAGE_JSON_LENGTH.toLocaleString('ja-JP')} 文字までです` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'JSON として読めません' };
  }
  const sections = isObject(parsed) ? [parsed.dependencies, parsed.devDependencies].filter(isObject) : [];
  const names = [...new Set(sections.flatMap((section) => Object.keys(section)))];
  if (names.length === 0) return { ok: false, error: 'dependencies / devDependencies がありません' };
  return { ok: true, names };
}

// \b は日本語との境界や "C++" を扱えないので、英数字（と後続の + #）でないことを境界にする
function wordPattern(word: string): RegExp {
  const escaped = word.normalize('NFKC').replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`(?<![\\p{Script=Latin}\\p{N}_])${escaped}(?![\\p{Script=Latin}\\p{N}_+#])`, 'iu');
}

export interface StackMatcher {
  registered: boolean;
  pkg: (p: { ecosystem: string; name: string }) => boolean;
  advisory: (a: Advisory) => boolean;
  kev: (k: KevItem) => boolean;
  eol: (e: EolItem) => boolean;
  article: (a: Article) => boolean;
}

export function createStackMatcher(stack: TechStack): StackMatcher {
  const keys = new Set(stack.packages.map((p) => packageKey(p.ecosystem, p.name)));
  const patterns = stack.products.map(wordPattern);
  const mentions = (...texts: string[]) =>
    texts.some((text) => {
      const normalized = text.normalize('NFKC');
      return patterns.some((pattern) => pattern.test(normalized));
    });
  const pkg = (p: { ecosystem: string; name: string }) => keys.has(packageKey(p.ecosystem, p.name));
  return {
    registered: stack.packages.length > 0 || stack.products.length > 0,
    pkg,
    advisory: (a) => a.packages.some(pkg),
    kev: (k) => mentions(`${k.vendor} ${k.product}`),
    eol: (e) => mentions(e.product),
    article: (a) => mentions(a.originalTitle, a.summaryJa),
  };
}

export const NO_STACK_MATCHER = createStackMatcher(EMPTY_STACK);

// 該当を先頭へ寄せる。それ以外の並びは変えない
export function arrangeRelated<T>(items: readonly T[], isRelated: (item: T) => boolean, onlyRelated = false): T[] {
  const related: T[] = [];
  const others: T[] = [];
  for (const item of items) (isRelated(item) ? related : others).push(item);
  return onlyRelated ? related : [...related, ...others];
}
