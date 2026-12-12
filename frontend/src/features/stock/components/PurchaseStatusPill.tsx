import { PURCHASE_ORDER_STATUS_META, PURCHASE_REQUEST_STATUS_META } from "../utils/labels";

const pill = (meta: { label: string; className: string } | undefined, fallback: string) => (
  <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${meta?.className ?? "bg-slate-100 text-slate-600"}`}>
    {meta?.label ?? fallback}
  </span>
);

export const RequestStatusPill = ({ value }: { value: string }) => pill(PURCHASE_REQUEST_STATUS_META[value], value);
export const OrderStatusPill = ({ value }: { value: string }) => pill(PURCHASE_ORDER_STATUS_META[value], value);
