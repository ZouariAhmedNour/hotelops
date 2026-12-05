import type { ReactNode } from "react";
import { CRITICALITY_META, STATUS_META } from "../utils/labels";

export const CriticalityPill = ({ value }: { value: string }) => {
  const meta = CRITICALITY_META[value] ?? CRITICALITY_META.NORMAL;
  return (
    <span title={meta.hint} className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${meta.className}`}>
      {meta.label}
    </span>
  );
};

export const StatusPill = ({ value, archived }: { value: string; archived?: boolean }) => {
  if (archived) {
    return <span className="inline-flex rounded-full bg-slate-800 px-2.5 py-1 text-xs font-semibold text-white">Archivé</span>;
  }
  const meta = STATUS_META[value] ?? STATUS_META.ACTIVE;
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${meta.className}`}>{meta.label}</span>;
};

export const PageHeader = ({ kicker, title, subtitle, actions }: { kicker?: string; title: string; subtitle?: string; actions?: ReactNode }) => (
  <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">{kicker ?? "Magasin de maintenance"}</p>
      <h1 className="mt-2 text-4xl font-semibold text-[#13234b]">{title}</h1>
      {subtitle && <p className="mt-2 text-slate-500">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
  </div>
);

export const Feedback = ({ message }: { message: { type: "ok" | "error"; text: string } | null }) =>
  message ? (
    <div role="status" className={`rounded-2xl px-4 py-3 text-sm ${message.type === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
      {message.text}
    </div>
  ) : null;
