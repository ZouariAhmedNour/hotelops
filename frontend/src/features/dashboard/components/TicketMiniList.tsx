import { Link } from "react-router-dom";

import type { MaintenanceTicket } from "../../maintenance/types/maintenance.types";
import { formatDateTime } from "../../../shared/utils/date";

interface Props {
  tickets: MaintenanceTicket[];
  emptyLabel: string;
}

const PRIORITY_STYLES: Record<string, string> = {
  CRITICAL: "bg-red-50 border-red-100",
  HIGH: "bg-orange-50 border-orange-100",
  MEDIUM: "bg-slate-50 border-slate-100",
  LOW: "bg-slate-50 border-slate-100",
};

/** Liste courte de tickets réels, cliquables vers leur fiche. */
const TicketMiniList = ({ tickets, emptyLabel }: Props) => {
  if (tickets.length === 0) {
    return <p className="mt-6 rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">{emptyLabel}</p>;
  }

  return (
    <ul className="mt-6 space-y-3">
      {tickets.map((ticket) => {
        const code = ticket.priority?.code?.toUpperCase() ?? "MEDIUM";
        return (
          <li key={ticket.id}>
            <Link
              to={`/tickets/${ticket.id}`}
              className={`block rounded-2xl border p-4 transition hover:border-[#13234b]/30 ${PRIORITY_STYLES[code] ?? PRIORITY_STYLES.MEDIUM}`}
            >
              <div className="flex items-start justify-between gap-3">
                <p className={`font-semibold ${code === "CRITICAL" ? "text-red-700" : "text-slate-900"}`}>{ticket.title}</p>
                <span className="shrink-0 text-xs text-slate-400">{ticket.ticketNumber}</span>
              </div>
              <p className="mt-1 text-sm text-slate-500">
                {ticket.priority?.name ?? "—"} • {ticket.location?.name ?? "—"} • {ticket.status?.name ?? ""} •{" "}
                {formatDateTime(ticket.createdAt)}
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
};

export default TicketMiniList;
