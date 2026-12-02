import Card from "../../../shared/components/ui/Card";
import Button from "../../../shared/components/ui/Button";
import StatusPill from "./StatusPill";
import { ORDER_TRANSITIONS, type LiveOrder, type OrderStatus } from "../types/services.types";
import {
  ORDER_ACTION_LABELS,
  ORDER_STATUS_META,
  formatMoney,
  minutesSince,
  personName,
} from "../utils/labels";

const COLUMNS: OrderStatus[] = ["NEW", "PREPARING", "READY", "DELIVERING"];

interface Props {
  orders: LiveOrder[];
  busyId: number | null;
  onChangeStatus: (order: LiveOrder, status: OrderStatus) => void;
  onMarkPaid: (order: LiveOrder) => void;
}

const LiveOrdersBoard = ({ orders, busyId, onChangeStatus, onMarkPaid }: Props) => (
  <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
    {COLUMNS.map((column) => {
      const columnOrders = orders.filter((order) => order.status === column);
      return (
        <Card key={column} className="flex min-h-[220px] flex-col p-4">
          <div className="mb-3 flex items-center justify-between">
            <StatusPill {...ORDER_STATUS_META[column]} />
            <span className="text-sm font-semibold text-slate-400">{columnOrders.length}</span>
          </div>

          {columnOrders.length === 0 ? (
            <p className="mt-6 text-center text-sm text-slate-300">Aucune commande</p>
          ) : (
            <ul className="space-y-3">
              {columnOrders.map((order) => {
                const waiting = minutesSince(order.createdAt);
                const next = ORDER_TRANSITIONS[order.status].filter((status) => status !== "CANCELLED");
                return (
                  <li key={order.id} className="rounded-2xl border border-slate-100 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#13234b]">
                          Ch. {order.roomNumber ?? "—"} · {personName(order.user)}
                        </p>
                        <p className="text-xs text-slate-400">{order.orderNumber}</p>
                      </div>
                      <span className={`text-xs font-semibold ${waiting > 30 ? "text-red-600" : "text-slate-500"}`}>
                        {waiting} min
                      </span>
                    </div>

                    <ul className="mt-2 space-y-0.5 text-xs text-slate-600">
                      {order.lines.map((line) => (
                        <li key={line.id}>{line.quantity} × {line.item.name}</li>
                      ))}
                    </ul>
                    {order.comment && <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">{order.comment}</p>}

                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">{formatMoney(order.totalAmount)}</span>
                      {order.isPaid ? (
                        <span className="font-semibold text-emerald-600">Réglée</span>
                      ) : (
                        <button type="button" className="font-semibold text-[#13234b] underline-offset-2 hover:underline disabled:opacity-50" disabled={busyId === order.id} onClick={() => onMarkPaid(order)}>
                          Marquer réglée
                        </button>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {next.map((status) => (
                        <Button key={status} className="px-3 py-1.5 text-xs" disabled={busyId === order.id} onClick={() => onChangeStatus(order, status)}>
                          {ORDER_ACTION_LABELS[status]}
                        </Button>
                      ))}
                      <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={busyId === order.id} onClick={() => onChangeStatus(order, "CANCELLED")}>
                        Annuler
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      );
    })}
  </div>
);

export default LiveOrdersBoard;
