import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Download, Smartphone } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import { CountStatusPill, ProgressBar } from "../components/CountStatusPill";
import { selectClass } from "../utils/formStyles";
import { downloadCsv, formatDate, formatPrice, formatQty, lotLabel, personName } from "../utils/labels";
import type { PersonRef, StockCountDetail, StockCountLine } from "../types/stock.types";

type Filter = "all" | "variance" | "pending";

/** Détail d'un inventaire : avancement, écarts ligne par ligne, validation. */
const StockCountDetailPage = () => {
  const { id } = useParams();
  const countId = Number(id);
  const { meta, can } = useStockMeta();
  const manage = can("MANAGE_COUNTS");
  const [count, setCount] = useState<StockCountDetail | null>(null);
  const [lines, setLines] = useState<StockCountLine[] | null>(null);
  const [error, setError] = useState("");
  const [binId, setBinId] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [agents, setAgents] = useState<PersonRef[]>([]);

  const load = useCallback(async () => {
    try {
      const [detail, rows] = await Promise.all([
        stockApi.getCount(countId),
        stockApi.countLines(countId, { binId: binId ? Number(binId) : undefined, pending: filter === "pending" || undefined }),
      ]);
      setCount(detail);
      setLines(rows);
    } catch (err) {
      setError(stockErrorMessage(err, "Inventaire introuvable."));
    }
  }, [countId, binId, filter]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (manage) stockApi.countAssignees().then(setAgents).catch(() => undefined);
  }, [manage]);

  const visible = useMemo(
    () => (lines ?? []).filter((line) => filter !== "variance" || (line.delta !== null && line.delta !== 0)),
    [lines, filter],
  );

  const act = async (run: () => Promise<unknown>, text: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await run();
      setMessage({ type: "ok", text });
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Action impossible.") });
    } finally {
      setBusy(false);
      void load();
    }
  };

  const exportCsv = () => {
    if (!count || !lines) return;
    downloadCsv(
      `${count.number}.csv`,
      ["Emplacement", "Référence", "Article", "Lot / n° de série", "Attendu", "Stock au comptage", "Compté", "Écart", "Valeur écart", "Compté par", "Commentaire"],
      lines.map((line) => [
        line.bin.label,
        line.item.sku,
        line.item.name,
        line.lot ? lotLabel(line.lot) : "",
        line.expectedQty === null ? "" : Number(line.expectedQty),
        line.systemQtyAtCount === null ? "" : Number(line.systemQtyAtCount),
        line.countedQty === null ? "" : Number(line.countedQty),
        line.delta,
        line.deltaValue,
        line.countedBy ? personName(line.countedBy) : "",
        line.notes ?? "",
      ]),
    );
  };

  if (meta && !can("COUNT_STOCK")) return <ErrorState title="Accès refusé" message="Les inventaires sont réservés à l’équipe de maintenance." />;
  if (error) return <ErrorState title="Inventaire" message={error} />;
  if (!count || !lines) return <div className="grid min-h-[40vh] place-items-center"><Spinner className="h-8 w-8" /></div>;

  const pending = count.progress.lines - count.progress.counted;

  return (
    <div className="space-y-6">
      <Link to="/stocks/counts" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-[#13234b]">
        <ArrowLeft size={14} /> Inventaires
      </Link>
      <PageHeader
        kicker={`Inventaire · ${count.bin ? count.bin.label : count.warehouse.name}`}
        title={`${count.number} · ${count.title}`}
        subtitle={[
          count.category ? `Catégorie ${count.category.name}` : null,
          count.onlyDue ? "inventaire tournant" : null,
          count.isBlind ? "comptage à l’aveugle" : null,
        ].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            {manage && <Button variant="secondary" onClick={exportCsv}><Download size={16} className="mr-2" /> Export</Button>}
            {manage && count.status === "OPEN" && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  if (pending > 0) return setMessage({ type: "error", text: `${pending} ligne(s) restent à compter (saisissez 0 si l’article est absent).` });
                  void act(() => stockApi.submitCount(count.id, count.version), "Comptage terminé : vérifiez les écarts puis validez.");
                }}
              >
                Terminer le comptage
              </Button>
            )}
            {manage && count.status === "SUBMITTED" && (
              <>
                <Button variant="secondary" disabled={busy} onClick={() => void act(() => stockApi.reopenCount(count.id, count.version), "Inventaire renvoyé en comptage.")}>
                  Recompter
                </Button>
                <Button
                  disabled={busy}
                  onClick={() => {
                    const value = count.varianceValue !== null ? ` (${formatPrice(count.varianceValue, meta?.currency)})` : "";
                    if (!window.confirm(`Valider ${count.number} ? ${count.progress.withVariance} écart(s)${value} vont corriger le stock. Cette action crée des ajustements tracés.`)) return;
                    void act(() => stockApi.postCount(count.id, count.version), "Inventaire validé : chaque écart a créé un ajustement de stock.");
                  }}
                >
                  Valider les écarts
                </Button>
              </>
            )}
            {manage && ["OPEN", "SUBMITTED"].includes(count.status) && (
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => {
                  const reason = window.prompt(`Annuler ${count.number} : motif ?`);
                  if (reason === null) return;
                  if (reason.trim().length < 3) return setMessage({ type: "error", text: "Motif d’au moins 3 caractères." });
                  void act(() => stockApi.cancelCount(count.id, count.version, reason.trim()), "Inventaire annulé, le stock n’a pas été modifié.");
                }}
              >
                Annuler
              </Button>
            )}
          </>
        }
      />
      <Feedback message={message} />

      <div className="grid gap-4 md:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Statut</p>
          <div className="mt-2"><CountStatusPill value={count.status} /></div>
        </Card>
        <Card className="p-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Avancement</p>
          <ProgressBar done={count.progress.counted} total={count.progress.lines} />
        </Card>
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Écarts</p>
          <p className="mt-2 text-2xl font-semibold text-[#13234b]">{count.expectedHidden ? "—" : count.progress.withVariance}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Valeur des écarts</p>
          <p className={`mt-2 text-2xl font-semibold ${count.varianceValue !== null && count.varianceValue < 0 ? "text-red-700" : "text-[#13234b]"}`}>
            {count.varianceValue === null ? "—" : formatPrice(count.varianceValue, meta?.currency)}
          </p>
        </Card>
      </div>

      <Card className="space-y-1 p-5 text-sm text-slate-600">
        <p>Lancé le {formatDate(count.createdAt)} par {personName(count.createdBy)}</p>
        <div className="flex flex-wrap items-center gap-2 py-1">
          <Smartphone size={14} className="text-sky-700" />
          <span className="font-medium text-sky-800">
            {count.assignedTo ? `Comptage confié à ${personName(count.assignedTo)} (application mobile)` : "Aucun agent assigné"}
          </span>
          {manage && count.status === "OPEN" && agents.length > 0 && (
            <select
              className={`${selectClass} md:w-64`}
              aria-label="Réattribuer le comptage"
              value={count.assignedTo?.id ?? ""}
              disabled={busy}
              onChange={(e) => {
                const agentId = Number(e.target.value);
                if (!agentId || agentId === count.assignedTo?.id) return;
                void act(() => stockApi.assignCount(count.id, count.version, agentId), "Inventaire réattribué : il apparaît dans l’application mobile de l’agent.");
              }}
            >
              {!count.assignedTo && <option value="">Choisir un agent…</option>}
              {agents.map((agent) => <option key={agent.id} value={agent.id}>{personName(agent)}</option>)}
            </select>
          )}
        </div>
        {count.submittedAt && <p>Comptage terminé le {formatDate(count.submittedAt)} par {personName(count.submittedBy)}</p>}
        {count.postedAt && <p>Validé le {formatDate(count.postedAt)} par {personName(count.postedBy)}</p>}
        {count.cancelledAt && <p>Annulé le {formatDate(count.cancelledAt)} par {personName(count.cancelledBy)} : {count.cancelReason}</p>}
        {count.notes && <p className="italic">Consignes : {count.notes}</p>}
        {count.expectedHidden && <p className="font-medium text-sky-700">Comptage à l’aveugle : les quantités attendues seront visibles une fois le comptage terminé.</p>}
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-[#13234b]">Lignes</h2>
          <div className="flex flex-wrap gap-3">
            <select className={`${selectClass} md:w-72`} value={binId} onChange={(e) => setBinId(e.target.value)}>
              <option value="">Tous les emplacements</option>
              {count.bins.map((bin) => <option key={bin.id} value={bin.id}>{bin.label}</option>)}
            </select>
            <select className={`${selectClass} md:w-56`} value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
              <option value="all">Toutes les lignes</option>
              <option value="pending">Non comptées</option>
              {!count.expectedHidden && <option value="variance">Avec écart</option>}
            </select>
          </div>
        </div>
        {visible.length === 0 ? (
          <EmptyState title="Aucune ligne" message="Aucune ligne ne correspond à ce filtre." />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Article</th>
                  <th className="py-2 pr-3">Emplacement</th>
                  {!count.expectedHidden && <th className="py-2 pr-3">Attendu</th>}
                  {!count.expectedHidden && <th className="py-2 pr-3" title="Stock système au moment de la saisie">Stock au comptage</th>}
                  <th className="py-2 pr-3">Compté</th>
                  {!count.expectedHidden && <th className="py-2 pr-3">Écart</th>}
                  {count.varianceValue !== null && <th className="py-2 pr-3">Valeur</th>}
                  <th className="py-2">Saisie</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((line) => (
                  <tr key={line.id} className={line.delta ? (line.delta < 0 ? "bg-red-50/60" : "bg-emerald-50/60") : ""}>
                    <td className="py-2 pr-3">
                      <Link to={`/stocks/items/${line.item.id}`} className="font-medium text-[#13234b] hover:underline">{line.item.name}</Link>
                      <p className="text-xs text-slate-400">
                        {line.item.sku}
                        {line.lot ? ` · ${lotLabel(line.lot)}` : ""}
                        {line.status === "QUARANTINE" ? " · quarantaine" : ""}
                        {line.isExtra ? " · ajouté sur place" : ""}
                      </p>
                    </td>
                    <td className="py-2 pr-3 text-slate-600">{line.bin.label}</td>
                    {!count.expectedHidden && <td className="py-2 pr-3">{formatQty(line.expectedQty, line.item.unit)}</td>}
                    {!count.expectedHidden && <td className="py-2 pr-3 text-slate-500">{formatQty(line.systemQtyAtCount)}</td>}
                    <td className="py-2 pr-3 font-semibold">{line.countedQty === null ? <span className="font-normal text-amber-700">à compter</span> : formatQty(line.countedQty)}</td>
                    {!count.expectedHidden && (
                      <td className={`py-2 pr-3 font-semibold ${line.delta && line.delta < 0 ? "text-red-700" : line.delta ? "text-emerald-700" : "text-slate-400"}`}>
                        {line.delta === null ? "—" : `${line.delta > 0 ? "+" : ""}${formatQty(line.delta)}`}
                      </td>
                    )}
                    {count.varianceValue !== null && <td className="py-2 pr-3">{line.deltaValue === null ? "—" : formatPrice(line.deltaValue, meta?.currency)}</td>}
                    <td className="py-2 text-xs text-slate-500">
                      {line.countedAt ? `${personName(line.countedBy)} · ${formatDate(line.countedAt)}` : "—"}
                      {line.notes && <span className="block italic">« {line.notes} »</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};

export default StockCountDetailPage;
