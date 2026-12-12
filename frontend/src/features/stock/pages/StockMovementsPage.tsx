import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PackagePlus } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";
import ErrorState from "../../../shared/components/feedback/ErrorState";
import Modal from "../../services/components/Modal";

import { stockApi, stockErrorMessage, type MovementFilters } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import { MovementDetails, MovementQuantity, MovementTypePill } from "../components/MovementRow";
import { selectClass, textareaClass } from "../utils/formStyles";
import { MOVEMENT_TYPE_META, formatPrice } from "../utils/labels";
import type { Paginated, StockMovement, Warehouse } from "../types/stock.types";

/** Journal des mouvements de stock (immuable) avec annulation tracée. */
const StockMovementsPage = () => {
  const { meta, can } = useStockMeta();
  const [params, setParams] = useSearchParams();
  const itemId = params.get("itemId") ? Number(params.get("itemId")) : undefined;
  const batchId = params.get("batchId") ?? undefined;

  const [filters, setFilters] = useState<MovementFilters>({ page: 1, limit: 25 });
  const [result, setResult] = useState<Paginated<StockMovement> | null>(null);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [reversing, setReversing] = useState<StockMovement | null>(null);
  const [reverseNotes, setReverseNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    stockApi.listWarehouses().then(setWarehouses).catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setResult(await stockApi.listMovements({ ...filters, itemId, batchId }));
      setError("");
    } catch (err) {
      setError(stockErrorMessage(err, "Impossible de charger les mouvements."));
    } finally {
      setLoading(false);
    }
  }, [filters, itemId, batchId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const setFilter = (patch: Partial<MovementFilters>) => setFilters((current) => ({ ...current, ...patch, page: 1 }));

  const confirmReverse = async () => {
    if (!reversing) return;
    if (reverseNotes.trim().length < 3) return setMessage({ type: "error", text: "Expliquez la raison de l’annulation." });
    setBusy(true);
    try {
      await stockApi.reverse(reversing.id, reverseNotes.trim());
      setMessage({ type: "ok", text: `Mouvement n° ${reversing.id} annulé : un mouvement inverse a été enregistré.` });
      setReversing(null);
      setReverseNotes("");
      void load();
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Annulation impossible.") });
    } finally {
      setBusy(false);
    }
  };

  const canReverse = can("ADJUST_STOCK");
  const firstItem = result?.items[0]?.item;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mouvements de stock"
        subtitle="Chaque entrée, sortie ou correction est enregistrée ici et ne peut pas être modifiée."
        actions={
          can("MOVE_STOCK") && (
            <Link to="/stocks/receipt">
              <Button className="rounded-full px-5 py-3"><PackagePlus size={16} className="mr-2" /> Nouvelle réception</Button>
            </Link>
          )
        }
      />
      <Feedback message={message} />

      {(itemId || batchId) && (
        <div className="flex items-center justify-between rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
          <span>
            {itemId ? `Article : ${firstItem && firstItem.id === itemId ? `${firstItem.name} (${firstItem.sku})` : `n° ${itemId}`}` : "Lignes d’une même réception"}
          </span>
          <button type="button" className="font-semibold text-[#13234b] hover:underline" onClick={() => setParams({})}>Retirer le filtre</button>
        </div>
      )}

      <Card className="grid gap-3 p-4 md:grid-cols-4">
        <select className={selectClass} value={filters.type ?? ""} onChange={(e) => setFilter({ type: e.target.value || undefined })}>
          <option value="">Tous les types</option>
          {(meta?.movementTypes ?? Object.keys(MOVEMENT_TYPE_META)).map((type) => <option key={type} value={type}>{MOVEMENT_TYPE_META[type]?.label ?? type}</option>)}
        </select>
        <select className={selectClass} value={filters.warehouseId ?? ""} onChange={(e) => setFilter({ warehouseId: e.target.value ? Number(e.target.value) : undefined })}>
          <option value="">Tous les magasins</option>
          {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
        </select>
        <input type="date" aria-label="Du" className={selectClass} value={filters.from ?? ""} onChange={(e) => setFilter({ from: e.target.value || undefined })} />
        <input type="date" aria-label="Au" className={selectClass} value={filters.to ?? ""} onChange={(e) => setFilter({ to: e.target.value || undefined })} />
      </Card>

      {error ? (
        <ErrorState message={error} />
      ) : loading && !result ? (
        <div className="grid min-h-[30vh] place-items-center"><Spinner className="h-8 w-8" /></div>
      ) : !result || result.items.length === 0 ? (
        <EmptyState title="Aucun mouvement" message="Aucun mouvement ne correspond à ces filtres." />
      ) : (
        <Card className="p-4">
          <ul className="divide-y divide-slate-100">
            {result.items.map((movement) => (
              <li key={movement.id} className={`flex flex-col gap-2 py-3 md:flex-row md:items-start md:justify-between ${movement.reversedBy ? "opacity-60" : ""}`}>
                <div className="flex min-w-0 items-start gap-3">
                  <div className="w-24 shrink-0">
                    <MovementTypePill type={movement.type} />
                    <p className="mt-1 text-[11px] text-slate-400">n° {movement.id}</p>
                  </div>
                  <MovementDetails movement={movement} showItem />
                </div>
                <div className="flex shrink-0 items-center gap-4 md:flex-col md:items-end md:gap-1">
                  <MovementQuantity movement={movement} />
                  {can("VIEW_COSTS") && movement.unitCost != null && <span className="text-xs text-slate-400">{formatPrice(movement.unitCost)} / u.</span>}
                  {canReverse && !["REVERSAL", "LOAN", "LOAN_RETURN"].includes(movement.type) && !movement.reversedBy && (
                    <button type="button" className="text-xs font-semibold text-slate-500 hover:text-red-700 hover:underline" onClick={() => setReversing(movement)}>
                      Annuler
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
            <span>{result.meta.total} mouvement(s)</span>
            {result.meta.totalPages > 1 && (
              <div className="flex items-center gap-3">
                <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={result.meta.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) - 1 }))}>Précédent</Button>
                <span>Page {result.meta.page} / {result.meta.totalPages}</span>
                <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={result.meta.page >= result.meta.totalPages} onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) + 1 }))}>Suivant</Button>
              </div>
            )}
          </div>
        </Card>
      )}

      {reversing && (
        <Modal title={`Annuler le mouvement n° ${reversing.id}`} onClose={() => setReversing(null)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Un mouvement inverse sera enregistré. Le mouvement d’origine reste visible dans l’historique. L’annulation est refusée si le stock a déjà été consommé ou déplacé.
            </p>
            <div className="rounded-2xl bg-slate-50 p-3">
              <MovementDetails movement={reversing} showItem />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Raison de l’annulation *</label>
              <textarea className={textareaClass} maxLength={1000} value={reverseNotes} onChange={(e) => setReverseNotes(e.target.value)} />
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setReversing(null)}>Fermer</Button>
              <Button variant="danger" disabled={busy} onClick={() => void confirmReverse()}>{busy ? "Annulation…" : "Confirmer l’annulation"}</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default StockMovementsPage;