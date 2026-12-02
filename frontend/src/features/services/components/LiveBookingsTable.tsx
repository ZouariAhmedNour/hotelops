import { useMemo, useState } from "react";
import Card from "../../../shared/components/ui/Card";
import Button from "../../../shared/components/ui/Button";
import StatusPill from "./StatusPill";
import {
  BOOKING_TRANSITIONS,
  type BookingStatus,
  type LiveBooking,
  type ServiceDomain,
} from "../types/services.types";
import {
  BOOKING_ACTION_LABELS,
  BOOKING_STATUS_META,
  DOMAIN_LABELS,
  formatDay,
  personName,
} from "../utils/labels";

interface Props {
  bookings: LiveBooking[];
  busyId: number | null;
  onChangeStatus: (booking: LiveBooking, status: BookingStatus) => void;
}

type Filter = "ALL" | "PENDING" | ServiceDomain;

const LiveBookingsTable = ({ bookings, busyId, onChangeStatus }: Props) => {
  const [filter, setFilter] = useState<Filter>("ALL");

  const domains = useMemo(
    () => Array.from(new Set(bookings.map((booking) => booking.domain))),
    [bookings],
  );

  const visible = bookings.filter((booking) => {
    if (filter === "ALL") return true;
    if (filter === "PENDING") return booking.status === "PENDING";
    return booking.domain === filter;
  });

  const chip = (value: Filter, label: string) => (
    <button
      key={value}
      type="button"
      onClick={() => setFilter(value)}
      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
        filter === value ? "bg-[#13234b] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
      }`}
    >
      {label}
    </button>
  );

  return (
    <Card className="p-5">
      <div className="flex flex-wrap gap-2">
        {chip("ALL", `Toutes (${bookings.length})`)}
        {chip("PENDING", `À confirmer (${bookings.filter((b) => b.status === "PENDING").length})`)}
        {domains.map((domain) => chip(domain, DOMAIN_LABELS[domain]))}
      </div>

      {visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-400">Aucune réservation sur les 7 prochains jours.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2 pr-3">Quand</th>
                <th className="py-2 pr-3">Service</th>
                <th className="py-2 pr-3">Client</th>
                <th className="py-2 pr-3">Détail</th>
                <th className="py-2 pr-3">Statut</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((booking) => (
                <tr key={booking.id} className="align-top">
                  <td className="py-3 pr-3">
                    <p className="font-semibold text-[#13234b]">{formatDay(booking.bookingDate)}</p>
                    <p className="text-xs text-slate-500">
                      {booking.startTime}{booking.durationMinutes ? ` · ${booking.durationMinutes} min` : ""}
                    </p>
                  </td>
                  <td className="py-3 pr-3">
                    <p className="font-medium text-slate-700">{DOMAIN_LABELS[booking.domain]}</p>
                    <p className="text-xs text-slate-400">{booking.item?.name ?? booking.bookingNumber}</p>
                  </td>
                  <td className="py-3 pr-3">
                    <p className="text-slate-700">{personName(booking.user)}</p>
                    {booking.roomNumber && <p className="text-xs text-slate-400">Ch. {booking.roomNumber}</p>}
                  </td>
                  <td className="py-3 pr-3 text-xs text-slate-500">
                    {booking.partySize ? <p>{booking.partySize} pers.</p> : null}
                    {booking.table && <p>Table {booking.table.name}</p>}
                    {booking.therapist && <p>Thérapeute : {personName(booking.therapist)}</p>}
                    {booking.notes && <p className="mt-1 text-amber-700">{booking.notes}</p>}
                  </td>
                  <td className="py-3 pr-3">
                    <StatusPill {...BOOKING_STATUS_META[booking.status]} />
                  </td>
                  <td className="py-3">
                    <div className="flex flex-wrap justify-end gap-2">
                      {BOOKING_TRANSITIONS[booking.status].map((status) => (
                        <Button
                          key={status}
                          variant={status === "CONFIRMED" || status === "COMPLETED" ? "primary" : "secondary"}
                          className="px-3 py-1.5 text-xs"
                          disabled={busyId === booking.id}
                          onClick={() => onChangeStatus(booking, status)}
                        >
                          {BOOKING_ACTION_LABELS[status]}
                        </Button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
};

export default LiveBookingsTable;
