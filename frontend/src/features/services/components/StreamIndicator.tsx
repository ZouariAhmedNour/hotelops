import type { StreamStatus } from "../hooks/useServiceStream";

const META: Record<StreamStatus, { label: string; dot: string; text: string }> = {
  live: { label: "En direct", dot: "bg-emerald-500", text: "text-emerald-700" },
  connecting: { label: "Connexion…", dot: "bg-amber-400", text: "text-amber-700" },
  offline: { label: "Hors ligne — actualisation toutes les 60 s", dot: "bg-slate-400", text: "text-slate-500" },
};

const StreamIndicator = ({ status }: { status: StreamStatus }) => {
  const meta = META[status];
  return (
    <span className={`inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-semibold shadow-sm ${meta.text}`}>
      <span className="relative flex h-2.5 w-2.5">
        {status === "live" && (
          <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${meta.dot}`} />
        )}
        <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${meta.dot}`} />
      </span>
      {meta.label}
    </span>
  );
};

export default StreamIndicator;
