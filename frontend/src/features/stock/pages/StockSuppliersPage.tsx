import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Plus, Search } from "lucide-react";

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
import { textareaClass } from "../utils/formStyles";
import type { Supplier } from "../types/stock.types";

type SupplierForm = Record<"name" | "code" | "contactName" | "phone" | "email" | "address" | "website" | "notes", string>;
const EMPTY: SupplierForm = { name: "", code: "", contactName: "", phone: "", email: "", address: "", website: "", notes: "" };

const SupplierModal = ({ supplier, onClose, onSaved }: { supplier: Supplier | null; onClose: () => void; onSaved: () => void }) => {
  const [form, setForm] = useState<SupplierForm>(
    supplier
      ? {
          name: supplier.name, code: supplier.code ?? "", contactName: supplier.contactName ?? "", phone: supplier.phone ?? "",
          email: supplier.email ?? "", address: supplier.address ?? "", website: supplier.website ?? "", notes: supplier.notes ?? "",
        }
      : EMPTY,
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (key: keyof SupplierForm, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const payload = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim() || null])) as Partial<Supplier>;
    payload.name = form.name.trim();
    setSaving(true);
    try {
      if (supplier) await stockApi.updateSupplier(supplier.id, payload);
      else await stockApi.createSupplier(payload);
      onSaved();
    } catch (err) {
      setError(stockErrorMessage(err, "Enregistrement impossible."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={supplier ? "Modifier le fournisseur" : "Nouveau fournisseur"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Feedback message={{ type: "error", text: error }} />}
        <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
          <Input label="Raison sociale *" required maxLength={150} value={form.name} onChange={(e) => set("name", e.target.value)} />
          <Input label="Code" maxLength={30} value={form.code} onChange={(e) => set("code", e.target.value)} />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Input label="Contact" maxLength={120} value={form.contactName} onChange={(e) => set("contactName", e.target.value)} />
          <Input label="Téléphone" maxLength={30} value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          <Input label="E-mail" type="email" maxLength={150} value={form.email} onChange={(e) => set("email", e.target.value)} />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Input label="Adresse" maxLength={300} value={form.address} onChange={(e) => set("address", e.target.value)} />
          <Input label="Site web" maxLength={200} placeholder="https://…" value={form.website} onChange={(e) => set("website", e.target.value)} />
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Notes</label>
          <textarea className={textareaClass} maxLength={2000} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer"}</Button>
        </div>
      </form>
    </Modal>
  );
};

/** Carnet des fournisseurs du magasin. */
const StockSuppliersPage = () => {
  const { meta, can } = useStockMeta();
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null);
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [modal, setModal] = useState<{ open: boolean; supplier: Supplier | null }>({ open: false, supplier: null });

  const load = useCallback(async () => {
    try {
      setSuppliers(await stockApi.listSuppliers({ search: search.trim() || undefined, includeInactive }));
      setError("");
    } catch (err) {
      setError(stockErrorMessage(err, "Impossible de charger les fournisseurs."));
    }
  }, [search, includeInactive]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 300);
    return () => window.clearTimeout(timer);
  }, [load]);

  const toggleActive = async (supplier: Supplier) => {
    const verb = supplier.isActive ? "Désactiver" : "Réactiver";
    if (!window.confirm(`${verb} ${supplier.name} ?`)) return;
    try {
      await stockApi.updateSupplier(supplier.id, { isActive: !supplier.isActive });
      setMessage({ type: "ok", text: `${supplier.name} : ${supplier.isActive ? "désactivé" : "réactivé"}.` });
      void load();
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Action impossible.") });
    }
  };

  if (meta && !can("MANAGE_ITEMS")) return <ErrorState title="Accès refusé" message="Le carnet fournisseurs est réservé aux responsables." />;
  const canEdit = can("MANAGE_SETTINGS");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fournisseurs"
        subtitle="Coordonnées utilisées pour les références d’achat des articles."
        actions={canEdit && <Button className="rounded-full px-5 py-3" onClick={() => setModal({ open: true, supplier: null })}><Plus size={16} className="mr-2" /> Nouveau fournisseur</Button>}
      />
      <Feedback message={message} />
      <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300" />
          <input value={search} maxLength={80} onChange={(e) => setSearch(e.target.value)} placeholder="Nom, code, contact…" className="h-[52px] w-full rounded-2xl border border-slate-200 pl-10 pr-4 outline-none focus:border-[#13234b]" />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-500">
          <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} /> Afficher les désactivés
        </label>
      </Card>

      {error ? (
        <ErrorState message={error} />
      ) : !suppliers ? (
        <div className="grid min-h-[30vh] place-items-center"><Spinner className="h-8 w-8" /></div>
      ) : suppliers.length === 0 ? (
        <EmptyState title="Aucun fournisseur" message={search ? "Aucun résultat." : "Ajoutez votre premier fournisseur."} />
      ) : (
        <Card className="overflow-x-auto p-4">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2 pr-3">Fournisseur</th>
                <th className="py-2 pr-3">Contact</th>
                <th className="py-2 pr-3">Téléphone</th>
                <th className="py-2 pr-3">E-mail</th>
                <th className="py-2 pr-3">Articles</th>
                {canEdit && <th className="py-2" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {suppliers.map((supplier) => (
                <tr key={supplier.id} className={supplier.isActive ? "" : "opacity-60"}>
                  <td className="py-3 pr-3">
                    <p className="font-medium text-slate-800">{supplier.name}</p>
                    <p className="text-xs text-slate-400">{supplier.code ?? ""}{supplier.isActive ? "" : " · désactivé"}</p>
                  </td>
                  <td className="py-3 pr-3 text-slate-600">{supplier.contactName ?? "—"}</td>
                  <td className="py-3 pr-3 text-slate-600">{supplier.phone ?? "—"}</td>
                  <td className="py-3 pr-3 text-slate-600">{supplier.email ? <a className="hover:underline" href={`mailto:${supplier.email}`}>{supplier.email}</a> : "—"}</td>
                  <td className="py-3 pr-3 text-slate-600">{supplier._count?.items ?? 0}</td>
                  {canEdit && (
                    <td className="py-3 text-right">
                      <button type="button" className="mr-3 text-xs font-semibold text-[#13234b] hover:underline" onClick={() => setModal({ open: true, supplier })}>Modifier</button>
                      <button type="button" className="text-xs font-semibold text-slate-500 hover:underline" onClick={() => void toggleActive(supplier)}>{supplier.isActive ? "Désactiver" : "Réactiver"}</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {modal.open && (
        <SupplierModal
          supplier={modal.supplier}
          onClose={() => setModal({ open: false, supplier: null })}
          onSaved={() => {
            setModal({ open: false, supplier: null });
            setMessage({ type: "ok", text: "Fournisseur enregistré." });
            void load();
          }}
        />
      )}
    </div>
  );
};

export default StockSuppliersPage;
