import { useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, Settings2 } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Spinner from "../../../shared/components/ui/Spinner";
import ErrorState from "../../../shared/components/feedback/ErrorState";
import { ROUTES } from "../../../shared/config/routes";

import { getApiErrorMessage, servicesApi } from "../api/servicesApi";
import { useServicesLive } from "../hooks/useServicesLive";
import ServiceKpiGrid from "../components/ServiceKpiGrid";
import LiveOrdersBoard from "../components/LiveOrdersBoard";
import LiveBookingsTable from "../components/LiveBookingsTable";
import StreamIndicator from "../components/StreamIndicator";
import type { BookingStatus, LiveBooking, LiveOrder, OrderStatus } from "../types/services.types";
import { BOOKING_ACTION_LABELS, ORDER_ACTION_LABELS } from "../utils/labels";

const askCancelReason = (): string | null => {
  const reason = window.prompt("Motif d'annulation (visible par le client) :");
  if (reason === null) return null;
  return reason.trim();
};

const ServicesDashboardPage = () => {
  const { kpis, live, loading, error, refresh, streamStatus, lastEvent } = useServicesLive();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const run = async (id: number, action: () => Promise<void>, okText: string) => {
    setBusyId(id);
    setFeedback(null);
    try {
      await action();
      setFeedback({ type: "ok", text: okText });
      await refresh();
    } catch (err) {
      setFeedback({ type: "error", text: getApiErrorMessage(err, "Action impossible.") });
    } finally {
      setBusyId(null);
    }
  };

  const changeOrderStatus = (order: LiveOrder, status: OrderStatus) => {
    let reason: string | undefined;
    if (status === "CANCELLED") {
      const value = askCancelReason();
      if (value === null) return;
      reason = value || undefined;
    }
    void run(
      order.id,
      () => servicesApi.updateOrderStatus(order.id, status, reason),
      `${order.orderNumber} : ${ORDER_ACTION_LABELS[status].toLowerCase()}`,
    );
  };

  const markPaid = (order: LiveOrder) =>
    void run(order.id, () => servicesApi.markOrderPaid(order.id), `${order.orderNumber} marquée réglée`);

  const changeBookingStatus = (booking: LiveBooking, status: BookingStatus) => {
    let reason: string | undefined;
    if (status === "CANCELLED") {
      const value = askCancelReason();
      if (value === null) return;
      reason = value || undefined;
    }
    void run(
      booking.id,
      () => servicesApi.updateBookingStatus(booking.domain, booking.id, status, reason),
      `${booking.bookingNumber} : ${BOOKING_ACTION_LABELS[status].toLowerCase()}`,
    );
  };

  if (loading && !kpis) {
    return (
      <div className="grid min-h-[60vh] place-items-center">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (error && !kpis) {
    return <ErrorState message={error} />;
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-slate-400">Services clients</p>
          <h1 className="mt-1 text-3xl font-semibold text-[#13234b]">Suivi en temps réel</h1>
          {lastEvent && (
            <p className="mt-1 text-xs text-slate-400">
              Dernier évènement : {lastEvent.reference ?? lastEvent.type} à{" "}
              {new Date(lastEvent.at).toLocaleTimeString("fr-FR")}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <StreamIndicator status={streamStatus} />
          <Button variant="secondary" onClick={() => void refresh()}>
            <RefreshCw size={16} className="mr-2" /> Actualiser
          </Button>
          <Link to={ROUTES.SERVICES_CATALOG}>
            <Button>
              <Settings2 size={16} className="mr-2" /> Gérer le catalogue
            </Button>
          </Link>
        </div>
      </header>

      {feedback && (
        <div
          role="status"
          className={`rounded-2xl px-4 py-3 text-sm ${
            feedback.type === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"
          }`}
        >
          {feedback.text}
        </div>
      )}
      {error && kpis && <div className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</div>}

      {kpis && <ServiceKpiGrid kpis={kpis} />}

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-[#13234b]">
          Room service — commandes en cours ({live?.orders.length ?? 0})
        </h2>
        <LiveOrdersBoard
          orders={live?.orders ?? []}
          busyId={busyId}
          onChangeStatus={changeOrderStatus}
          onMarkPaid={markPaid}
        />
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-[#13234b]">
          Réservations — 7 prochains jours ({live?.bookings.length ?? 0})
        </h2>
        <LiveBookingsTable
          bookings={live?.bookings ?? []}
          busyId={busyId}
          onChangeStatus={changeBookingStatus}
        />
      </section>
    </div>
  );
};

export default ServicesDashboardPage;
