import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";
import ErrorState from "../../../shared/components/feedback/ErrorState";
import Modal from "../../services/components/Modal";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import { selectClass } from "../utils/formStyles";
import type { StockCategory } from "../types/stock.types";

const CategoryModal = ({ category, parents, defaultParentId, onClose, onSaved }: {
  category: StockCategory | null;
  parents: StockCategory[];
  defaultParentId: number | null;
  onClose: () => void;
  onSaved: () => void;
}) => {
  const [form, setForm] = useState({
    name: category?.name ?? "",
    code: category?.code ?? "",
    parentId: category ? String(category.parentId ?? "") : String(defaultParentId ?? ""),
    sortOrder: String(category?.sortOrder ?? 0),
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const hasChildren = (category?._count?.children ?? 0) > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const sortOrder = Number(form.sortOrder || 0);
    if (!Number.isInteger(sortOrder) || sortOrder < 0) return setError("L’ordre d’affichage doit être un entier positif.");
    const payload = { name: form.name.trim(), code: form.code.trim(), parentId: form.parentId ? Number(form.parentId) : null, sortOrder };
    setSaving(true);
    try {
      if (category) await stockApi.updateCategory(category.id, payload);
      else await stockApi.createCategory(payload);
      onSaved();
    } catch (err) {
      setError(stockErrorMessage(err, "Enregistrement impossible."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={category ? "Modifier la catégorie" : "Nouvelle catégorie"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Feedback message={{ type: "error", text: error }} />}
        <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
          <Input label="Nom *" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="Code *" required maxLength={30} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        </div>
        <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Catégorie parente</label>
            <select className={selectClass} value={form.parentId} disabled={hasChildren} onChange={(e) => setForm({ ...form, parentId: e.target.value })}>
              <option value="">Aucune (catégorie principale)</option>
              {parents.filter((parent) => parent.id !== category?.id).map((parent) => <option key={parent.id} value={parent.id}>{parent.name}</option>)}
            </select>
            {hasChildren && <p className="mt-2 text-xs text-slate-500">Cette catégorie a des sous-catégories : elle reste principale.</p>}
          </div>
          <Input label="Ordre d’affichage" inputMode="numeric" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
        </div>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer"}</Button>
        </div>
      </form>
    </Modal>
  );
};

/** Catégories et sous-catégories d'articles (deux niveaux). */
const StockCategoriesPage = () => {
  const { can } = useStockMeta();
  const [categories, setCategories] = useState<StockCategory[] | null>(null);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [modal, setModal] = useState<{ category: StockCategory | null; parentId: number | null } | null>(null);

  const load = useCallback(async () => {
    try {
      setCategories(await stockApi.listCategories(includeInactive));
      setError("");
    } catch (err) {
      setError(stockErrorMessage(err, "Impossible de charger les catégories."));
    }
  }, [includeInactive]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const toggle = async (category: StockCategory) => {
    if (!window.confirm(`${category.isActive ? "Désactiver" : "Réactiver"} « ${category.name} » ? Les articles déjà classés ne changent pas.`)) return;
    try {
      await stockApi.updateCategory(category.id, { isActive: !category.isActive });
      setMessage({ type: "ok", text: "Catégorie mise à jour." });
      void load();
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Action impossible.") });
    }
  };

  const canEdit = can("MANAGE_SETTINGS");
  const parents = (categories ?? []).filter((category) => category.parentId === null);
  const childrenOf = (id: number) => (categories ?? []).filter((category) => category.parentId === id);

  const renderRow = (category: StockCategory, child = false) => (

    <li key={category.id} className={`flex items-center justify-between gap-3 py-2 ${child ? "pl-6" : ""} ${category.isActive ? "" : "opacity-60"}`}>
      <div>
        <p className={`text-sm ${child ? "text-slate-700" : "font-semibold text-slate-800"}`}>{child ? "↳ " : ""}{category.name}</p>
        <p className="text-xs text-slate-400">{category.code} · {category._count?.items ?? 0} article(s){category.isActive ? "" : " · désactivée"}</p>
      </div>
      {canEdit && (
        <div className="flex shrink-0 gap-3 text-xs font-semibold">
          {!child && category.isActive && <button type="button" className="text-[#13234b] hover:underline" onClick={() => setModal({ category: null, parentId: category.id })}>+ Sous-catégorie</button>}
          <button type="button" className="text-[#13234b] hover:underline" onClick={() => setModal({ category, parentId: category.parentId })}>Modifier</button>
          <button type="button" className="text-slate-500 hover:underline" onClick={() => void toggle(category)}>{category.isActive ? "Désactiver" : "Réactiver"}</button>
        </div>
      )}
    </li>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catégories"
        subtitle="Ex. Plomberie › Joints, Électricité › Disjoncteurs."
        actions={canEdit && <Button className="rounded-full px-5 py-3" onClick={() => setModal({ category: null, parentId: null })}><Plus size={16} className="mr-2" /> Nouvelle catégorie</Button>}
      />
      <Feedback message={message} />
      {canEdit && (
        <label className="flex items-center gap-2 text-sm text-slate-500">
          <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} /> Afficher les catégories désactivées
        </label>
      )}
      {error ? (
        <ErrorState message={error} />
      ) : !categories ? (
        <div className="grid min-h-[30vh] place-items-center"><Spinner className="h-8 w-8" /></div>
      ) : categories.length === 0 ? (
        <EmptyState title="Aucune catégorie" message="Créez vos familles d’articles (plomberie, électricité, CVC…)." />
      ) : (
        <Card className="p-5">
          <ul className="divide-y divide-slate-100">
            {parents.map((parent) => (
              <li key={parent.id}>
                <ul>
                  {renderRow(parent)}
                  {childrenOf(parent.id).map((child) => renderRow(child, true))}
                </ul>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {modal && (
        <CategoryModal
          category={modal.category}
          parents={parents}
          defaultParentId={modal.parentId}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            setMessage({ type: "ok", text: "Catégorie enregistrée." });
            void load();
          }}
        />
      )}
    </div>
  );
};

export default StockCategoriesPage;
