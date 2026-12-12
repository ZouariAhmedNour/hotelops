import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";
import Spinner from "../../../shared/components/ui/Spinner";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import ItemPicker from "../components/ItemPicker";
import { selectClass, textareaClass } from "../utils/formStyles";
import { formatPrice } from "../utils/labels";
import type { PurchaseOrderLinePayload, StockItemSummary, Supplier } from "../types/stock.types";

interface Line {
  key: number;
  item: Pick<StockItemSummary, "id" | "sku" | "name" | "unit"> | null;
  quantity: string;
  unitPrice: string;
  supplierRef: string;
}

let nextKey = 1;
const emptyLine = (): Line => ({ key: nextKey++, item: null, quantity: "", unitPrice: "", supplierRef: "" });
const toNumber = (value: string) => (value.trim() === "" ? NaN : Number(value.replace(",", ".")));
const dayOf = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

/** Création ou modification d'un bon de commande brouillon. */
const StockPurchaseOrderFormPage = () => {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { meta, can } = useStockMeta();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [expectedAt, setExpectedAt] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [version, setVersion] = useState(0);
  const [number, setNumber] = useState("");
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    stockApi.listSuppliers().then(setSuppliers).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!id) return;
    stockApi
      .getPurchaseOrder(Number(id))
      .then((order) => {
        if (order.status !== "DRAFT") {
          navigate(`/stocks/purchase-orders/${order.id}`, { replace: true });
          return;
        }
        setNumber(order.number);
        setSupplierId(String(order.supplier.id));
        setExpectedAt(dayOf(order.expectedAt));
        setNotes(order.notes ?? "");
        setVersion(order.version);
        setLines(
          order.lines.map((line) => ({
            key: nextKey++,
            item: line.item,
            quantity: String(Number(line.quantity)),
            unitPrice: line.unitPrice !== null ? String(Number(line.unitPrice)) : "",
            supplierRef: line.supplierRef ?? "",
          })),
        );
      })
      .catch((err) => setMessage({ type: "error", text: stockErrorMessage(err, "Bon de commande introuvable.") }))
      .finally(() => setLoading(false));
  }, [id, navigate]);

  const updateLine = (key: number, patch: Partial<Line>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  const total = lines.reduce((sum, line) => {
    const quantity = toNumber(line.quantity);
    const price = toNumber(line.unitPrice);
    return Number.isFinite(quantity) && Number.isFinite(price) ? sum + quantity * price : sum;
  }, 0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    if (!supplierId) return setMessage({ type: "error", text: "Choisissez le fournisseur." });
    const payload: PurchaseOrderLinePayload[] = [];
    for (const [index, line] of lines.entries()) {
      const n = index + 1;
      if (!line.item) return setMessage({ type: "error", text: `Ligne ${n} : choisissez un article.` });
      if (payload.some((other) => other.itemId === line.item?.id)) {
        return setMessage({ type: "error", text: `Ligne ${n} : ${line.item.name} est déjà sur le bon, regroupez les quantités.` });
      }
      const quantity = toNumber(line.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) return setMessage({ type: "error", text: `Ligne ${n} : quantité positive attendue.` });
      const unitPrice = line.unitPrice.trim() ? toNumber(line.unitPrice) : null;
      if (unitPrice !== null && (!Number.isFinite(unitPrice) || unitPrice < 0)) return setMessage({ type: "error", text: `Ligne ${n} : prix invalide.` });
      payload.push({ itemId: line.item.id, quantity, unitPrice, supplierRef: line.supplierRef.trim() || null });
    }

    setSaving(true);
    try {
      const body = { expectedAt: expectedAt || null, notes: notes.trim() || null, lines: payload };
      const order = editing
        ? await stockApi.updatePurchaseOrder(Number(id), { ...body, version })
        : await stockApi.createPurchaseOrder({ ...body, supplierId: Number(supplierId) });
      navigate(`/stocks/purchase-orders/${order.id}`, { replace: true });
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Enregistrement impossible : rien n’a été modifié.") });
      setSaving(false);
    }
  };

  if (meta && !can("MANAGE_PURCHASES")) return <ErrorState title="Accès refusé" message="Les bons de commande sont réservés aux responsables." />;
  if (loading) return <div className="grid min-h-[40vh] place-items-center"><Spinner className="h-8 w-8" /></div>;

  return (
    <form onSubmit={submit} className="max-w-6xl space-y-6">
      <Link to={editing ? `/stocks/purchase-orders/${id}` : "/stocks/purchase-orders"} className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-[#13234b]">
        <ArrowLeft size={14} /> {editing ? number : "Bons de commande"}
      </Link>
      <PageHeader
        title={editing ? `Modifier ${number}` : "Nouveau bon de commande"}
        subtitle="Le bon reste un brouillon tant qu’un responsable ne l’a pas validé. Le prix est proposé depuis la fiche fournisseur de l’article si vous le laissez vide."
      />
      <Feedback message={message} />

      <Card className="grid gap-4 p-6 md:grid-cols-3">
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Fournisseur *</label>
          <select className={selectClass} value={supplierId} disabled={editing} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">Choisir…</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
        </div>
        <Input label="Livraison souhaitée" type="date" value={expectedAt} onChange={(e) => setExpectedAt(e.target.value)} />
        <div className="md:col-span-3">
          <label className="mb-2 block text-sm font-medium text-slate-700">Commentaire (imprimé sur le bon)</label>
          <textarea className={textareaClass} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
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
            <ItemPicker
              value={line.item as StockItemSummary | null}
              onChange={(item) => updateLine(line.key, { item: item ? { id: item.id, sku: item.sku, name: item.name, unit: item.unit } : null })}
            />
            <div className="grid gap-4 md:grid-cols-3">
              <Input label="Quantité *" inputMode="decimal" value={line.quantity} onChange={(e) => updateLine(line.key, { quantity: e.target.value })} />
              <Input label={`Prix unitaire HT (${meta?.currency ?? "TND"})`} inputMode="decimal" value={line.unitPrice} onChange={(e) => updateLine(line.key, { unitPrice: e.target.value })} />
              <Input label="Référence fournisseur" maxLength={80} value={line.supplierRef} onChange={(e) => updateLine(line.key, { supplierRef: e.target.value })} />
            </div>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="secondary" disabled={lines.length >= 100} onClick={() => setLines((current) => [...current, emptyLine()])}>
          <Plus size={16} className="mr-2" /> Ajouter une ligne
        </Button>
        <div className="flex items-center gap-4">
          <span className="text-sm text-slate-500">Total saisi : <strong className="text-[#13234b]">{formatPrice(total, meta?.currency)}</strong></span>
          <Button type="button" variant="secondary" onClick={() => navigate(editing ? `/stocks/purchase-orders/${id}` : "/stocks/purchase-orders")}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer le brouillon"}</Button>
        </div>
      </div>
    </form>
  );
};

export default StockPurchaseOrderFormPage;
