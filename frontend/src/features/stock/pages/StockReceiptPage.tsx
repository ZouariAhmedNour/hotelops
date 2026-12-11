import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import { selectClass, textareaClass } from "../utils/formStyles";
import { UNIT_LABELS } from "../utils/labels";
import type { ReceiptLinePayload, StockItemSummary, Supplier, Warehouse } from "../types/stock.types";

interface Line {
  key: number;
  item: StockItemSummary | null;
  search: string;
  results: StockItemSummary[];
  binId: string;
  quantity: string;
  lotNumber: string;
  expiresAt: string;
  serials: string;
  unitCost: string;
}

let nextKey = 1;
const emptyLine = (): Line => ({
  key: nextKey++,
  item: null,
  search: "",
  results: [],
  binId: "",
  quantity: "",
  lotNumber: "",
  expiresAt: "",
  serials: "",
  unitCost: "",
});

const toNumber = (value: string) => (value.trim() === "" ? NaN : Number(value.replace(",", ".")));

/** Réception d'un bon de livraison : plusieurs articles enregistrés en une seule fois. */
const StockReceiptPage = () => {
  const navigate = useNavigate();
  const { meta, can } = useStockMeta();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    stockApi.listSuppliers().then(setSuppliers).catch(() => undefined);
    stockApi.listWarehouses().then(setWarehouses).catch(() => undefined);
  }, []);

  const bins = useMemo(
    () => warehouses.filter((w) => w.isActive).flatMap((w) => w.bins.filter((b) => b.isActive).map((b) => ({ id: b.id, label: b.label }))),
    [warehouses],
  );

  const updateLine = (key: number, patch: Partial<Line>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  // Recherche d'articles (350 ms après la dernière frappe), ligne par ligne.
  const searchKey = lines.map((line) => `${line.key}:${line.item ? "" : line.search}`).join("|");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      lines.forEach((line) => {
        const term = line.search.trim();
        if (line.item || term.length < 2) return;
        stockApi
          .listItems({ search: term, limit: 8 })
          .then((page) => updateLine(line.key, { results: page.items }))
          .catch(() => undefined);
      });
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey]);

  const chooseItem = (line: Line, item: StockItemSummary) =>
    updateLine(line.key, {
      item,
      results: [],
      search: "",
      binId: item.defaultBin ? String(item.defaultBin.id) : line.binId,
      quantity: line.quantity,
    });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    const payload: ReceiptLinePayload[] = [];
    for (const [index, line] of lines.entries()) {
      const n = index + 1;
      if (!line.item) return setMessage({ type: "error", text: `Ligne ${n} : choisissez un article.` });
      if (!line.binId) return setMessage({ type: "error", text: `Ligne ${n} : choisissez l’emplacement.` });
      const quantity = toNumber(line.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) return setMessage({ type: "error", text: `Ligne ${n} : quantité positive attendue.` });
      if (line.item.isLotTracked && !line.lotNumber.trim()) return setMessage({ type: "error", text: `Ligne ${n} : numéro de lot obligatoire.` });
      const serialNumbers = line.item.isSerialized ? line.serials.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean) : undefined;
      if (serialNumbers && serialNumbers.length !== quantity) {
        return setMessage({ type: "error", text: `Ligne ${n} : saisissez ${quantity} numéro(s) de série.` });
      }
      const unitCost = line.unitCost.trim() ? toNumber(line.unitCost) : null;
      if (unitCost !== null && (!Number.isFinite(unitCost) || unitCost < 0)) return setMessage({ type: "error", text: `Ligne ${n} : prix invalide.` });
      payload.push({
        itemId: line.item.id,
        binId: Number(line.binId),
        quantity,
        lotNumber: line.item.isLotTracked ? line.lotNumber.trim() : null,
        expiresAt: (line.item.isLotTracked || line.item.isSerialized) && line.expiresAt ? line.expiresAt : null,
        ...(serialNumbers ? { serialNumbers } : {}),
        ...(can("VIEW_COSTS") ? { unitCost } : {}),
      });
    }

    setSaving(true);
    try {
      const result = await stockApi.receive({
        supplierId: supplierId ? Number(supplierId) : null,
        reference: reference.trim() || null,
        notes: notes.trim() || null,
        lines: payload,
      });
      navigate(`/stocks/movements?batchId=${result.batchId}`, { replace: true });
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Réception impossible : rien n’a été enregistré.") });
    } finally {
      setSaving(false);
    }
  };

  if (meta && !can("MOVE_STOCK")) return <ErrorState title="Accès refusé" message="La réception est réservée aux responsables du magasin." />;

  return (
    <form onSubmit={submit} className="max-w-6xl space-y-6">
      <Link to="/stocks/movements" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-[#13234b]">
        <ArrowLeft size={14} /> Mouvements
      </Link>
      <PageHeader title="Réception fournisseur" subtitle="Toutes les lignes sont enregistrées ensemble : si une ligne est refusée, rien n’est enregistré." />
      <Feedback message={message} />

      <Card className="grid gap-4 p-6 md:grid-cols-3">
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Fournisseur</label>
          <select className={selectClass} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">Non précisé</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
        </div>
        <Input label="N° de bon de livraison" maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} />
        <Input label="Commentaire" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Card>

      <div className="space-y-4">
        {lines.map((line, index) => (
          <Card key={line.key} className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Ligne {index + 1}</h2>
              {lines.length > 1 && (
                <button type="button" className="text-slate-400 hover:text-red-600" aria-label="Retirer la ligne" onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))}>
                  <Trash2 size={16} />
                </button>
              )}
            </div>

            {line.item ? (
              <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
                <div>
                  <p className="font-medium text-[#13234b]">{line.item.name}</p>
                  <p className="text-xs text-slate-500">
                    {line.item.sku} · {UNIT_LABELS[line.item.unit] ?? line.item.unit}
                    {line.item.isLotTracked ? " · suivi par lot" : ""}
                    {line.item.isSerialized ? " · suivi par n° de série" : ""}
                  </p>
                </div>
                <button type="button" className="text-xs font-semibold text-[#13234b] hover:underline" onClick={() => updateLine(line.key, { item: null })}>Changer</button>
              </div>
            ) : (
              <div className="relative">
                <Input label="Article *" placeholder="Nom, référence, code-barres…" maxLength={80} value={line.search} onChange={(e) => updateLine(line.key, { search: e.target.value })} />
                {line.results.length > 0 && (
                  <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
                    {line.results.map((item) => (
                      <li key={item.id}>
                        <button type="button" className="w-full px-4 py-2 text-left text-sm hover:bg-slate-50" onClick={() => chooseItem(line, item)}>
                          <span className="font-medium text-slate-800">{item.name}</span> <span className="text-xs text-slate-400">{item.sku}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-[2fr_1fr_1fr]">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Emplacement *</label>
                <select className={selectClass} value={line.binId} onChange={(e) => updateLine(line.key, { binId: e.target.value })}>
                  <option value="">Choisir…</option>
                  {bins.map((bin) => <option key={bin.id} value={bin.id}>{bin.label}</option>)}
                </select>
              </div>
              <Input label="Quantité *" inputMode="decimal" value={line.quantity} onChange={(e) => updateLine(line.key, { quantity: e.target.value })} />
              {can("VIEW_COSTS") && <Input label={`Prix unitaire (${meta?.currency ?? "TND"})`} inputMode="decimal" value={line.unitCost} onChange={(e) => updateLine(line.key, { unitCost: e.target.value })} />}
            </div>

            {line.item?.isLotTracked && (
              <div className="grid gap-4 md:grid-cols-2">
                <Input label="Numéro de lot *" maxLength={60} value={line.lotNumber} onChange={(e) => updateLine(line.key, { lotNumber: e.target.value })} />
                <Input label="Date de péremption" type="date" value={line.expiresAt} onChange={(e) => updateLine(line.key, { expiresAt: e.target.value })} />
              </div>
            )}
            {line.item?.isSerialized && (
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Numéros de série * (un par ligne)</label>
                <textarea className={textareaClass} value={line.serials} onChange={(e) => updateLine(line.key, { serials: e.target.value })} />
              </div>
            )}
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap justify-between gap-3">
        <Button type="button" variant="secondary" disabled={lines.length >= 100} onClick={() => setLines((current) => [...current, emptyLine()])}>
          <Plus size={16} className="mr-2" /> Ajouter une ligne
        </Button>
        <div className="flex gap-3">
          <Button type="button" variant="secondary" onClick={() => navigate("/stocks/movements")}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : `Valider la réception (${lines.length} ligne${lines.length > 1 ? "s" : ""})`}</Button>
        </div>
      </div>
    </form>
  );
};

export default StockReceiptPage;