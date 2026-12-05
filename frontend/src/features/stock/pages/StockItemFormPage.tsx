import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";
import Spinner from "../../../shared/components/ui/Spinner";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import { selectClass, textareaClass } from "../utils/formStyles";
import { CRITICALITY_META, ITEM_TYPE_LABELS, STATUS_META, UNIT_LABELS } from "../utils/labels";
import type { ItemPayload, StockCategory, StockItemDetail, Warehouse } from "../types/stock.types";

type Form = Record<keyof Omit<ItemPayload, "isStocked" | "isLotTracked" | "isSerialized">, string> & {
  isStocked: boolean;
  isLotTracked: boolean;
  isSerialized: boolean;
};

const EMPTY: Form = {
  sku: "", name: "", description: "", type: "SPARE_PART", categoryId: "", unit: "PIECE", brand: "", manufacturer: "",
  manufacturerRef: "", barcode: "", criticality: "NORMAL", criticalityReason: "", status: "ACTIVE", minQty: "", maxQty: "",
  reorderPoint: "", safetyQty: "", leadTimeDays: "", defaultBinId: "", unitCost: "", currency: "", notes: "",
  isStocked: true, isLotTracked: false, isSerialized: false,
};

const str = (value: unknown) => (value === null || value === undefined ? "" : String(value));

const fromItem = (item: StockItemDetail): Form => ({
  sku: item.sku, name: item.name, description: str(item.description), type: item.type, categoryId: str(item.categoryId),
  unit: item.unit, brand: str(item.brand), manufacturer: str(item.manufacturer), manufacturerRef: str(item.manufacturerRef),
  barcode: str(item.barcode), criticality: item.criticality, criticalityReason: str(item.criticalityReason), status: item.status,
  minQty: str(item.minQty), maxQty: str(item.maxQty), reorderPoint: str(item.reorderPoint), safetyQty: str(item.safetyQty),
  leadTimeDays: str(item.leadTimeDays), defaultBinId: str(item.defaultBinId), unitCost: str(item.unitCost), currency: item.currency,
  notes: str(item.notes), isStocked: item.isStocked, isLotTracked: item.isLotTracked, isSerialized: item.isSerialized,
});

/** "" -> null (champ vidé) ; nombre sinon (virgule acceptée). */
const num = (value: string): number | null => {
  if (value.trim() === "") return null;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : NaN;
};
const text = (value: string): string | null => (value.trim() === "" ? null : value.trim());

/** Création et modification d'une fiche article. */
const StockItemFormPage = () => {
  const { id } = useParams();
  const itemId = id ? Number(id) : undefined;
  const navigate = useNavigate();
  const { meta, can } = useStockMeta();

  const [form, setForm] = useState<Form>(EMPTY);
  const [version, setVersion] = useState(0);
  const [categories, setCategories] = useState<StockCategory[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let ignore = false;
    Promise.all([stockApi.listCategories(), stockApi.listWarehouses(), itemId ? stockApi.getItem(itemId) : Promise.resolve(null)])
      .then(([cats, whs, item]) => {
        if (ignore) return;
        setCategories(cats);
        setWarehouses(whs);
        if (item) {
          setForm(fromItem(item));
          setVersion(item.version);
        }
      })
      .catch((err) => !ignore && setMessage({ type: "error", text: stockErrorMessage(err, "Chargement impossible.") }))
      .finally(() => !ignore && setLoading(false));
    return () => {
      ignore = true;
    };
  }, [itemId]);

  const update = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));

  const bins = useMemo(
    () => warehouses.flatMap((warehouse) => warehouse.bins.map((bin) => ({ id: bin.id, label: bin.label }))),
    [warehouses],
  );
  const isTool = form.type === "TOOL" || form.type === "REUSABLE_EQUIPMENT";

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const quantities = {
      minQty: num(form.minQty), maxQty: num(form.maxQty), reorderPoint: num(form.reorderPoint),
      safetyQty: num(form.safetyQty), unitCost: num(form.unitCost), leadTimeDays: num(form.leadTimeDays),
    };
    if (Object.values(quantities).some((value) => Number.isNaN(value) || (value !== null && value < 0))) {
      return setMessage({ type: "error", text: "Les quantités, délais et prix doivent être des nombres positifs." });
    }
    const { minQty, maxQty, reorderPoint } = quantities;
    if ((minQty !== null && maxQty !== null && minQty > maxQty) || (reorderPoint !== null && maxQty !== null && reorderPoint > maxQty)) {
      return setMessage({ type: "error", text: "Seuils incohérents : minimum ≤ seuil de réapprovisionnement ≤ maximum." });
    }
    if (form.isSerialized && form.isLotTracked) {
      return setMessage({ type: "error", text: "Un article suivi par numéro de série ne peut pas être géré par lot." });
    }

    const payload: ItemPayload = {
      sku: form.sku.trim(),
      name: form.name.trim(),
      description: text(form.description),
      type: form.type,
      categoryId: form.categoryId ? Number(form.categoryId) : null,
      unit: form.unit,
      brand: text(form.brand),
      manufacturer: text(form.manufacturer),
      manufacturerRef: text(form.manufacturerRef),
      barcode: text(form.barcode),
      criticality: form.criticality,
      criticalityReason: text(form.criticalityReason),
      status: form.status,
      isStocked: form.isStocked,
      isLotTracked: form.isLotTracked,
      isSerialized: form.isSerialized,
      ...quantities,
      leadTimeDays: quantities.leadTimeDays === null ? null : Math.round(quantities.leadTimeDays),
      defaultBinId: form.defaultBinId ? Number(form.defaultBinId) : null,
      ...(form.currency ? { currency: form.currency } : {}),
      notes: text(form.notes),
    };
    if (!can("VIEW_COSTS")) delete payload.unitCost;

    setSaving(true);
    setMessage(null);
    try {
      const saved = itemId ? await stockApi.updateItem(itemId, { ...payload, version }) : await stockApi.createItem(payload);
      navigate(`/stocks/items/${saved.id}`, { replace: true });
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Enregistrement impossible.") });
    } finally {
      setSaving(false);
    }
  };

  if (meta && !can("MANAGE_ITEMS")) return <ErrorState title="Accès refusé" message="Vous ne pouvez pas modifier le catalogue." />;
  if (loading) return <div className="grid min-h-[40vh] place-items-center"><Spinner className="h-8 w-8" /></div>;

  const mainCategories = categories.filter((category) => category.parentId === null);

  return (
    <form onSubmit={handleSubmit} className="max-w-5xl space-y-6">
      <Link to={itemId ? `/stocks/items/${itemId}` : "/stocks"} className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-[#13234b]">
        <ArrowLeft size={14} /> Retour
      </Link>
      <PageHeader title={itemId ? "Modifier l’article" : "Nouvel article"} subtitle="Seuls la référence, le nom, le type et l’unité sont obligatoires." />
      <Feedback message={message} />

      <Card className="space-y-4 p-6">
        <h2 className="text-lg font-semibold text-[#13234b]">Identification</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Input label="Référence interne (SKU) *" value={form.sku} maxLength={40} onChange={(e) => update("sku", e.target.value)} required helperText="Unique. Ex. PLB-JOINT-12" />
          <div className="md:col-span-2">
            <Input label="Nom *" value={form.name} maxLength={150} onChange={(e) => update("name", e.target.value)} required />
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Type *</label>
            <select className={selectClass} value={form.type} onChange={(e) => update("type", e.target.value)}>
              {(meta?.itemTypes ?? Object.keys(ITEM_TYPE_LABELS)).map((type) => <option key={type} value={type}>{ITEM_TYPE_LABELS[type] ?? type}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Catégorie</label>
            <select className={selectClass} value={form.categoryId} onChange={(e) => update("categoryId", e.target.value)}>
              <option value="">Aucune</option>
              {mainCategories.map((category) => [
                <option key={category.id} value={category.id}>{category.name}</option>,
                ...categories.filter((child) => child.parentId === category.id).map((child) => (
                  <option key={child.id} value={child.id}>&nbsp;&nbsp;↳ {child.name}</option>
                )),
              ])}
            </select>
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Unité *</label>
            <select className={selectClass} value={form.unit} onChange={(e) => update("unit", e.target.value)}>
              {(meta?.units ?? Object.keys(UNIT_LABELS)).map((unit) => <option key={unit} value={unit}>{UNIT_LABELS[unit] ?? unit}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Description</label>
          <textarea className={textareaClass} maxLength={3000} value={form.description} onChange={(e) => update("description", e.target.value)} />
        </div>
        <div className="grid gap-4 md:grid-cols-4">
          <Input label="Marque" value={form.brand} maxLength={80} onChange={(e) => update("brand", e.target.value)} />
          <Input label="Fabricant" value={form.manufacturer} maxLength={120} onChange={(e) => update("manufacturer", e.target.value)} />
          <Input label="Référence fabricant" value={form.manufacturerRef} maxLength={80} onChange={(e) => update("manufacturerRef", e.target.value)} />
          <Input label="Code-barres / QR" value={form.barcode} maxLength={64} onChange={(e) => update("barcode", e.target.value)} />
        </div>
      </Card>

      <Card className="space-y-4 p-6">
        <h2 className="text-lg font-semibold text-[#13234b]">Criticité et statut</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Criticité</label>
            <select className={selectClass} value={form.criticality} onChange={(e) => update("criticality", e.target.value)}>
              {Object.entries(CRITICALITY_META).map(([value, item]) => <option key={value} value={value}>{item.label} — {item.hint}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <Input label="Pourquoi cette criticité ?" value={form.criticalityReason} maxLength={500} onChange={(e) => update("criticalityReason", e.target.value)} helperText="Ex. pièce indispensable à la sécurité incendie" />
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Statut</label>
            <select className={selectClass} value={form.status} onChange={(e) => update("status", e.target.value)}>
              {Object.entries(STATUS_META).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
            </select>
          </div>
          <div className="flex flex-col justify-end gap-2 text-sm text-slate-700 md:col-span-2">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.isStocked} onChange={(e) => update("isStocked", e.target.checked)} />
              Article stocké (décocher = acheté à la demande)
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.isLotTracked} disabled={form.isSerialized} onChange={(e) => update("isLotTracked", e.target.checked)} />
              Suivi par lot et date de péremption
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.isSerialized} disabled={form.isLotTracked} onChange={(e) => update("isSerialized", e.target.checked)} />
              Suivi à l’unité par numéro de série {isTool ? "(recommandé pour un outil prêté)" : ""}
            </label>
          </div>
        </div>
      </Card>

      {form.isStocked && (
        <Card className="space-y-4 p-6">
          <h2 className="text-lg font-semibold text-[#13234b]">Stockage et réapprovisionnement</h2>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Emplacement principal</label>
            <select className={selectClass} value={form.defaultBinId} onChange={(e) => update("defaultBinId", e.target.value)}>
              <option value="">Non défini</option>
              {bins.map((bin) => <option key={bin.id} value={bin.id}>{bin.label}</option>)}
            </select>
            {bins.length === 0 && (
              <p className="mt-2 text-sm text-slate-500">
                Aucun emplacement : créez-en dans <Link className="underline" to="/stocks/warehouses">Magasins & emplacements</Link>.
              </p>
            )}
          </div>
          <div className="grid gap-4 md:grid-cols-5">
            <Input label="Stock minimum" inputMode="decimal" value={form.minQty} onChange={(e) => update("minQty", e.target.value)} />
            <Input label="Seuil de réappro." inputMode="decimal" value={form.reorderPoint} onChange={(e) => update("reorderPoint", e.target.value)} />
            <Input label="Stock maximum" inputMode="decimal" value={form.maxQty} onChange={(e) => update("maxQty", e.target.value)} />
            <Input label="Quantité de sécurité" inputMode="decimal" value={form.safetyQty} onChange={(e) => update("safetyQty", e.target.value)} />
            <Input label="Délai fournisseur (jours)" inputMode="numeric" value={form.leadTimeDays} onChange={(e) => update("leadTimeDays", e.target.value)} />
          </div>
        </Card>
      )}

      <Card className="space-y-4 p-6">
        <h2 className="text-lg font-semibold text-[#13234b]">Coût et notes</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {can("VIEW_COSTS") && (
            <Input label={`Prix d’achat indicatif (${form.currency || meta?.currency || "TND"})`} inputMode="decimal" value={form.unitCost} onChange={(e) => update("unitCost", e.target.value)} />
          )}
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Notes internes</label>
          <textarea className={textareaClass} maxLength={3000} value={form.notes} onChange={(e) => update("notes", e.target.value)} />
        </div>
        <p className="text-sm text-slate-500">Fournisseurs, compatibilité équipements, photo et documents se gèrent depuis la fiche, après l’enregistrement.</p>
      </Card>

      <div className="flex justify-end gap-3">
        <Button type="button" variant="secondary" onClick={() => navigate(itemId ? `/stocks/items/${itemId}` : "/stocks")}>Annuler</Button>
        <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : itemId ? "Enregistrer les modifications" : "Créer l’article"}</Button>
      </div>
    </form>
  );
};

export default StockItemFormPage;
