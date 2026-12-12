import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import { OrderStatusPill } from "../components/PurchaseStatusPill";
import { selectClass } from "../utils/formStyles";
import { formatPrice, frDay, personName } from "../utils/labels";
import type { Paginated, PurchaseOrderSummary, Supplier } from "../types/stock.types";

/** Liste des bons de commande fournisseurs. */
const StockPurchaseOrdersPage = () => {
  const { meta, can } = useStockMeta();
  const [status, setStatus] = useState("OPEN");
  const [supplierId, setSupplierId] = useState("");
  const [page, setPage] = useState(1);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<Paginated<PurchaseOrderSummary> | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setOrders(
        await stockApi.listPurchaseOrders({
          status: status && status !== "OPEN" ? status : undefined,
          open: status === "OPEN" || undefined,
          supplierId: supplierId ? Number(supplierId) : undefined,
          page,
          limit: 25,
        }),
      );
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Impossible de charger les bons de commande.") });
    }
  }, [status, supplierId, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    stockApi.listSuppliers({ includeInactive: true }).then(setSuppliers).catch(() => undefined);
  }, []);

  if (meta && !can("MANAGE_PURCHASES")) return <ErrorState title="Accès refusé" message="Les bons de commande sont réservés aux responsables." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bons de commande"
        subtitle="Chaque bon est validé par un responsable avant d’être envoyé au fournisseur."
        actions={
          <>
            <Link to="/stocks/replenishment"><Button variant="secondary" className="rounded-full px-5 py-3">Réapprovisionnement</Button></Link>
            <Link to="/stocks/purchase-orders/new"><Button className="rounded-full px-5 py-3"><Plus size={16} className="mr-2" /> Nouveau bon</Button></Link>
          </>
        }
      />
      <Feedback message={message} />

      <Card className="p-5">
        <div className="flex flex-wrap gap-3">
          <select className={`${selectClass} md:w-60`} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="OPEN">En cours (non terminés)</option>
            <option value="DRAFT">Brouillons</option>
            <option value="APPROVED">Validés</option>
            <option value="SENT">Envoyés</option>
            <option value="PARTIALLY_RECEIVED">Reçus en partie</option>
            <option value="RECEIVED">Reçus</option>
            <option value="CLOSED">Soldés</option>
            <option value="CANCELLED">Annulés</option>
            <option value="">Tous</option>
          </select>
          <select className={`${selectClass} md:w-64`} value={supplierId} onChange={(e) => { setSupplierId(e.target.value); setPage(1); }}>
            <option value="">Tous les fournisseurs</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
        </div>

        {!orders ? (
          <div className="grid min-h-[20vh] place-items-center"><Spinner className="h-6 w-6" /></div>
        ) : orders.items.length === 0 ? (
          <EmptyState title="Aucun bon de commande" message="Créez-en un depuis le réapprovisionnement ou avec « Nouveau bon »." />
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Bon</th>
                  <th className="py-2 pr-3">Fournisseur</th>
                  <th className="py-2 pr-3">Lignes</th>
                  <th className="py-2 pr-3">Montant</th>
                  <th className="py-2 pr-3">Livraison prévue</th>
                  <th className="py-2 pr-3">Reçu</th>
                  <th className="py-2">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.items.map((order) => (
                  <tr key={order.id}>
                    <td className="py-2 pr-3">
                      <Link to={`/stocks/purchase-orders/${order.id}`} className="font-medium text-[#13234b] hover:underline">{order.number}</Link>
                      <p className="text-xs text-slate-400">{frDay(order.createdAt)} · {personName(order.createdBy)}</p>
                    </td>
                    <td className="py-2 pr-3 text-slate-700">{order.supplier.name}</td>
                    <td className="py-2 pr-3">{order.lineCount}</td>
                    <td className="py-2 pr-3">
                      {formatPrice(order.total, order.currency)}
                      {order.missingPrices > 0 && <span className="block text-xs text-amber-700">{order.missingPrices} prix manquant(s)</span>}
                    </td>
                    <td className="py-2 pr-3 text-slate-600">{frDay(order.expectedAt)}</td>
                    <td className="py-2 pr-3">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full bg-emerald-500" style={{ width: `${order.receivedPercent}%` }} />
                      </div>
                      <span className="text-xs text-slate-400">{order.receivedPercent} %</span>
                    </td>
                    <td className="py-2"><OrderStatusPill value={order.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {orders.meta.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-end gap-3 text-sm text-slate-500">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Précédent</Button>
                Page {orders.meta.page} / {orders.meta.totalPages}
                <Button variant="secondary" disabled={page >= orders.meta.totalPages} onClick={() => setPage((p) => p + 1)}>Suivant</Button>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
};

export default StockPurchaseOrdersPage;
