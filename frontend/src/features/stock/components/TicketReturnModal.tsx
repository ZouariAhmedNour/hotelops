import { useEffect, useMemo, useState, type FormEvent } from "react";

import Button from "../../../shared/components/ui/Button";
import Input from "../../../shared/components/ui/Input";
import Modal from "../../services/components/Modal";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { Feedback } from "./Pills";
import { selectClass, textareaClass } from "../utils/formStyles";
import { UNIT_LABELS, formatQty, lotLabel } from "../utils/labels";
import type { ItemLot, StockItemDetail, TicketConsumption, Warehouse } from "../types/stock.types";

interface Props {
  ticketNumber: string;
  line: TicketConsumption;
  reservationId: number | null;
  onClose: () => void;
  onDone: (message: string) => void;
}

/** Retour au magasin des pièces remises pour un ticket et non utilisées. */
const TicketReturnModal = ({ ticketNumber, line, reservationId, onClose, onDone }: Props) => {
  const [item, setItem] = useState<StockItemDetail | null>(null);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [lots, setLots] = useState<ItemLot[]>([]);
  const [form, setForm] = useState({ binId: "", lotId: "", quantity: "", condition: "GOOD", notes: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    Promise.all([stockApi.getItem(line.item.id), stockApi.listWarehouses()])
      .then(([detail, list]) => {
        setItem(detail);
        setWarehouses(list);
        if (detail.defaultBinId) setForm((current) => ({ ...current, binId: String(detail.defaultBinId) }));
        if (detail.isLotTracked || detail.isSerialized) stockApi.itemLots(detail.id).then(setLots).catch(() => undefined);
      })
      .catch((err) => setError(stockErrorMessage(err, "Chargement impossible.")));
  }, [line.item.id]);

  const bins = useMemo(
    () => warehouses.filter((w) => w.isActive).flatMap((w) => w.bins.filter((b) => b.isActive).map((b) => ({ id: b.id, label: b.label }))),
    [warehouses],
  );
  const tracked = Boolean(item && (item.isLotTracked || item.isSerialized));
  const unit = UNIT_LABELS[line.item.unit] ?? line.item.unit;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const quantity = Number(form.quantity.replace(",", "."));
    if (!form.binId) return setError("Choisissez l’emplacement de retour.");
    if (tracked && !form.lotId) return setError("Choisissez le lot ou le numéro de série.");
    if (!Number.isFinite(quantity) || quantity <= 0) return setError("Quantité positive attendue.");
    if (quantity > line.net) return setError(`Seulement ${formatQty(line.net, line.item.unit)} ont été consommés sur ce ticket.`);
    setSaving(true);
    setError("");
    try {
      await stockApi.move("return", {
        itemId: line.item.id,
        binId: Number(form.binId),
        lotId: form.lotId ? Number(form.lotId) : null,
        quantity,
        condition: form.condition,
        ticketNumber,
        reservationId,
        notes: form.notes.trim() || null,
      });
      onDone(`${formatQty(quantity, line.item.unit)} retourné(s) au magasin.`);
    } catch (err) {
      setError(stockErrorMessage(err, "Retour impossible."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Retour — ${line.item.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Feedback message={{ type: "error", text: error }} />}
        <p className="text-sm text-slate-600">
          Ticket {ticketNumber} · consommé à ce jour : <strong>{formatQty(line.net, line.item.unit)}</strong>
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Emplacement de retour *</label>
            <select className={selectClass} value={form.binId} onChange={(e) => set("binId", e.target.value)}>
              <option value="">Choisir…</option>
              {bins.map((bin) => <option key={bin.id} value={bin.id}>{bin.label}</option>)}
            </select>
          </div>
          {tracked && (
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Lot / n° de série *</label>
              <select className={selectClass} value={form.lotId} onChange={(e) => set("lotId", e.target.value)}>
                <option value="">Choisir…</option>
                {lots.map((lot) => <option key={lot.id} value={lot.id}>{lotLabel(lot)}</option>)}
              </select>
            </div>
          )}
          <Input label={`Quantité retournée * (${unit})`} inputMode="decimal" value={form.quantity} onChange={(e) => set("quantity", e.target.value)} />
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">État *</label>
            <select className={selectClass} value={form.condition} onChange={(e) => set("condition", e.target.value)}>
              <option value="GOOD">Bon état → stock disponible</option>
              <option value="DEFECTIVE">Défectueuse ou douteuse → quarantaine</option>
            </select>
          </div>
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Commentaire</label>
          <textarea className={textareaClass} maxLength={1000} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Valider le retour"}</Button>
        </div>
      </form>
    </Modal>
  );
};

export default TicketReturnModal;
