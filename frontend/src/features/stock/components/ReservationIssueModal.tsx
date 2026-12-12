import { useEffect, useState, type FormEvent } from "react";

import Button from "../../../shared/components/ui/Button";
import Input from "../../../shared/components/ui/Input";
import Modal from "../../services/components/Modal";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { Feedback } from "./Pills";
import { selectClass, textareaClass } from "../utils/formStyles";
import { UNIT_LABELS, formatQty, lotLabel, personName } from "../utils/labels";
import type { ItemStock, StockReservation } from "../types/stock.types";

interface Props {
  reservation: StockReservation;
  onClose: () => void;
  onDone: (message: string) => void;
}

/** Remise au technicien des pièces réservées pour un ticket. */
const ReservationIssueModal = ({ reservation, onClose, onDone }: Props) => {
  const [stock, setStock] = useState<ItemStock | null>(null);
  const [sourceId, setSourceId] = useState("");
  const [quantity, setQuantity] = useState(reservation.item.isSerialized ? "1" : String(reservation.outstanding));
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    stockApi
      .itemStock(reservation.item.id)
      .then(setStock)
      .catch((err) => setError(stockErrorMessage(err, "Impossible de charger le stock.")));
  }, [reservation.item.id]);

  const sources = (stock?.balances ?? []).filter((row) => row.status === "AVAILABLE" && !row.lot?.isExpired);
  const source = sources.find((row) => String(row.id) === sourceId);
  const unit = UNIT_LABELS[reservation.item.unit] ?? reservation.item.unit;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const qty = Number(quantity.replace(",", "."));
    if (!source) return setError("Choisissez l’emplacement où prendre les pièces.");
    if (!Number.isFinite(qty) || qty <= 0) return setError("Quantité positive attendue.");
    if (qty > reservation.outstanding) return setError(`Il reste ${formatQty(reservation.outstanding, reservation.item.unit)} à remettre.`);
    if (qty > Number(source.quantity)) return setError(`Il n’y a que ${formatQty(source.quantity, reservation.item.unit)} sur cette ligne.`);
    setSaving(true);
    setError("");
    try {
      await stockApi.move("issue", {
        itemId: reservation.item.id,
        binId: source.bin.id,
        lotId: source.lot?.id ?? null,
        quantity: qty,
        reason: "WORK_ORDER",
        reservationId: reservation.id,
        notes: notes.trim() || null,
      });
      onDone(`${formatQty(qty, reservation.item.unit)} remis pour le ticket ${reservation.ticket.ticketNumber}.`);
    } catch (err) {
      setError(stockErrorMessage(err, "Remise impossible."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Remettre — ${reservation.item.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Feedback message={{ type: "error", text: error }} />}
        <p className="text-sm text-slate-600">
          Ticket {reservation.ticket.ticketNumber} · reste à remettre :{" "}
          <strong>{formatQty(reservation.outstanding, reservation.item.unit)}</strong>
          {reservation.requestedBy ? ` · pour ${personName(reservation.requestedBy)}` : ""}
        </p>
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Prendre dans *</label>
          <select className={selectClass} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
            <option value="">Choisir…</option>
            {sources.map((row) => (
              <option key={row.id} value={row.id}>
                {`${row.bin.label}${row.lot ? ` · ${lotLabel(row.lot)}` : ""} · ${formatQty(row.quantity, reservation.item.unit)}`}
              </option>
            ))}
          </select>
          {stock && sources.length === 0 && (
            <p className="mt-2 text-sm text-slate-500">Aucun stock disponible : réceptionnez ou transférez d’abord.</p>
          )}
        </div>
        <Input
          label={`Quantité remise * (${unit})`}
          inputMode="decimal"
          value={quantity}
          disabled={reservation.item.isSerialized}
          onChange={(e) => setQuantity(e.target.value)}
        />
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Commentaire</label>
          <textarea className={textareaClass} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Remettre"}</Button>
        </div>
      </form>
    </Modal>
  );
};

export default ReservationIssueModal;
