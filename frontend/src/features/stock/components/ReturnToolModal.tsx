import { useEffect, useMemo, useState, type FormEvent } from "react";

import Button from "../../../shared/components/ui/Button";
import Modal from "../../services/components/Modal";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { Feedback } from "./Pills";
import { selectClass, textareaClass } from "../utils/formStyles";
import { formatQty, frDay, lotLabel, personName } from "../utils/labels";
import type { ToolLoan, Warehouse } from "../types/stock.types";

interface Props {
  loan: ToolLoan;
  onClose: () => void;
  onDone: (message: string) => void;
}

/** Retour d'un outil prêté : bon état → disponible, abîmé → quarantaine. */
const ReturnToolModal = ({ loan, onClose, onDone }: Props) => {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [form, setForm] = useState({ binId: String(loan.fromBin.id), condition: "GOOD", notes: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    stockApi.listWarehouses().then(setWarehouses).catch(() => undefined);
  }, []);

  const bins = useMemo(
    () => warehouses.filter((w) => w.isActive).flatMap((w) => w.bins.filter((b) => b.isActive).map((b) => ({ id: b.id, label: b.label }))),
    [warehouses],
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.binId) return setError("Choisissez l’emplacement de rangement.");
    if (form.condition === "DAMAGED" && form.notes.trim().length < 3) return setError("Décrivez le problème constaté.");
    setSaving(true);
    setError("");
    try {
      await stockApi.returnTool(loan.id, {
        binId: Number(form.binId),
        condition: form.condition === "GOOD" ? "GOOD" : "DAMAGED",
        notes: form.notes.trim() || null,
      });
      onDone(form.condition === "GOOD" ? `${loan.item.name} rendu.` : `${loan.item.name} rendu abîmé : placé en quarantaine.`);
    } catch (err) {
      setError(stockErrorMessage(err, "Retour impossible."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Retour — ${loan.item.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Feedback message={{ type: "error", text: error }} />}
        <p className="text-sm text-slate-600">
          {formatQty(loan.quantity, loan.item.unit)}
          {loan.lot ? ` · ${lotLabel(loan.lot)}` : ""} · prêté à {personName(loan.borrower)} · retour prévu le {frDay(loan.dueAt)}
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Ranger dans *</label>
            <select className={selectClass} value={form.binId} onChange={(e) => setForm({ ...form, binId: e.target.value })}>
              <option value="">Choisir…</option>
              {bins.map((bin) => <option key={bin.id} value={bin.id}>{bin.label}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">État *</label>
            <select className={selectClass} value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
              <option value="GOOD">Bon état → disponible</option>
              <option value="DAMAGED">Abîmé ou douteux → quarantaine</option>
            </select>
          </div>
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Commentaire{form.condition === "DAMAGED" ? " *" : ""}</label>
          <textarea className={textareaClass} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Valider le retour"}</Button>
        </div>
      </form>
    </Modal>
  );
};

export default ReturnToolModal;
