import { useCallback, useEffect, useState, type FormEvent } from "react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import LendToolModal from "./LendToolModal";
import ReturnToolModal from "./ReturnToolModal";
import { Feedback } from "./Pills";
import { selectClass } from "../utils/formStyles";
import {
  INSPECTION_STATE_META,
  INSPECTION_TYPE_LABELS,
  formatQty,
  frDay,
  isoDay,
  lotLabel,
  personName,
} from "../utils/labels";
import type { ItemLot, StockCapability, StockItemDetail, ToolInspection, ToolLoan } from "../types/stock.types";

interface Props {
  item: StockItemDetail;
  can: (capability: StockCapability) => boolean;
  onMessage: (message: { type: "ok" | "error"; text: string }) => void;
}

const EMPTY_FORM = { lotId: "", type: "CALIBRATION", performedAt: isoDay(0), result: "PASS", nextDueAt: isoDay(365), provider: "", certificateRef: "", notes: "" };

/** Fiche d'un outil : prêts en cours, historique des contrôles, nouveau contrôle. */
const ItemToolCard = ({ item, can, onMessage }: Props) => {
  const [loans, setLoans] = useState<ToolLoan[]>([]);
  const [inspections, setInspections] = useState<ToolInspection[]>([]);
  const [lots, setLots] = useState<ItemLot[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [lending, setLending] = useState(false);
  const [returning, setReturning] = useState<ToolLoan | null>(null);
  const set = (key: keyof typeof EMPTY_FORM, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const load = useCallback(async () => {
    try {
      const [loanPage, history] = await Promise.all([
        stockApi.listLoans({ itemId: item.id, status: "OUT", limit: 50 }),
        stockApi.listInspections(item.id),
      ]);
      setLoans(loanPage.items);
      setInspections(history);
    } catch (err) {
      onMessage({ type: "error", text: stockErrorMessage(err, "Impossible de charger l’outillage.") });
    }
  }, [item.id, onMessage]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (item.isSerialized) stockApi.itemLots(item.id).then(setLots).catch(() => undefined);
  }, [item.id, item.isSerialized]);

  const done = (text: string) => {
    setLending(false);
    setReturning(null);
    onMessage({ type: "ok", text });
    void load();
  };

  const submitInspection = async (event: FormEvent) => {
    event.preventDefault();
    if (item.isSerialized && !form.lotId) return setFormError("Choisissez le numéro de série contrôlé.");
    if (!form.performedAt) return setFormError("Indiquez la date du contrôle.");
    setSaving(true);
    setFormError("");
    try {
      setInspections(
        await stockApi.createInspection(item.id, {
          lotId: form.lotId ? Number(form.lotId) : null,
          type: form.type,
          performedAt: form.performedAt,
          result: form.result === "FAIL" ? "FAIL" : "PASS",
          nextDueAt: form.nextDueAt || null,
          provider: form.provider.trim() || null,
          certificateRef: form.certificateRef.trim() || null,
          notes: form.notes.trim() || null,
        }),
      );
      setForm(EMPTY_FORM);
      onMessage({
        type: "ok",
        text: form.result === "FAIL" ? "Contrôle non conforme enregistré : l’outil ne peut plus être prêté." : "Contrôle enregistré.",
      });
    } catch (err) {
      setFormError(stockErrorMessage(err, "Enregistrement impossible."));
    } finally {
      setSaving(false);
    }
  };

  const archived = Boolean(item.archivedAt);

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-[#13234b]">Outillage</h2>
        {can("ISSUE_STOCK") && !archived && (
          <Button className="px-3 py-1.5 text-xs" onClick={() => setLending(true)}>Prêter</Button>
        )}
      </div>

      <h3 className="mt-4 text-sm font-semibold text-slate-700">Prêts en cours</h3>
      {loans.length === 0 ? (
        <p className="mt-2 text-sm text-slate-400">Aucun prêt en cours.</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100">
          {loans.map((loan) => (
            <li key={loan.id} className="flex items-start justify-between gap-3 py-2 text-sm">
              <div>
                <p className="font-medium text-slate-800">
                  {personName(loan.borrower)} · {formatQty(loan.quantity, loan.item.unit)}
                  {loan.lot ? ` · ${lotLabel(loan.lot)}` : ""}
                </p>
                <p className={`text-xs ${loan.isOverdue ? "font-semibold text-red-700" : "text-slate-500"}`}>
                  Retour prévu le {frDay(loan.dueAt)}
                  {loan.isOverdue ? ` · ${loan.daysLate} jour(s) de retard` : ""}
                  {loan.ticket ? ` · ticket ${loan.ticket.ticketNumber}` : ""}
                </p>
              </div>
              {can("ISSUE_STOCK") && (
                <button type="button" className="text-xs font-semibold text-[#13234b] hover:underline" onClick={() => setReturning(loan)}>
                  Rendre
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-6 text-sm font-semibold text-slate-700">Contrôles et étalonnages</h3>
      {inspections.length === 0 ? (
        <p className="mt-2 text-sm text-slate-400">Aucun contrôle enregistré.</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100">
          {inspections.map((inspection) => {
            const meta = INSPECTION_STATE_META[inspection.state] ?? INSPECTION_STATE_META.NONE;
            return (
              <li key={inspection.id} className="py-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-800">{INSPECTION_TYPE_LABELS[inspection.type] ?? inspection.type}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${inspection.result === "PASS" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"}`}>
                    {inspection.result === "PASS" ? "Conforme" : "Non conforme"}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${meta.className}`}>{meta.label}</span>
                </div>
                <p className="text-xs text-slate-500">
                  Le {frDay(inspection.performedAt)}
                  {inspection.lot ? ` · ${lotLabel(inspection.lot)}` : ""}
                  {inspection.nextDueAt ? ` · prochain le ${frDay(inspection.nextDueAt)}` : ""}
                  {inspection.provider ? ` · ${inspection.provider}` : ""}
                  {inspection.certificateRef ? ` · certificat ${inspection.certificateRef}` : ""}
                  {` · saisi par ${personName(inspection.performedBy)}`}
                </p>
                {inspection.notes && <p className="text-xs italic text-slate-500">« {inspection.notes} »</p>}
              </li>
            );
          })}
        </ul>
      )}

      {can("MANAGE_ITEMS") && !archived && (
        <form onSubmit={submitInspection} className="mt-4 space-y-3 rounded-2xl bg-slate-50 p-4">
          <p className="text-sm font-semibold text-slate-700">Enregistrer un contrôle</p>
          {formError && <Feedback message={{ type: "error", text: formError }} />}
          <div className="grid gap-3 md:grid-cols-2">
            {item.isSerialized && (
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">N° de série *</label>
                <select className={selectClass} value={form.lotId} onChange={(e) => set("lotId", e.target.value)}>
                  <option value="">Choisir…</option>
                  {lots.map((lot) => <option key={lot.id} value={lot.id}>{lotLabel(lot)}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Type *</label>
              <select className={selectClass} value={form.type} onChange={(e) => set("type", e.target.value)}>
                {Object.entries(INSPECTION_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Résultat *</label>
              <select className={selectClass} value={form.result} onChange={(e) => set("result", e.target.value)}>
                <option value="PASS">Conforme</option>
                <option value="FAIL">Non conforme (bloque les prêts)</option>
              </select>
            </div>
            <Input label="Date du contrôle *" type="date" value={form.performedAt} onChange={(e) => set("performedAt", e.target.value)} />
            <Input label="Prochaine échéance" type="date" value={form.nextDueAt} onChange={(e) => set("nextDueAt", e.target.value)} />
            <Input label="Organisme / prestataire" maxLength={120} value={form.provider} onChange={(e) => set("provider", e.target.value)} />
            <Input label="N° de certificat" maxLength={80} value={form.certificateRef} onChange={(e) => set("certificateRef", e.target.value)} />
          </div>
          <Input label="Remarques" maxLength={1000} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer le contrôle"}</Button>
          </div>
        </form>
      )}

      {lending && (
        <LendToolModal
          tools={[{ id: item.id, sku: item.sku, name: item.name, unit: item.unit, isSerialized: item.isSerialized }]}
          initialItemId={item.id}
          onClose={() => setLending(false)}
          onDone={done}
        />
      )}
      {returning && <ReturnToolModal loan={returning} onClose={() => setReturning(null)} onDone={done} />}
    </Card>
  );
};

export default ItemToolCard;
