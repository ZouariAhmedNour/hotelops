import { Link } from "react-router-dom";

import { MOVEMENT_TYPE_META, REASON_LABELS, formatDate, formatQty, lotLabel, movementSign, personName } from "../utils/labels";
import type { StockMovement } from "../types/stock.types";
import { movementWhere } from "../utils/movementUi";

export const MovementTypePill = ({ type }: { type: string }) => {
  const meta = MOVEMENT_TYPE_META[type] ?? { label: type, className: "bg-slate-100 text-slate-600" };
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${meta.className}`}>{meta.label}</span>;
};

export const MovementQuantity = ({ movement }: { movement: StockMovement }) => {
  const sign = movementSign(movement);
  const color = sign === "+" ? "text-emerald-700" : sign === "−" ? "text-red-700" : "text-slate-600";
  return (
    <span className={`whitespace-nowrap font-semibold ${color}`}>
      {sign} {formatQty(movement.quantity, movement.item.unit)}
    </span>
  );
};

export const MovementDetails = ({ movement, showItem = false }: { movement: StockMovement; showItem?: boolean }) => (
  <div className="min-w-0 text-xs text-slate-500">
    {showItem && (
      <Link to={`/stocks/items/${movement.item.id}`} className="block text-sm font-medium text-[#13234b] hover:underline">
        {movement.item.name} <span className="text-xs font-normal text-slate-400">({movement.item.sku})</span>
      </Link>
    )}
    <p className="text-slate-600">{movementWhere(movement)}</p>
    <p>
      {[
        movement.lot ? lotLabel(movement.lot) : null,
        movement.reason
          ? movement.type === "REVERSAL"
            ? `annule : ${MOVEMENT_TYPE_META[movement.reason]?.label ?? movement.reason} n° ${movement.reversalOfId}`
            : REASON_LABELS[movement.reason] ?? movement.reason
          : null,
        movement.ticket ? `Ticket ${movement.ticket.ticketNumber}` : null,
        movement.asset ? `Équipement ${movement.asset.name}` : null,
        movement.issuedTo ? `remis à ${personName(movement.issuedTo)}` : null,
        movement.purchaseOrder ? `BC ${movement.purchaseOrder.number}` : null,
        movement.supplier ? movement.supplier.name : null,
        movement.reference,
      ]
        .filter(Boolean)
        .join(" · ")}
    </p>
    {movement.notes && <p className="italic">« {movement.notes} »</p>}
    <p>
      {formatDate(movement.createdAt)} · {personName(movement.user)}
      {movement.reversedBy && <span className="ml-1 font-semibold text-slate-700">· annulé le {formatDate(movement.reversedBy.createdAt)}</span>}
    </p>
  </div>
);