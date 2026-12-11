import { useEffect, useMemo, useState, type FormEvent } from "react";

import Button from "../../../shared/components/ui/Button";
import Input from "../../../shared/components/ui/Input";
import Modal from "../../services/components/Modal";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { Feedback } from "./Pills";
import { MODAL_TITLES, type ModalKind } from "../utils/movementUi";
import { selectClass, textareaClass } from "../utils/formStyles";
import { BALANCE_STATUS_LABELS, REASON_LABELS, UNIT_LABELS, formatQty, lotLabel } from "../utils/labels";
import type { ItemLot, ItemStock, StockItemDetail, StockMeta, Supplier, Warehouse } from "../types/stock.types";

interface Props {
  kind: ModalKind;
  item: StockItemDetail;
  stock: ItemStock;
  meta: StockMeta | null;
  canSeeCosts: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}

const parseNumber = (value: string): number => (value.trim() === "" ? NaN : Number(value.replace(",", ".")));

/** Formulaire unique pour tous les mouvements d'un article. Le serveur revérifie tout. */
const MovementModal = ({ kind, item, stock, meta, canSeeCosts, onClose, onDone }: Props) => {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [lots, setLots] = useState<ItemLot[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const tracked = item.isLotTracked || item.isSerialized;
  const [form, setForm] = useState({
    sourceId: "",
    binId: item.defaultBinId ? String(item.defaultBinId) : "",
    toBinId: "",
    lotId: "",
    quantity: item.isSerialized && kind !== "receive" ? "1" : "",
    countedQty: "",
    reason: "",
    condition: "GOOD",
    ticketNumber: "",
    notes: "",
    lotNumber: "",
    expiresAt: "",
    serials: "",
    unitCost: "",
    supplierId: item.suppliers.find((link) => link.isPreferred)?.supplier.id.toString() ?? "",
    reference: "",
    adjustTarget: "existing",
  });
  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    stockApi.listWarehouses().then(setWarehouses).catch(() => undefined);
    if (tracked && (kind === "return" || kind === "adjust")) stockApi.itemLots(item.id).then(setLots).catch(() => undefined);
    if (kind === "receive") stockApi.listSuppliers().then(setSuppliers).catch(() => undefined);
  }, [kind, item.id, tracked]);

  const bins = useMemo(
    () => warehouses.filter((w) => w.isActive).flatMap((w) => w.bins.filter((b) => b.isActive).map((b) => ({ id: b.id, label: b.label }))),
    [warehouses],
  );

  // Lignes de stock proposées comme « source » selon le mouvement.
  const sources = stock.balances.filter((row) => {
    if (kind === "issue") return row.status === "AVAILABLE" && !row.lot?.isExpired;
    if (kind === "quarantine") return row.status === "AVAILABLE";
    if (kind === "release") return row.status === "QUARANTINE" && !row.lot?.isExpired;
    return kind === "transfer" || kind === "scrap" || kind === "adjust";
  });
  const source = sources.find((row) => String(row.id) === form.sourceId);
  const needsSource = ["issue", "transfer", "quarantine", "release", "scrap"].includes(kind) || (kind === "adjust" && form.adjustTarget === "existing");
  const reasons =
    kind === "issue" ? meta?.issueReasons
      : kind === "adjust" ? meta?.adjustmentReasons
      : kind === "scrap" ? meta?.scrapReasons
      : kind === "quarantine" ? meta?.quarantineReasons
      : undefined;
  const notesRequired = kind === "adjust" || kind === "scrap" || kind === "release";
  const unit = UNIT_LABELS[item.unit] ?? item.unit;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const quantity = parseNumber(form.quantity);
    if (kind !== "adjust" && (!Number.isFinite(quantity) || quantity <= 0)) return setError("Quantité positive attendue.");
    if (needsSource && !source) return setError("Choisissez la ligne de stock concernée.");
    if (source && kind !== "adjust" && quantity > Number(source.quantity)) {
      return setError(`Il n’y a que ${formatQty(source.quantity, item.unit)} sur cette ligne.`);
    }
    if (reasons && !form.reason) return setError("Choisissez un motif.");
    if (kind === "issue" && form.reason === "WORK_ORDER" && !form.ticketNumber.trim()) return setError("Indiquez le numéro du ticket.");
    if (notesRequired && form.notes.trim().length < 3) return setError("Un commentaire d’au moins 3 caractères est obligatoire.");

    const notes = form.notes.trim() || null;
    const fromSource = source ? { binId: source.bin.id, lotId: source.lot?.id ?? null } : {};
    setSaving(true);
    try {
      if (kind === "receive") {
        if (!form.binId) throw new Error("Choisissez l’emplacement de rangement.");
        const serialNumbers = item.isSerialized ? form.serials.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean) : undefined;
        const unitCost = form.unitCost.trim() ? parseNumber(form.unitCost) : null;
        if (unitCost !== null && (!Number.isFinite(unitCost) || unitCost < 0)) throw new Error("Prix unitaire invalide.");
        await stockApi.receive({
          supplierId: form.supplierId ? Number(form.supplierId) : null,
          reference: form.reference.trim() || null,
          notes,
          lines: [{
            itemId: item.id,
            binId: Number(form.binId),
            quantity,
            lotNumber: item.isLotTracked ? form.lotNumber.trim() || null : null,
            expiresAt: tracked && form.expiresAt ? form.expiresAt : null,
            ...(serialNumbers ? { serialNumbers } : {}),
            ...(canSeeCosts ? { unitCost } : {}),
          }],
        });
        onDone("Réception enregistrée.");
        return;
      }

      let payload: Record<string, unknown>;
      switch (kind) {
        case "issue":
          payload = { itemId: item.id, ...fromSource, quantity, reason: form.reason, ticketNumber: form.ticketNumber.trim() || null, notes };
          break;
        case "return":
          if (!form.binId) throw new Error("Choisissez l’emplacement de retour.");
          if (tracked && !form.lotId) throw new Error(`Choisissez le ${item.isSerialized ? "numéro de série" : "lot"}.`);
          payload = { itemId: item.id, binId: Number(form.binId), lotId: form.lotId ? Number(form.lotId) : null, quantity, condition: form.condition, ticketNumber: form.ticketNumber.trim() || null, notes };
          break;
        case "transfer":
          if (!form.toBinId) throw new Error("Choisissez l’emplacement d’arrivée.");
          payload = { itemId: item.id, lotId: source?.lot?.id ?? null, fromBinId: source?.bin.id, toBinId: Number(form.toBinId), status: source?.status, quantity, notes };
          break;
        case "quarantine":
          payload = { itemId: item.id, ...fromSource, quantity, reason: form.reason, notes };
          break;
        case "release":
          payload = { itemId: item.id, ...fromSource, quantity, notes };
          break;
        case "scrap":
          payload = { itemId: item.id, ...fromSource, status: source?.status, quantity, reason: form.reason, notes };
          break;
        case "adjust": {
          const countedQty = parseNumber(form.countedQty);
          if (!Number.isFinite(countedQty) || countedQty < 0) throw new Error("Quantité comptée invalide (0 ou plus).");
          if (form.adjustTarget === "existing") {
            payload = { itemId: item.id, ...fromSource, status: source?.status, countedQty, reason: form.reason, notes };
          } else {
            if (!form.binId) throw new Error("Choisissez l’emplacement compté.");
            if (tracked && !form.lotId) throw new Error("Choisissez le lot compté.");
            payload = { itemId: item.id, binId: Number(form.binId), lotId: form.lotId ? Number(form.lotId) : null, status: "AVAILABLE", countedQty, reason: form.reason, notes };
          }
          break;
        }
        default:
          return;
      }
      await stockApi.move(kind, payload);
      onDone(`${MODAL_TITLES[kind]} : enregistré.`);
    } catch (err) {
      setError(err instanceof Error && !("response" in err) ? err.message : stockErrorMessage(err, "Enregistrement impossible."));
    } finally {
      setSaving(false);
    }
  };

  const reasonSelect = reasons && (
    <div>
      <label className="mb-2 block text-sm font-medium text-slate-700">Motif *</label>
      <select className={selectClass} value={form.reason} onChange={(e) => set("reason", e.target.value)}>
        <option value="">Choisir…</option>
        {reasons.map((reason) => <option key={reason} value={reason}>{REASON_LABELS[reason] ?? reason}</option>)}
      </select>
    </div>
  );

  const binSelect = (key: "binId" | "toBinId", label: string, exclude?: number) => (
    <div>
      <label className="mb-2 block text-sm font-medium text-slate-700">{label}</label>
      <select className={selectClass} value={form[key]} onChange={(e) => set(key, e.target.value)}>
        <option value="">Choisir…</option>
        {bins.filter((bin) => bin.id !== exclude).map((bin) => <option key={bin.id} value={bin.id}>{bin.label}</option>)}
      </select>
    </div>
  );

  const lotSelect = tracked && (
    <div>
      <label className="mb-2 block text-sm font-medium text-slate-700">{item.isSerialized ? "Numéro de série *" : "Lot *"}</label>
      <select className={selectClass} value={form.lotId} onChange={(e) => set("lotId", e.target.value)}>
        <option value="">Choisir…</option>
        {lots
          .filter((lot) => (kind === "return" && item.isSerialized ? lot.inStock === 0 : true))
          .map((lot) => <option key={lot.id} value={lot.id}>{lotLabel(lot)}{lot.isExpired ? " (périmé)" : ""}</option>)}
      </select>
      {kind === "return" && lots.length === 0 && <p className="mt-2 text-xs text-slate-500">Aucun lot connu : utilisez une réception.</p>}
    </div>
  );

  return (
    <Modal title={`${MODAL_TITLES[kind]} — ${item.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Feedback message={{ type: "error", text: error }} />}

        {kind === "adjust" && (
          <div className="flex gap-4 text-sm text-slate-700">
            <label className="flex items-center gap-2"><input type="radio" checked={form.adjustTarget === "existing"} onChange={() => set("adjustTarget", "existing")} /> Ligne de stock existante</label>
            <label className="flex items-center gap-2"><input type="radio" checked={form.adjustTarget === "new"} onChange={() => set("adjustTarget", "new")} /> Stock trouvé ailleurs</label>
          </div>
        )}

        {needsSource && (
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Ligne de stock *</label>
            <select className={selectClass} value={form.sourceId} onChange={(e) => set("sourceId", e.target.value)}>
              <option value="">Choisir…</option>
              {sources.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.bin.label} · {row.lot ? `${lotLabel(row.lot)} · ` : ""}{BALANCE_STATUS_LABELS[row.status]} · {formatQty(row.quantity, item.unit)}
                </option>
              ))}
            </select>
            {sources.length === 0 && <p className="mt-2 text-sm text-slate-500">Aucune ligne de stock ne permet ce mouvement.</p>}
          </div>
        )}

        {kind === "receive" && (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              {binSelect("binId", "Emplacement de rangement *")}
              <Input label={`Quantité reçue * (${unit})`} inputMode="decimal" value={form.quantity} onChange={(e) => set("quantity", e.target.value)} />
            </div>
            {item.isLotTracked && (
              <div className="grid gap-4 md:grid-cols-2">
                <Input label="Numéro de lot *" maxLength={60} value={form.lotNumber} onChange={(e) => set("lotNumber", e.target.value)} />
                <Input label="Date de péremption" type="date" value={form.expiresAt} onChange={(e) => set("expiresAt", e.target.value)} />
              </div>
            )}
            {item.isSerialized && (
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Numéros de série * (un par ligne, autant que la quantité)</label>
                <textarea className={textareaClass} value={form.serials} onChange={(e) => set("serials", e.target.value)} />
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Fournisseur</label>
                <select className={selectClass} value={form.supplierId} onChange={(e) => set("supplierId", e.target.value)}>
                  <option value="">Non précisé</option>
                  {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
                </select>
              </div>
              <Input label="N° de bon de livraison" maxLength={60} value={form.reference} onChange={(e) => set("reference", e.target.value)} />
              {canSeeCosts && <Input label={`Prix unitaire (${item.currency})`} inputMode="decimal" value={form.unitCost} onChange={(e) => set("unitCost", e.target.value)} />}
            </div>
          </>
        )}

        {kind === "return" && (
          <div className="grid gap-4 md:grid-cols-2">
            {binSelect("binId", "Emplacement de retour *")}
            {lotSelect}
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">État de la pièce *</label>
              <select className={selectClass} value={form.condition} onChange={(e) => set("condition", e.target.value)}>
                <option value="GOOD">Bon état → stock disponible</option>
                <option value="DEFECTIVE">Défectueuse ou douteuse → quarantaine</option>
              </select>
            </div>
          </div>
        )}

        {kind === "adjust" && form.adjustTarget === "new" && (
          <div className="grid gap-4 md:grid-cols-2">
            {binSelect("binId", "Emplacement compté *")}
            {lotSelect}
          </div>
        )}

        {kind === "transfer" && binSelect("toBinId", "Emplacement d’arrivée *", source?.bin.id)}

        {kind === "adjust" ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
              Stock enregistré : <strong>{form.adjustTarget === "existing" ? formatQty(source?.quantity ?? null, item.unit) : "0"}</strong>
            </div>
            <Input label={`Quantité réellement comptée * (${unit})`} inputMode="decimal" value={form.countedQty} onChange={(e) => set("countedQty", e.target.value)} />
          </div>
        ) : kind !== "receive" && kind !== "return" ? (
          <Input
            label={`Quantité * (${unit})`}
            inputMode="decimal"
            value={form.quantity}
            disabled={item.isSerialized}
            onChange={(e) => set("quantity", e.target.value)}
            helperText={source ? `Maximum : ${formatQty(source.quantity, item.unit)}` : undefined}
          />
        ) : kind === "return" ? (
          <Input label={`Quantité retournée * (${unit})`} inputMode="decimal" value={form.quantity} disabled={item.isSerialized} onChange={(e) => set("quantity", e.target.value)} />
        ) : null}

        {reasonSelect}

        {(kind === "issue" || kind === "return") && (
          <Input
            label={`N° de ticket${kind === "issue" && form.reason === "WORK_ORDER" ? " *" : ""}`}
            maxLength={40}
            placeholder="Ex. TKT-000042"
            value={form.ticketNumber}
            onChange={(e) => set("ticketNumber", e.target.value)}
          />
        )}

        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Commentaire{notesRequired ? " *" : ""}</label>
          <textarea className={textareaClass} maxLength={1000} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>

        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" variant={kind === "scrap" ? "danger" : "primary"} disabled={saving}>{saving ? "Enregistrement…" : "Valider"}</Button>
        </div>
      </form>
    </Modal>
  );
};

export default MovementModal;