import { type FormEvent, useState } from 'react';
import { Dialog } from '../../../ui/Dialog';
import { type ImportResult, useTechStackDraft } from '../composables/useTechStackDraft';
import {
  ECOSYSTEMS,
  type Ecosystem,
  MAX_NAME_LENGTH,
  MAX_PACKAGE_JSON_LENGTH,
  PRODUCT_CANDIDATES,
  type StackPackage,
  type TechStack,
} from '../logic/stack';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stack: TechStack;
  onSave: (stack: TechStack) => void;
  onClear: () => void;
  productCandidates?: readonly string[];
  packageCandidates?: readonly { ecosystem: string; name: string }[];
}

const UNSAVED_CONFIRM_MESSAGE = '保存していない変更があります。閉じますか？';

const inputClass =
  'rounded-md border border-border bg-surface-raised px-3 py-1.5 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent';
const subButtonClass = 'rounded-lg bg-surface-raised px-3 py-1.5 text-sm text-fg-muted hover:bg-surface hover:text-fg';
const choiceClass = (active: boolean) =>
  active ? 'bg-accent text-surface' : 'bg-surface-raised text-fg-muted hover:bg-surface-overlay hover:text-fg';

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={`${label} を削除`} onClick={onClick} className="ml-1 text-fg-subtle hover:text-fg">
      ×
    </button>
  );
}

// 編集中の値はこのコンポーネントが持つので、誤って閉じても保存するまで残る
export function TechStackDialog({
  open,
  onOpenChange,
  stack,
  onSave,
  onClear,
  productCandidates = [],
  packageCandidates = [],
}: Props) {
  const draft = useTechStackDraft(stack);
  const [ecosystem, setEcosystem] = useState<Ecosystem>('npm');
  const [packageName, setPackageName] = useState('');
  const [productName, setProductName] = useState('');
  const [packageJson, setPackageJson] = useState('');
  const [imported, setImported] = useState<ImportResult | null>(null);

  const candidates = [...new Map([...PRODUCT_CANDIDATES, ...productCandidates].map((p) => [p.toLowerCase(), p])).values()];
  const selected = new Set(draft.stack.products.map((p) => p.toLowerCase()));
  const customProducts = draft.stack.products.filter((p) => !candidates.some((c) => c.toLowerCase() === p.toLowerCase()));
  const nameCandidates = [...new Set(packageCandidates.filter((p) => p.ecosystem === ecosystem).map((p) => p.name))];

  function handleOpenChange(next: boolean) {
    if (!next && draft.isDirty && !window.confirm(UNSAVED_CONFIRM_MESSAGE)) return;
    onOpenChange(next);
  }

  // 保存・クリアは同じ描画の isDirty がまだ古いので、確認を挟まない onOpenChange を直接呼ぶ
  function handleSave() {
    onSave(draft.stack);
    onOpenChange(false);
  }

  function handleClear() {
    onClear();
    draft.resetTo(null);
    onOpenChange(false);
  }

  function handleAddPackage(e: FormEvent) {
    e.preventDefault();
    draft.addPackage(ecosystem, packageName);
    setPackageName('');
  }

  function handleAddProduct(e: FormEvent) {
    e.preventDefault();
    draft.addCustomProduct(productName);
    setProductName('');
  }

  function handleImport() {
    const result = draft.importPackageJson(packageJson);
    setImported(result);
    if (result.ok) setPackageJson('');
  }

  const packageLabel = (p: StackPackage) => `${p.name}（${p.ecosystem}）`;

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="使用技術の設定"
      description="登録した技術に関係する情報を先頭に表示します。入力はこのブラウザにだけ保存され、外部へ送りません。"
    >
      <div className="space-y-5">
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-fg-muted">製品（KEV・EOL・記事の判定に使う）</h3>
          <div className="flex flex-wrap gap-2">
            {candidates.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => draft.toggleProduct(name)}
                aria-pressed={selected.has(name.toLowerCase())}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${choiceClass(selected.has(name.toLowerCase()))}`}
              >
                {name}
              </button>
            ))}
          </div>
          {customProducts.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {customProducts.map((name) => (
                <li key={name} className="break-all rounded border border-border px-2 py-0.5 text-xs text-fg">
                  {name}
                  <RemoveButton label={name} onClick={() => draft.toggleProduct(name)} />
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={handleAddProduct} className="flex gap-2">
            <input
              aria-label="製品名"
              placeholder="その他の製品名"
              maxLength={MAX_NAME_LENGTH}
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              className={`min-w-0 flex-1 ${inputClass}`}
            />
            <button type="submit" className={subButtonClass}>
              製品を追加
            </button>
          </form>
        </section>

        <section className="space-y-3 border-t border-border pt-4">
          <h3 className="text-sm font-semibold text-fg-muted">パッケージ（セキュリティアップデートの判定に使う）</h3>
          <form onSubmit={handleAddPackage} className="flex flex-wrap gap-2">
            <select
              aria-label="ecosystem"
              value={ecosystem}
              onChange={(e) => setEcosystem(e.target.value as Ecosystem)}
              className={inputClass}
            >
              {ECOSYSTEMS.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
            <input
              aria-label="パッケージ名"
              placeholder="パッケージ名（完全一致）"
              list="tech-stack-package-candidates"
              maxLength={MAX_NAME_LENGTH}
              value={packageName}
              onChange={(e) => setPackageName(e.target.value)}
              className={`min-w-0 basis-full sm:basis-0 sm:flex-1 ${inputClass}`}
            />
            <datalist id="tech-stack-package-candidates">
              {nameCandidates.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <button type="submit" className={subButtonClass}>
              パッケージを追加
            </button>
          </form>

          <div className="space-y-2">
            <textarea
              aria-label="package.json"
              placeholder="package.json を貼り付けて dependencies / devDependencies を取り込む"
              rows={4}
              // 超過分を黙って切り詰めず、エラーとして出せるように 1 文字多く受ける
              maxLength={MAX_PACKAGE_JSON_LENGTH + 1}
              value={packageJson}
              onChange={(e) => setPackageJson(e.target.value)}
              className={`w-full font-mono ${inputClass}`}
            />
            <button type="button" onClick={handleImport} disabled={packageJson.trim() === ''} className={`${subButtonClass} disabled:opacity-40`}>
              取り込む
            </button>
            {imported && !imported.ok && (
              <p role="alert" className="text-xs text-danger">
                {imported.error}
              </p>
            )}
            {imported?.ok && (
              <p role="status" className="text-xs text-success">
                {imported.added} 件を追加しました
                {imported.skipped > 0 && `（登録済み・上限超過などで ${imported.skipped} 件を除外）`}
              </p>
            )}
          </div>

          {draft.stack.packages.length > 0 && (
            <ul className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
              {draft.stack.packages.map((p) => (
                <li key={`${p.ecosystem}:${p.name}`} className="break-all rounded border border-border px-2 py-0.5 text-xs text-fg">
                  {packageLabel(p)}
                  <RemoveButton label={packageLabel(p)} onClick={() => draft.removePackage(p)} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={handleClear} className={subButtonClass}>
            設定をクリア
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-surface hover:opacity-90"
          >
            保存
          </button>
        </footer>
      </div>
    </Dialog>
  );
}
