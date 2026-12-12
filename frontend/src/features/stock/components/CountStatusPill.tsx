import { COUNT_STATUS_META } from "../utils/labels";

export const CountStatusPill = ({ value }: { value: string }) => {
  const meta = COUNT_STATUS_META[value] ?? { label: value, className: "bg-slate-100 text-slate-600" };
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${meta.className}`}>{meta.label}</span>;
};

export const ProgressBar = ({ done, total }: { done: number; total: number }) => {
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full ${percent === 100 ? "bg-emerald-500" : "bg-sky-500"}`} style={{ width: `${percent}%` }} />
      </div>
      <span className="text-xs text-slate-400">{done} / {total} ligne(s) · {percent} %</span>
    </div>
  );
};
