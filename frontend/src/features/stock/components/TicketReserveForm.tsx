import { useEffect, useState, type FormEvent } from "react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";
import { assetApi } from "../../assets/api/assetApi";
import type { MaintenanceAsset } from "../../assets/types/asset.types";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { Feedback } from "./Pills";
import { selectClass } from "../utils/formStyles";
import { UNIT_LABELS, formatQty } from "../utils/labels";
import type { PickedItem, StockEquivalent, StockItemSummary } from "../types/stock.types";

interface Props {
  ticketId: number;
  onDone: (message: string) => void;
}

/** Réserver une pièce pour le ticket ; propose les équivalents si le stock manque. */
const TicketReserveForm = ({ ticketId, onDone }: Props) => {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<StockItemSummary[]>([]);
  const [item, setItem] = useState<PickedItem | null>(null);
  const [assets, setAssets] = useState<MaintenanceAsset[]>([]);
  const [form, setForm] = useState({ quantity: "", assetId: "", neededBy: "", notes: "" });
  const [error, setError] = useState("");
  const [equivalents, setEquivalents] = useState<StockEquivalent[] | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    assetApi.getAll().then((list) => setAssets(list.filter((asset) => asset.isActive))).catch(() => undefined);
  }, []);

  useEffect(() => {
    const term = search.trim();
    if (item || term.length < 2) return;
    const timer = window.setTimeout(() => {
      stockApi.listItems({ search: term, limit: 8 }).then((page) => setResults(page.items)).catch(() => undefined);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [search, item]);

  const choose = (next: PickedItem) => {
    setItem(next);
    setResults([]);
    setSearch("");
    setEquivalents(null);
    setError("");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!item) return setError("Choisissez un article.");
    const quantity = Number(form.quantity.replace(",", "."));
    if (!Number.isFinite(quantity) || quantity <= 0) return setError("Quantité positive attendue.");
    setSaving(true);
    setError("");
    setEquivalents(null);
    try {
      await stockApi.createReservation({
        ticketId,
        itemId: item.id,
        quantity,
        assetId: form.assetId ? Number(form.assetId) : null,
        neededBy: form.neededBy || null,
        notes: form.notes.trim() || null,
      });
      setItem(null);
      setForm((current) => ({ ...current, quantity: "", neededBy: "", notes: "" }));
      onDone("Pièce réservée pour ce ticket.");
    } catch (err) {
      setError(stockErrorMessage(err, "Réservation impossible."));
      const status = (err as { response?: { status?: number } }).response?.status;
      if (status === 409) stockApi.listEquivalents(item.id).then(setEquivalents).catch(() => undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold text-[#13234b]">Réserver une pièce</h2>
      <form onSubmit={submit} className="mt-4 space-y-4">
        {error && <Feedback message={{ type: "error", text: error }} />}

        {item ? (
          <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
            <div>
              <p className="font-medium text-[#13234b]">{item.name}</p>
              <p className="text-xs text-slate-500">{item.sku} · {UNIT_LABELS[item.unit] ?? item.unit}</p>
            </div>
            <button type="button" className="text-xs font-semibold text-[#13234b] hover:underline" onClick={() => setItem(null)}>Changer</button>
          </div>
        ) : (
          <div className="relative">
            <Input label="Article *" placeholder="Nom, référence, code-barres…" maxLength={80} value={search} onChange={(e) => setSearch(e.target.value)} />
            {results.length > 0 && (
              <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
                {results.map((result) => (
                  <li key={result.id}>
                    <button type="button" className="w-full px-4 py-2 text-left text-sm hover:bg-slate-50" onClick={() => choose(result)}>
                      <span className="font-medium text-slate-800">{result.name}</span>{" "}
                      <span className="text-xs text-slate-400">{result.sku} · dispo {formatQty(result.stock?.available ?? 0)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-3">
          <Input label="Quantité *" inputMode="decimal" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Équipement concerné</label>
            <select className={selectClass} value={form.assetId} onChange={(e) => setForm({ ...form, assetId: e.target.value })}>
              <option value="">Non précisé</option>
              {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name} ({asset.code})</option>)}
            </select>
          </div>
          <Input label="Pour le" type="date" value={form.neededBy} onChange={(e) => setForm({ ...form, neededBy: e.target.value })} />
        </div>
        <Input label="Commentaire" maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />

        {equivalents && (
          <div className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
            {equivalents.length === 0 ? (
              <p>Aucun article équivalent n’est enregistré pour cette pièce.</p>
            ) : (
              <>
                <p className="font-semibold">Articles équivalents validés :</p>
                <ul className="mt-2 space-y-1">
                  {equivalents.map((link) => (
                    <li key={link.id} className="flex items-center justify-between gap-3">
                      <span>
                        {link.equivalent.name} ({link.equivalent.sku}) · libre : {formatQty(link.free, link.equivalent.unit)}
                        {link.notes ? ` · ${link.notes}` : ""}
                      </span>
                      {link.free > 0 && !link.equivalent.archivedAt && (
                        <button type="button" className="text-xs font-semibold text-[#13234b] hover:underline" onClick={() => choose(link.equivalent)}>
                          Choisir
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>{saving ? "Réservation…" : "Réserver"}</Button>
        </div>
      </form>
    </Card>
  );
};

export default TicketReserveForm;
