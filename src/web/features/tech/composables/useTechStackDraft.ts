import { useCallback, useState } from 'react';
import {
  addPackages,
  addProduct,
  type Ecosystem,
  EMPTY_STACK,
  packageKey,
  parsePackageJson,
  type StackPackage,
  type TechStack,
} from '../logic/stack';

export type ImportResult = { ok: true; added: number; skipped: number } | { ok: false; error: string };

// 編集中の入力。保存するまで localStorage には触れない
export function useTechStackDraft(saved: TechStack) {
  const [draft, setDraft] = useState<TechStack>(saved);

  const addPackage = useCallback(
    (ecosystem: Ecosystem, name: string) => setDraft((d) => addPackages(d, [{ ecosystem, name }])),
    [],
  );
  const removePackage = useCallback((target: StackPackage) => {
    const key = packageKey(target.ecosystem, target.name);
    setDraft((d) => ({ ...d, packages: d.packages.filter((p) => packageKey(p.ecosystem, p.name) !== key) }));
  }, []);
  const toggleProduct = useCallback((name: string) => {
    setDraft((d) => {
      const rest = d.products.filter((p) => p.toLowerCase() !== name.toLowerCase());
      return rest.length < d.products.length ? { ...d, products: rest } : addProduct(d, name);
    });
  }, []);
  const addCustomProduct = useCallback((name: string) => setDraft((d) => addProduct(d, name)), []);

  const importPackageJson = useCallback(
    (text: string): ImportResult => {
      const parsed = parsePackageJson(text);
      if (!parsed.ok) return parsed;
      const next = addPackages(draft, parsed.names.map((name) => ({ ecosystem: 'npm' as const, name })));
      setDraft(next);
      const added = next.packages.length - draft.packages.length;
      return { ok: true, added, skipped: parsed.names.length - added };
    },
    [draft],
  );

  const resetTo = useCallback((source: TechStack | null) => setDraft(source ?? EMPTY_STACK), []);

  return {
    stack: draft,
    isDirty: JSON.stringify(draft) !== JSON.stringify(saved),
    addPackage,
    removePackage,
    toggleProduct,
    addCustomProduct,
    importPackageJson,
    resetTo,
  };
}
