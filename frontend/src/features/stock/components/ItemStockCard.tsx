import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import MovementModal from "./MovementModal";
import { MODAL_TITLES, type ModalKind } from "../utils/movementUi";
import { MovementDetails, MovementQuantity, MovementTypePill } from "./MovementRow";
import { BALANCE_STATUS_LABELS, formatQty, lotLabel } from "../utils/labels";
import type { ItemStock, StockCapability, StockItemDetail, StockMeta } from "../types/stock.types";

interface Props {
  item: StockItemDetail;
  meta: StockMeta | null;
  can: (capability: StockCapability) => boolean;
  onMessage: (message: { type: "ok" | "error"; text: string }) => void;
}

const ACTIONS: { kind: ModalKind; capability: StockCapability }[] = [
  { kind: "receive", capability: "MOVE_STOCK" },
  { kind: "issue", capability: "ISSUE_STOCK" },
  { kind: "return", capability: "ISSUE_STOCK" },
  { kind: "transfer", capability: "MOVE_STOCK" },
  { kind: "quarantine", capability: "MOVE_STOCK" },
  { kind: "release", capability: "MOVE_STOCK" },
  { kind: "adjust", capability: "ADJUST_STOCK" },
  { kind: "scrap", capability: "ADJUST_STOCK" },
];

/** Stock de l'article : quantités par emplacement / lot, alertes, actions, derniers mouvements. */
const ItemStockCard = ({ item, meta, can, onMessage }: Props) => {
  const [stock, setStock] = useState<ItemStock | null>(null);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<ModalKind | null>(null);

  const load = useCallback(async () => {
    try {
      setStock(await stockApi.itemStock(item.id));
      setError("");
    } catch (err) {
      setError(stockErrorMessage(err, "Impossible de charger le stock."));
    }
  }, [item.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  if (error) return <Card className="p-5 text-sm text-red-700">{error}</Card>;
  if (!stock) return <Card className="grid place-items-center p-8"><Spinner className="h-6 w-6" /></Card>;

  const archived = Boolean(item.archivedAt);
  const hasQuarantine = stock.totals.quarantine > 0;
  const actions = ACTIONS.filter(({ kind, capability }) => {
    if (!can(capability) || archived) return false;
    if (kind === "release") return hasQuarantine;
    if (["issue", "transfer", "quarantine", "scrap"].includes(kind)) return stock.totals.total > 0;
    return true;
  });

  return (
    <Card className="p-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[#13234b]">Stock</h2>
          <div className="mt-2 flex flex-wrap gap-6">
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-400">Disponible</p>
              <p className="text-3xl font-semibold text-[#13234b]">{formatQty(stock.totals.available, item.unit)}</p>
            </div>
            {hasQuarantine && (
              <div>
                <p className="text-xs uppercase tracking-wider text-slate-400">En quarantaine</p>
                <p className="text-3xl font-semibold text-orange-700">{formatQty(stock.totals.quarantine, item.unit)}</p>
              </div>
            )}
            {stock.totals.reserved > 0 && (
              <div>
                <p className="text-xs uppercase tracking-wider text-slate-400">Réservé (tickets)</p>
                <p className="text-3xl font-semibold text-sky-700">{formatQty(stock.totals.reserved, item.unit)}</p>
                <p className="text-xs text-slate-500">Libre : {formatQty(stock.totals.free, item.unit)}</p>
              </div>
            )}
          </div>
        </div>
        {actions.length > 0 && (
          <div className="flex max-w-xl flex-wrap justify-end gap-2">
            {actions.map(({ kind }) => (
              <Button
                key={kind}
                variant={kind === "receive" || kind === "issue" ? "primary" : kind === "scrap" ? "danger" : "secondary"}
                className="px-3 py-1.5 text-xs"
                onClick={() => setModal(kind)}
              >
                {MODAL_TITLES[kind]}
              </Button>
            ))}
          </div>
        )}
      </div>

      {(stock.alerts.belowMin || stock.alerts.belowReorderPoint || stock.alerts.expiredLots > 0 || stock.alerts.expiringSoonLots > 0) && (
        <div className="mt-4 space-y-1 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {stock.alerts.belowMin && <p className="flex items-center gap-2"><AlertTriangle size={14} /> Sous le stock minimum ({formatQty(item.minQty, item.unit)}).</p>}
          {!stock.alerts.belowMin && stock.alerts.belowReorderPoint && <p className="flex items-center gap-2"><AlertTriangle size={14} /> Seuil de réapprovisionnement atteint ({formatQty(item.reorderPoint, item.unit)}).</p>}
          {stock.alerts.expiredLots > 0 && <p className="flex items-center gap-2"><AlertTriangle size={14} /> {stock.alerts.expiredLots} ligne(s) avec un lot périmé : à mettre au rebut.</p>}
          {stock.alerts.expiringSoonLots > 0 && <p className="flex items-center gap-2"><AlertTriangle size={14} /> {stock.alerts.expiringSoonLots} ligne(s) périment dans moins de 30 jours.</p>}
        </div>
      )}

      {stock.balances.length === 0 ? (
        <p className="mt-4 text-sm text-slate-400">Aucun stock. {can("MOVE_STOCK") && !archived ? "Utilisez « Réceptionner » pour entrer les premières quantités." : ""}</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2 pr-3">Emplacement</th>
                {(item.isLotTracked || item.isSerialized) && <th className="py-2 pr-3">{item.isSerialized ? "N° de série" : "Lot"}</th>}
                <th className="py-2 pr-3">État</th>
                <th className="py-2 text-right">Quantité</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stock.balances.map((row) => (
                <tr key={row.id}>
                  <td className="py-2 pr-3 text-slate-700">{row.bin.label}</td>
                  {(item.isLotTracked || item.isSerialized) && (
                    <td className={`py-2 pr-3 ${row.lot?.isExpired ? "font-semibold text-red-700" : row.lot?.isExpiringSoon ? "text-amber-700" : "text-slate-600"}`}>
                      {lotLabel(row.lot)}{row.lot?.isExpired ? " · périmé" : ""}
                    </td>
                  )}
                  <td className="py-2 pr-3">
                    <span className={row.status === "QUARANTINE" ? "font-medium text-orange-700" : "text-slate-600"}>{BALANCE_STATUS_LABELS[row.status]}</span>
                  </td>
                  <td className="py-2 text-right font-medium text-slate-800">{formatQty(row.quantity, item.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-6">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-700">Derniers mouvements</h3>
          <Link to={`/stocks/movements?itemId=${item.id}`} className="text-xs font-semibold text-[#13234b] hover:underline">Tout l’historique</Link>
        </div>
        {stock.recentMovements.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">Aucun mouvement.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {stock.recentMovements.map((movement) => (
              <li key={movement.id} className="flex items-start justify-between gap-3 py-2">
                <div className="flex min-w-0 items-start gap-3">
                  <MovementTypePill type={movement.type} />
                  <MovementDetails movement={movement} />
                </div>
                <MovementQuantity movement={movement} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {modal && (
        <MovementModal
          kind={modal}
          item={item}
          stock={stock}
          meta={meta}
          canSeeCosts={can("VIEW_COSTS")}
          onClose={() => setModal(null)}
          onDone={(text) => {
            setModal(null);
            onMessage({ type: "ok", text });
            void load();
          }}
        />
      )}
    </Card>
  );
};

export default ItemStockCard;