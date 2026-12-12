import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Download } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import { selectClass } from "../utils/formStyles";
import { CRITICALITY_META, downloadCsv, formatPrice, formatQty, frDay, isoDay } from "../utils/labels";
import type { StockCategory, StockReportResult, StockReportType, Warehouse } from "../types/stock.types";

type Row = Record<string, unknown>;
interface Column {
  key: string;
  label: string;
  kind?: "qty" | "money" | "date" | "text" | "item" | "criticality";
}

const REPORTS: { type: StockReportType; label: string; help: string; period: boolean; costs?: boolean }[] = [
  { type: "consumption", label: "Consommation", help: "Sorties, retours et rebuts par article sur la période (annulations exclues).", period: true },
  { type: "valuation", label: "Valorisation", help: "Valeur du stock présent : quantité × coût du lot ou de l’article.", period: false, costs: true },
  { type: "dormant", label: "Stock dormant", help: "Articles en stock sans aucune sortie depuis N jours : candidats au déstockage.", period: false },
  { type: "variances", label: "Écarts d’inventaire", help: "Écarts validés lors des inventaires de la période.", period: true },
];

const COLUMNS: Record<StockReportType, Column[]> = {
  consumption: [
    { key: "name", label: "Article", kind: "item" },
    { key: "category", label: "Catégorie" },
    { key: "issued", label: "Sorti", kind: "qty" },
    { key: "returned", label: "Retourné", kind: "qty" },
    { key: "net", label: "Consommé", kind: "qty" },
    { key: "scrapped", label: "Rebuté", kind: "qty" },
    { key: "tickets", label: "Tickets" },
    { key: "value", label: "Valeur", kind: "money" },
  ],
  valuation: [
    { key: "name", label: "Article", kind: "item" },
    { key: "category", label: "Catégorie" },
    { key: "warehouse", label: "Magasin" },
    { key: "available", label: "Disponible", kind: "qty" },
    { key: "quarantine", label: "Quarantaine", kind: "qty" },
    { key: "value", label: "Valeur", kind: "money" },
  ],
  dormant: [
    { key: "name", label: "Article", kind: "item" },
    { key: "category", label: "Catégorie" },
    { key: "criticality", label: "Criticité", kind: "criticality" },
    { key: "onHand", label: "En stock", kind: "qty" },
    { key: "lastIssueAt", label: "Dernière sortie", kind: "date" },
    { key: "value", label: "Valeur", kind: "money" },
  ],
  variances: [
    { key: "countNumber", label: "Inventaire" },
    { key: "postedAt", label: "Validé le", kind: "date" },
    { key: "name", label: "Article", kind: "item" },
    { key: "bin", label: "Emplacement" },
    { key: "lot", label: "Lot / série" },
    { key: "expected", label: "Attendu", kind: "qty" },
    { key: "counted", label: "Compté", kind: "qty" },
    { key: "delta", label: "Écart", kind: "qty" },
    { key: "value", label: "Valeur", kind: "money" },
  ],
};

const isReport = (value: string | null): value is StockReportType => REPORTS.some((report) => report.type === value);

/** Rapports du magasin, exportables en CSV (Excel). */
const StockReportsPage = () => {
  const { meta, can } = useStockMeta();
  const showCosts = can("VIEW_COSTS");
  const [params, setParams] = useSearchParams();
  const type: StockReportType = isReport(params.get("type")) ? (params.get("type") as StockReportType) : "consumption";
  const [from, setFrom] = useState(isoDay(-29));
  const [to, setTo] = useState(isoDay(0));
  const [days, setDays] = useState("180");
  const [warehouseId, setWarehouseId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [categories, setCategories] = useState<StockCategory[]>([]);
  const [result, setResult] = useState<StockReportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const report = REPORTS.find((candidate) => candidate.type === type) ?? REPORTS[0];
  const columns = COLUMNS[type].filter((column) => column.kind !== "money" || showCosts);

  useEffect(() => {
    stockApi.listWarehouses(true).then(setWarehouses).catch(() => undefined);
    stockApi.listCategories().then(setCategories).catch(() => undefined);
  }, []);

  // Fonction simple (pas de useCallback) : le compilateur React gère la mémoïsation.
  const run = async () => {
    if (report.costs && !showCosts) return;
    setLoading(true);
    setMessage(null);
    try {
      setResult(
        await stockApi.report(type, {
          ...(report.period ? { from, to } : {}),
          ...(type === "dormant" ? { days: Number(days) || 180 } : {}),
          warehouseId: warehouseId ? Number(warehouseId) : undefined,
          categoryId: categoryId ? Number(categoryId) : undefined,
        }),
      );
    } catch (err) {
      setResult(null);
      setMessage({ type: "error", text: stockErrorMessage(err, "Rapport impossible.") });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void run(), 0);
    return () => window.clearTimeout(timer);
    // Relancé au changement de rapport ; les filtres s'appliquent avec le bouton.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  const cell = (row: Row, column: Column) => {
    const value = row[column.key];
    switch (column.kind) {
      case "qty":
        return formatQty(value as number, column.key === "net" || column.key === "onHand" || column.key === "available" ? (row.unit as string) : undefined);
      case "money":
        return value === null || value === undefined ? "—" : formatPrice(value as number, meta?.currency);
      case "date":
        return value ? frDay(value as string) : "jamais";
      case "criticality":
        return CRITICALITY_META[value as string]?.label ?? (value as string);
      case "item":
        return (
          <Link to={`/stocks/items/${row.itemId as number}`} className="font-medium text-[#13234b] hover:underline">
            {value as string} <span className="block text-xs font-normal text-slate-400">{row.sku as string}</span>
          </Link>
        );
      default:
        return value === null || value === undefined || value === "" ? "—" : String(value);
    }
  };

  const exportCsv = () => {
    if (!result) return;
    const headers = columns.flatMap((column) => (column.kind === "item" ? ["Référence", "Article", "Unité"] : [column.label]));
    const rows = result.lines.map((row) =>
      columns.flatMap((column) => {
        const value = row[column.key];
        if (column.kind === "item") return [row.sku as string, value as string, row.unit as string];
        if (column.kind === "date") return [value ? frDay(value as string) : ""];
        if (column.kind === "criticality") return [CRITICALITY_META[value as string]?.label ?? (value as string)];
        return [value as string | number | null];
      }),
    );
    const suffix = report.period ? `${from}_${to}` : isoDay(0);
    downloadCsv(`magasin-${type}-${suffix}.csv`, headers, rows);
  };

  if (meta && !can("VIEW_REPORTS")) return <ErrorState title="Accès refusé" message="Les rapports du magasin sont réservés aux responsables." />;

  const totals = result?.totals ?? {};
  const money = (key: string) => (typeof totals[key] === "number" ? formatPrice(totals[key] as number, meta?.currency) : null);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rapports magasin"
        subtitle={report.help}
        actions={<Button variant="secondary" className="rounded-full px-5 py-3" disabled={!result?.lines.length} onClick={exportCsv}><Download size={16} className="mr-2" /> Export CSV</Button>}
      />

      <div className="flex flex-wrap gap-2">
        {REPORTS.filter((candidate) => !candidate.costs || showCosts).map((candidate) => (
          <button
            key={candidate.type}
            type="button"
            className={`rounded-full px-4 py-2 text-sm font-semibold ${candidate.type === type ? "bg-[#13234b] text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
            onClick={() => {
              setResult(null);
              setParams({ type: candidate.type });
            }}
          >
            {candidate.label}
          </button>
        ))}
      </div>

      <Card className="grid gap-4 p-5 md:grid-cols-5 md:items-end">
        {report.period && (
          <>
            <Input label="Du" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            <Input label="Au" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </>
        )}
        {type === "dormant" && <Input label="Sans sortie depuis (jours)" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />}
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Magasin</label>
          <select className={selectClass} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
            <option value="">Tous</option>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Catégorie</label>
          <select className={selectClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Toutes</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.parentId ? "— " : ""}{c.name}</option>)}
          </select>
        </div>
        <Button className="h-[52px]" disabled={loading} onClick={() => void run()}>{loading ? "Calcul…" : "Afficher"}</Button>
      </Card>
      <Feedback message={message} />

      {result && (
        <div className="flex flex-wrap gap-3 text-sm">
          <span className="rounded-full bg-white px-4 py-2 text-slate-600">{result.lines.length} ligne(s)</span>
          {money("value") && <span className="rounded-full bg-white px-4 py-2 font-semibold text-[#13234b]">Total : {money("value")}</span>}
          {money("gainValue") && <span className="rounded-full bg-emerald-50 px-4 py-2 text-emerald-800">Trouvé : {money("gainValue")}</span>}
          {money("lossValue") && <span className="rounded-full bg-red-50 px-4 py-2 text-red-700">Manquant : {money("lossValue")}</span>}
          {typeof totals.missingCost === "number" && totals.missingCost > 0 && (
            <span className="rounded-full bg-amber-50 px-4 py-2 text-amber-800">{totals.missingCost} ligne(s) sans prix (comptées à 0)</span>
          )}
          {Array.isArray(totals.byWarehouse) &&
            (totals.byWarehouse as { warehouse: string; value: number }[]).map((entry) => (
              <span key={entry.warehouse} className="rounded-full bg-white px-4 py-2 text-slate-600">{entry.warehouse} : {formatPrice(entry.value, meta?.currency)}</span>
            ))}
        </div>
      )}

      <Card className="p-5">
        {loading && !result ? (
          <div className="grid min-h-[20vh] place-items-center"><Spinner className="h-6 w-6" /></div>
        ) : !result || result.lines.length === 0 ? (
          <EmptyState title="Rien à afficher" message="Aucune donnée pour ces critères." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-400">
                <tr>{columns.map((column) => <th key={column.key} className="py-2 pr-3">{column.label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.lines.map((row, index) => (
                  <tr key={index}>
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={`py-2 pr-3 ${column.key === "delta" ? ((row.delta as number) < 0 ? "font-semibold text-red-700" : "font-semibold text-emerald-700") : ""}`}
                      >
                        {cell(row, column)}
                      </td>
                    ))}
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

export default StockReportsPage;
