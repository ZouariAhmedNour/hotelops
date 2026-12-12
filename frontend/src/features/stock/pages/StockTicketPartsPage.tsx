import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import { MovementDetails, MovementQuantity, MovementTypePill } from "../components/MovementRow";
import ReservationIssueModal from "../components/ReservationIssueModal";
import TicketReturnModal from "../components/TicketReturnModal";
import TicketReserveForm from "../components/TicketReserveForm";
import { RESERVATION_STATUS_META, formatDate, formatPrice, formatQty, personName } from "../utils/labels";
import type { StockReservation, TicketConsumption, TicketParts } from "../types/stock.types";

const ACTIVE = ["OPEN", "PARTIAL"];

/** Pièces d'un ticket : réserver, remettre, retourner, consommation et coût. */
const StockTicketPartsPage = () => {
  const { ticketId } = useParams();
  const id = Number(ticketId);
  const { can } = useStockMeta();
  const [parts, setParts] = useState<TicketParts | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [issuing, setIssuing] = useState<StockReservation | null>(null);
  const [returning, setReturning] = useState<TicketConsumption | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setParts(await stockApi.ticketParts(id));
      setError("");
    } catch (err) {
      setError(stockErrorMessage(err, "Ticket introuvable."));
    }
  }, [id]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const done = (text: string) => {
    setMessage({ type: "ok", text });
    setIssuing(null);
    setReturning(null);
    void load();
  };

  const cancel = async (reservation: StockReservation) => {
    const reason = window.prompt(`Pourquoi annuler la réservation de ${reservation.item.name} ?`);
    if (reason === null) return;
    if (reason.trim().length < 3) return setMessage({ type: "error", text: "Motif d’au moins 3 caractères." });
    try {
      await stockApi.cancelReservation(reservation.id, reason.trim());
      done("Réservation annulée : les pièces sont de nouveau libres.");
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Annulation impossible.") });
    }
  };

  const closeAll = async () => {
    if (!window.confirm("Clôturer les pièces de ce ticket ? Les quantités réservées et non remises seront libérées.")) return;
    setBusy(true);
    try {
      const result = await stockApi.closeTicketParts(id);
      setParts(result.parts);
      setMessage({ type: "ok", text: `${result.released} réservation(s) clôturée(s).` });
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Clôture impossible.") });
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorState message={error} />;
  if (!parts) return <div className="grid min-h-[40vh] place-items-center"><Spinner className="h-8 w-8" /></div>;

  const active = parts.reservations.filter((reservation) => ACTIVE.includes(reservation.status));
  const showCosts = parts.totalCost !== null;

  return (
    <div className="space-y-6">
      <Link to="/stocks/work-orders" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-[#13234b]">
        <ArrowLeft size={14} /> Pièces par ticket
      </Link>
      <PageHeader
        kicker={`Ticket ${parts.ticket.ticketNumber}`}
        title={parts.ticket.title}
        subtitle={parts.ticket.location ? `Lieu : ${parts.ticket.location.name}` : undefined}
        actions={
          can("ISSUE_STOCK") && active.length > 0 && (
            <Button variant="secondary" disabled={busy} onClick={() => void closeAll()}>Clôturer les pièces du ticket</Button>
          )
        }
      />
      <Feedback message={message} />

      {can("RESERVE_STOCK") && <TicketReserveForm ticketId={parts.ticket.id} onDone={done} />}

      <Card className="p-5">
        <h2 className="text-lg font-semibold text-[#13234b]">Pièces réservées</h2>
        {parts.reservations.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">Aucune pièce réservée.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Article</th>
                  <th className="py-2 pr-3">Équipement</th>
                  <th className="py-2 pr-3 text-right">Réservé</th>
                  <th className="py-2 pr-3 text-right">Remis</th>
                  <th className="py-2 pr-3 text-right">Reste</th>
                  <th className="py-2 pr-3">Statut</th>
                  <th className="py-2 pr-3">Demandé</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parts.reservations.map((reservation) => {
                  const meta = RESERVATION_STATUS_META[reservation.status] ?? RESERVATION_STATUS_META.OPEN;
                  return (
                    <tr key={reservation.id}>
                      <td className="py-2 pr-3">
                        <Link to={`/stocks/items/${reservation.item.id}`} className="font-medium text-[#13234b] hover:underline">{reservation.item.name}</Link>
                        <p className="text-xs text-slate-400">
                          {reservation.item.sku}
                          {reservation.neededBy ? ` · pour le ${new Date(reservation.neededBy).toLocaleDateString("fr-FR", { timeZone: "UTC" })}` : ""}
                        </p>
                        {reservation.closeReason && <p className="text-xs italic text-slate-500">« {reservation.closeReason} »</p>}
                      </td>
                      <td className="py-2 pr-3 text-slate-600">{reservation.asset ? reservation.asset.name : "—"}</td>
                      <td className="py-2 pr-3 text-right">{formatQty(reservation.quantity, reservation.item.unit)}</td>
                      <td className="py-2 pr-3 text-right">{formatQty(reservation.issuedQty, reservation.item.unit)}</td>
                      <td className="py-2 pr-3 text-right font-semibold">{formatQty(reservation.outstanding, reservation.item.unit)}</td>
                      <td className="py-2 pr-3">
                        <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${meta.className}`}>{meta.label}</span>
                      </td>
                      <td className="py-2 pr-3 text-xs text-slate-500">
                        {personName(reservation.requestedBy)}
                        <br />
                        {formatDate(reservation.createdAt)}
                      </td>
                      <td className="py-2 text-right">
                        {can("ISSUE_STOCK") && reservation.outstanding > 0 && (
                          <button type="button" className="mr-3 text-xs font-semibold text-[#13234b] hover:underline" onClick={() => setIssuing(reservation)}>
                            Remettre
                          </button>
                        )}
                        {can("RESERVE_STOCK") && ACTIVE.includes(reservation.status) && (
                          <button type="button" className="text-xs font-semibold text-slate-500 hover:text-red-700 hover:underline" onClick={() => void cancel(reservation)}>
                            Annuler
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="text-lg font-semibold text-[#13234b]">Consommation réelle</h2>
        {parts.consumption.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">Aucune pièce remise pour l’instant.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Article</th>
                  <th className="py-2 pr-3 text-right">Remis</th>
                  <th className="py-2 pr-3 text-right">Retourné</th>
                  <th className="py-2 pr-3 text-right">Consommé</th>
                  {showCosts && <th className="py-2 pr-3 text-right">Coût</th>}
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parts.consumption.map((line) => (
                  <tr key={line.item.id}>
                    <td className="py-2 pr-3">
                      <span className="font-medium text-slate-800">{line.item.name}</span>{" "}
                      <span className="text-xs text-slate-400">{line.item.sku}</span>
                    </td>
                    <td className="py-2 pr-3 text-right">{formatQty(line.issued, line.item.unit)}</td>
                    <td className="py-2 pr-3 text-right">{formatQty(line.returned, line.item.unit)}</td>
                    <td className="py-2 pr-3 text-right font-semibold">{formatQty(line.net, line.item.unit)}</td>
                    {showCosts && <td className="py-2 pr-3 text-right">{formatPrice(line.cost)}</td>}
                    <td className="py-2 text-right">
                      {can("ISSUE_STOCK") && line.net > 0 && (
                        <button type="button" className="text-xs font-semibold text-[#13234b] hover:underline" onClick={() => setReturning(line)}>
                          Retour
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              {showCosts && (
                <tfoot>
                  <tr>
                    <td colSpan={4} className="py-2 pr-3 text-right font-semibold text-slate-700">Coût total des pièces</td>
                    <td className="py-2 pr-3 text-right font-semibold text-[#13234b]">{formatPrice(parts.totalCost)}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="text-lg font-semibold text-[#13234b]">Mouvements du ticket</h2>
        {parts.movements.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">Aucun mouvement.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {parts.movements.map((movement) => (
              <li key={movement.id} className="flex items-start justify-between gap-3 py-2">
                <div className="flex min-w-0 items-start gap-3">
                  <MovementTypePill type={movement.type} />
                  <MovementDetails movement={movement} showItem />
                </div>
                <MovementQuantity movement={movement} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      {issuing && <ReservationIssueModal reservation={issuing} onClose={() => setIssuing(null)} onDone={done} />}
      {returning && (
        <TicketReturnModal
          ticketNumber={parts.ticket.ticketNumber}
          line={returning}
          reservationId={parts.reservations.find((reservation) => reservation.item.id === returning.item.id)?.id ?? null}
          onClose={() => setReturning(null)}
          onDone={done}
        />
      )}
    </div>
  );
};

export default StockTicketPartsPage;
