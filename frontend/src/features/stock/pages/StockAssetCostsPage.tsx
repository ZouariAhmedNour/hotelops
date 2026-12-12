import { useCallback, useEffect, useState } from "react";

import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { PageHeader } from "../components/Pills";
import { selectClass } from "../utils/formStyles";
import { formatPrice } from "../utils/labels";
import type { AssetCostRow } from "../types/stock.types";

/** Coût des pièces consommées par équipement (remis − retourné, au coût réel). */
const StockAssetCostsPage = () => {
  const { meta, can } = useStockMeta();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState<AssetCostRow[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setRows(await stockApi.assetCosts({ from: from || undefined, to: to || undefined }));
      setError("");
    } catch (err) {
      setError(stockErrorMessage(err, "Impossible de charger le rapport."));
    }
  }, [from, to]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  if (meta && !can("VIEW_COSTS")) return <ErrorState title="Accès refusé" message="Ce rapport est réservé aux responsables." />;
  const total = (rows ?? []).reduce((sum, row) => sum + row.cost, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Coûts par équipement" subtitle="Pièces consommées sur les tickets, au coût d’achat réel." />
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <input type="date" aria-label="Du" className={selectClass} value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" aria-label="Au" className={selectClass} value={to} onChange={(e) => setTo(e.target.value)} />
      </Card>
      {error ? (
        <ErrorState message={error} />
      ) : !rows ? (
        <div className="grid min-h-[30vh] place-items-center"><Spinner className="h-8 w-8" /></div>
      ) : rows.length === 0 ? (
        <EmptyState title="Aucune donnée" message="Aucune pièce n’a été remise avec un équipement sur cette période." />
      ) : (
        <Card className="overflow-x-auto p-4">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2 pr-3">Équipement</th>
                <th className="py-2 pr-3">Catégorie</th>
                <th className="py-2 pr-3 text-right">Tickets</th>
                <th className="py-2 pr-3 text-right">Coût des pièces</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.asset.id}>
                  <td className="py-2 pr-3 font-medium text-slate-800">{row.asset.name} <span className="text-xs text-slate-400">({row.asset.code})</span></td>
                  <td className="py-2 pr-3 text-slate-600">{row.asset.category ?? "—"}</td>
                  <td className="py-2 pr-3 text-right">{row.tickets}</td>
                  <td className="py-2 pr-3 text-right font-semibold">{formatPrice(row.cost)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3} className="py-2 pr-3 text-right font-semibold text-slate-700">Total</td>
                <td className="py-2 pr-3 text-right font-semibold text-[#13234b]">{formatPrice(total)}</td>
              </tr>
            </tfoot>
          </table>
        </Card>
      )}
    </div>
  );
};

export default StockAssetCostsPage;
