import { useEffect, useState, type FormEvent } from "react";

import Button from "../../../shared/components/ui/Button";
import Input from "../../../shared/components/ui/Input";
import Modal from "../../services/components/Modal";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { Feedback } from "./Pills";
import { selectClass, textareaClass } from "../utils/formStyles";
import { UNIT_LABELS, formatQty, isoDay, lotLabel, personName } from "../utils/labels";
import type { Borrower, ItemStock, ToolChoice } from "../types/stock.types";

interface Props {
  tools: ToolChoice[];
  initialItemId?: number;
  onClose: () => void;
  onDone: (message: string) => void;
}

/** Prêter un outil à un technicien (le serveur bloque les outils non conformes ou échus). */
const LendToolModal = ({ tools, initialItemId, onClose, onDone }: Props) => {
  const [itemId, setItemId] = useState(initialItemId ? String(initialItemId) : "");
  const [stock, setStock] = useState<ItemStock | null>(null);
  const [borrowers, setBorrowers] = useState<Borrower[]>([]);
  const [form, setForm] = useState({ sourceId: "", quantity: "1", borrowerId: "", dueAt: isoDay(7), ticketNumber: "", notes: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    stockApi.listBorrowers().then(setBorrowers).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!itemId) return;
    stockApi
      .itemStock(Number(itemId))
      .then(setStock)
      .catch((err) => setError(stockErrorMessage(err, "Impossible de charger le stock de l’outil.")));
  }, [itemId]);

  const tool = tools.find((candidate) => String(candidate.id) === itemId);
  const sources = (stock?.balances ?? []).filter((row) => row.status === "AVAILABLE");
  const source = sources.find((row) => String(row.id) === form.sourceId);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const quantity = Number(form.quantity.replace(",", "."));
    if (!tool) return setError("Choisissez l’outil.");
    if (!source) return setError("Choisissez l’emplacement où il est rangé.");
    if (!Number.isFinite(quantity) || quantity <= 0) return setError("Quantité positive attendue.");
    if (quantity > Number(source.quantity)) return setError(`Il n’y a que ${formatQty(source.quantity, tool.unit)} sur cette ligne.`);
    if (!form.borrowerId) return setError("Choisissez le technicien.");
    if (!form.dueAt) return setError("Indiquez la date de retour prévue.");
    setSaving(true);
    setError("");
    try {
      await stockApi.lendTool({
        itemId: tool.id,
        binId: source.bin.id,
        lotId: source.lot?.id ?? null,
        quantity,
        borrowerId: Number(form.borrowerId),
        dueAt: form.dueAt,
        ticketNumber: form.ticketNumber.trim() || null,
        notes: form.notes.trim() || null,
      });
      onDone(`${tool.name} prêté jusqu’au ${new Date(`${form.dueAt}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })}.`);
    } catch (err) {
      setError(stockErrorMessage(err, "Prêt impossible."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Prêter un outil" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Feedback message={{ type: "error", text: error }} />}
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Outil *</label>
          <select
            className={selectClass}
            value={itemId}
            disabled={Boolean(initialItemId)}
            onChange={(e) => {
              setItemId(e.target.value);
              setStock(null);
              set("sourceId", "");
            }}
          >
            <option value="">Choisir…</option>
            {tools.map((candidate) => <option key={candidate.id} value={candidate.id}>{`${candidate.name} (${candidate.sku})`}</option>)}
          </select>
        </div>
        {tool && (
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">{tool.isSerialized ? "Unité (n° de série) *" : "Prendre dans *"}</label>
            <select className={selectClass} value={form.sourceId} onChange={(e) => set("sourceId", e.target.value)}>
              <option value="">Choisir…</option>
              {sources.map((row) => (
                <option key={row.id} value={row.id}>
                  {`${row.bin.label}${row.lot ? ` · ${lotLabel(row.lot)}` : ""} · ${formatQty(row.quantity, tool.unit)}`}
                </option>
              ))}
            </select>
            {stock && sources.length === 0 && <p className="mt-2 text-sm text-slate-500">Aucune unité disponible au magasin.</p>}
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label={`Quantité * (${tool ? UNIT_LABELS[tool.unit] ?? tool.unit : "unité"})`}
            inputMode="decimal"
            value={form.quantity}
            disabled={tool?.isSerialized}
            onChange={(e) => set("quantity", e.target.value)}
          />
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Technicien *</label>
            <select className={selectClass} value={form.borrowerId} onChange={(e) => set("borrowerId", e.target.value)}>
              <option value="">Choisir…</option>
              {borrowers.map((borrower) => <option key={borrower.id} value={borrower.id}>{personName(borrower)}</option>)}
            </select>
          </div>
          <Input label="Retour prévu le *" type="date" value={form.dueAt} onChange={(e) => set("dueAt", e.target.value)} />
        </div>
        <Input label="N° de ticket (facultatif)" placeholder="Ex. TKT-000042" maxLength={40} value={form.ticketNumber} onChange={(e) => set("ticketNumber", e.target.value)} />
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Commentaire</label>
          <textarea className={textareaClass} maxLength={1000} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Prêter"}</Button>
        </div>
      </form>
    </Modal>
  );
};

export default LendToolModal;
