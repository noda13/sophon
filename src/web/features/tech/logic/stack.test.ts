import { describe, expect, it } from 'vitest';
import type { Article } from '../../../../shared/schema/tech';
import { article } from '../testutil';
import {
  addPackages,
  arrangeRelated,
  createStackMatcher,
  EMPTY_STACK,
  MAX_PACKAGE_JSON_LENGTH,
  MAX_PACKAGES,
  parsePackageJson,
} from './stack';

const titled = (originalTitle: string): Article => article('1', { originalTitle, summaryJa: '' });
const products = (...names: string[]) => createStackMatcher({ packages: [], products: names });

describe('createStackMatcher', () => {
  it('go と react は別の語の一部に当たらない', () => {
    const m = products('go', 'react');
    for (const title of ['Google outage', 'django 5.0', 'Argo CD', 'Chain reaction', 'Preact 11']) {
      expect(m.article(titled(title)), title).toBe(false);
    }
    for (const title of ['Go 1.30 released', 'Reactの脆弱性', 'XSS in React.', 'ＲＥＡＣＴ の更新', '（Go）の話']) {
      expect(m.article(titled(title)), title).toBe(true);
    }
  });

  it('記号を含む製品名をそのまま一致させる', () => {
    expect(products('Node.js').article(titled('Node.js の修正'))).toBe(true);
    expect(products('Node.js').article(titled('Nodexjs'))).toBe(false);
    expect(products('C').article(titled('C++ and C#'))).toBe(false);
    expect(products('C++').article(titled('C++ の話'))).toBe(true);
  });

  it('KEV は vendor と product、EOL は product を見る', () => {
    const m = products('Apache Tomcat');
    const kev = { cve: 'CVE-1', vendor: 'Apache', product: 'Tomcat', name: '', dateAdded: '', dueDate: '', ransomware: false };
    expect(m.kev(kev)).toBe(true);
    expect(m.eol({ product: 'Tomcat', cycle: '1', eol: false, daysLeft: 1 })).toBe(false);
  });

  it('パッケージは ecosystem と名前の完全一致で、大小文字は ecosystem の慣習に従う', () => {
    const m = createStackMatcher({
      packages: [
        { ecosystem: 'pip', name: 'Typing_Extensions' },
        { ecosystem: 'npm', name: 'react' },
        { ecosystem: 'nuget', name: 'Newtonsoft.Json' },
      ],
      products: [],
    });
    expect(m.pkg({ ecosystem: 'pip', name: 'typing.extensions' })).toBe(true);
    expect(m.pkg({ ecosystem: 'nuget', name: 'newtonsoft.json' })).toBe(true);
    expect(m.pkg({ ecosystem: 'npm', name: 'React' })).toBe(false);
    expect(m.pkg({ ecosystem: 'npm', name: 'react-dom' })).toBe(false);
    expect(m.pkg({ ecosystem: 'pip', name: 'react' })).toBe(false);
  });

  it('未登録は何にも当たらない', () => {
    const m = createStackMatcher(EMPTY_STACK);
    expect(m.registered).toBe(false);
    expect(m.article(titled('anything'))).toBe(false);
  });
});

describe('parsePackageJson', () => {
  it('dependencies と devDependencies のキーを重複なく返す', () => {
    const text = JSON.stringify({ dependencies: { a: '1', b: '1' }, devDependencies: { b: '1', c: '1' }, peerDependencies: { d: '1' } });
    expect(parsePackageJson(text)).toEqual({ ok: true, names: ['a', 'b', 'c'] });
  });

  it('不正な JSON、依存なし、長すぎる入力はエラー', () => {
    for (const text of ['{', 'null', '[]', '{"dependencies":["a"]}', ' '.repeat(MAX_PACKAGE_JSON_LENGTH + 1)]) {
      expect(parsePackageJson(text).ok).toBe(false);
    }
  });

  it('件数と名前の長さの上限を超える分は追加しない', () => {
    const many = Array.from({ length: MAX_PACKAGES + 5 }, (_, i) => ({ ecosystem: 'npm' as const, name: `p${i}` }));
    expect(addPackages(EMPTY_STACK, many).packages).toHaveLength(MAX_PACKAGES);
    expect(addPackages(EMPTY_STACK, [{ ecosystem: 'npm', name: 'x'.repeat(215) }]).packages).toEqual([]);
  });
});

describe('arrangeRelated', () => {
  it('該当を順序を保って先頭へ寄せ、指定があれば該当だけにする', () => {
    const even = (n: number) => n % 2 === 0;
    expect(arrangeRelated([1, 2, 3, 4], even)).toEqual([2, 4, 1, 3]);
    expect(arrangeRelated([1, 2, 3, 4], even, true)).toEqual([2, 4]);
  });
});
