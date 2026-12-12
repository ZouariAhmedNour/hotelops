import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { Feedback, PageHeader } from "../components/Pills";
import { RESERVATION_STATUS_META, formatDate, formatQty, personName } from "../utils/labels";
import type { Paginated, StockReservation } from "../types/stock.types";

/** Point d'entrée « pièces par ticket » : recherche d'un ticket + file des réservations à préparer. */
const StockWorkOrdersPage = () => {
  const navigate = useNavigate();
  const [number, setNumber] = useState("");
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Paginated<StockReservation> | null>(null);

  const load = useCallback(async () => {
    try {
      setResult(await stockApi.listReservations({ status: "ACTIVE", page, limit: 25 }));
    } catch (err) {
      setError(stockErrorMessage(err, "Impossible de charger les réservations."));
    }
  }, [page]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const find = async (event: FormEvent) => {
    event.preventDefault();
    const value = number.trim();
    if (!value) return;
    try {
      const ticket = await stockApi.lookupTicket(value);
      navigate(`/stocks/tickets/${ticket.id}`);
    } catch (err) {
      setError(stockErrorMessage(err, "Ticket introuvable."));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Pièces par ticket" subtitle="Réservez, remettez et suivez les pièces de chaque intervention." />
      {error && <Feedback message={{ type: "error", text: error }} />}

      <Card className="p-5">
        <form onSubmit={find} className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
          <Input label="Numéro de ticket" placeholder="Ex. TKT-000042" maxLength={40} value={number} onChange={(e) => setNumber(e.target.value)} />
          <Button type="submit">Ouvrir les pièces du ticket</Button>
        </form>
      </Card>

      <Card className="p-5">
        <h2 className="text-lg font-semibold text-[#13234b]">Réservations à préparer</h2>
        {!result ? (
          <div className="grid min-h-[20vh] place-items-center"><Spinner className="h-6 w-6" /></div>
        ) : result.items.length === 0 ? (
          <EmptyState title="Rien à préparer" message="Aucune réservation en attente." />
        ) : (
          <>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Pour le</th>
                    <th className="py-2 pr-3">Ticket</th>
                    <th className="py-2 pr-3">Article</th>
                    <th className="py-2 pr-3 text-right">Reste à remettre</th>
                    <th className="py-2 pr-3">Demandé par</th>
                    <th className="py-2 pr-3">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.items.map((reservation) => {
                    const meta = RESERVATION_STATUS_META[reservation.status] ?? RESERVATION_STATUS_META.OPEN;
                    return (
                      <tr key={reservation.id}>
                        <td className="py-2 pr-3 text-slate-600">
                          {reservation.neededBy ? new Date(reservation.neededBy).toLocaleDateString("fr-FR", { timeZone: "UTC" }) : "—"}
                        </td>
                        <td className="py-2 pr-3">
                          <Link to={`/stocks/tickets/${reservation.ticket.id}`} className="font-medium text-[#13234b] hover:underline">
                            {reservation.ticket.ticketNumber}
                          </Link>
                          <p className="text-xs text-slate-400">{reservation.ticket.title}</p>
                        </td>
                        <td className="py-2 pr-3 text-slate-700">{reservation.item.name}</td>
                        <td className="py-2 pr-3 text-right font-semibold">{formatQty(reservation.outstanding, reservation.item.unit)}</td>
                        <td className="py-2 pr-3 text-xs text-slate-500">{personName(reservation.requestedBy)}<br />{formatDate(reservation.createdAt)}</td>
                        <td className="py-2 pr-3">
                          <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${meta.className}`}>{meta.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {result.meta.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-end gap-3 text-sm text-slate-500">
                <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Précédent</Button>
                <span>Page {result.meta.page} / {result.meta.totalPages}</span>
                <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={page >= result.meta.totalPages} onClick={() => setPage((p) => p + 1)}>Suivant</Button>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
};

export default StockWorkOrdersPage;
