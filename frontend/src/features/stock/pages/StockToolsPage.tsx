import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Wrench } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import LendToolModal from "../components/LendToolModal";
import ReturnToolModal from "../components/ReturnToolModal";
import { selectClass } from "../utils/formStyles";
import {
  INSPECTION_STATE_META,
  INSPECTION_TYPE_LABELS,
  LOAN_STATUS_META,
  formatQty,
  frDay,
  isoDay,
  lotLabel,
  personName,
} from "../utils/labels";
import type { Paginated, ToolInspection, ToolLoan, ToolOverview } from "../types/stock.types";

/** Outillage : prêts en cours et en retard, état des outils, contrôles à prévoir. */
const StockToolsPage = () => {
  const { can } = useStockMeta();
  const [status, setStatus] = useState("OUT");
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [loans, setLoans] = useState<Paginated<ToolLoan> | null>(null);
  const [tools, setTools] = useState<ToolOverview[] | null>(null);
  const [due, setDue] = useState<ToolInspection[]>([]);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [lending, setLending] = useState(false);
  const [returning, setReturning] = useState<ToolLoan | null>(null);

  const load = useCallback(async () => {
    try {
      const [loanPage, toolList, dueList] = await Promise.all([
        stockApi.listLoans({ status: status || undefined, mine: mine || undefined, page, limit: 25 }),
        stockApi.listTools(),
        stockApi.dueInspections(),
      ]);
      setLoans(loanPage);
      setTools(toolList);
      setDue(dueList);
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Impossible de charger l’outillage.") });
    }
  }, [status, mine, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const done = (text: string) => {
    setLending(false);
    setReturning(null);
    setMessage({ type: "ok", text });
    void load();
  };

  const extend = async (loan: ToolLoan) => {
    const value = window.prompt("Nouvelle date de retour (AAAA-MM-JJ)", isoDay(7));
    if (value === null) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return setMessage({ type: "error", text: "Date attendue au format AAAA-MM-JJ." });
    try {
      await stockApi.extendLoan(loan.id, value.trim());
      done("Prêt prolongé.");
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Prolongation impossible.") });
    }
  };

  const lost = async (loan: ToolLoan) => {
    const notes = window.prompt(`Déclarer « ${loan.item.name} » perdu : que s’est-il passé ?`);
    if (notes === null) return;
    if (notes.trim().length < 3) return setMessage({ type: "error", text: "Explication d’au moins 3 caractères." });
    try {
      await stockApi.declareToolLost(loan.id, notes.trim());
      done(`${loan.item.name} déclaré perdu.`);
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Action impossible.") });
    }
  };

  const toolChoices = (tools ?? []).map((tool) => ({
    id: tool.item.id,
    sku: tool.item.sku,
    name: tool.item.name,
    unit: tool.item.unit,
    isSerialized: tool.item.isSerialized,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Outillage"
        subtitle="Prêts aux techniciens, retards et contrôles périodiques."
        actions={
          can("ISSUE_STOCK") && (
            <Button className="rounded-full px-5 py-3" onClick={() => setLending(true)}>
              <Wrench size={16} className="mr-2" /> Prêter un outil
            </Button>
          )
        }
      />
      <Feedback message={message} />

      <Card className="p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h2 className="text-lg font-semibold text-[#13234b]">Prêts</h2>
          <div className="flex flex-wrap items-center gap-3">
            <select className={`${selectClass} md:w-56`} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="OUT">En cours</option>
              <option value="OVERDUE">En retard</option>
              <option value="RETURNED">Rendus</option>
              <option value="LOST">Perdus</option>
              <option value="">Tous</option>
            </select>
            <label className="flex items-center gap-2 text-sm text-slate-500">
              <input type="checkbox" checked={mine} onChange={(e) => { setMine(e.target.checked); setPage(1); }} /> Mes emprunts
            </label>
          </div>
        </div>
        {!loans ? (
          <div className="grid min-h-[20vh] place-items-center"><Spinner className="h-6 w-6" /></div>
        ) : loans.items.length === 0 ? (
          <EmptyState title="Aucun prêt" message="Aucun prêt ne correspond à ce filtre." />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Outil</th>
                  <th className="py-2 pr-3">Technicien</th>
                  <th className="py-2 pr-3">Prêté le</th>
                  <th className="py-2 pr-3">Retour prévu</th>
                  <th className="py-2 pr-3">Statut</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loans.items.map((loan) => {
                  const meta = LOAN_STATUS_META[loan.status] ?? LOAN_STATUS_META.OUT;
                  return (
                    <tr key={loan.id} className={loan.isOverdue ? "bg-red-50/60" : ""}>
                      <td className="py-2 pr-3">
                        <Link to={`/stocks/items/${loan.item.id}`} className="font-medium text-[#13234b] hover:underline">{loan.item.name}</Link>
                        <p className="text-xs text-slate-400">
                          {formatQty(loan.quantity, loan.item.unit)}
                          {loan.lot ? ` · ${lotLabel(loan.lot)}` : ""}
                          {loan.ticket ? ` · ticket ${loan.ticket.ticketNumber}` : ""}
                        </p>
                      </td>
                      <td className="py-2 pr-3 text-slate-700">{personName(loan.borrower)}</td>
                      <td className="py-2 pr-3 text-slate-600">{frDay(loan.loanedAt)}</td>
                      <td className={`py-2 pr-3 ${loan.isOverdue ? "font-semibold text-red-700" : "text-slate-600"}`}>
                        {frDay(loan.dueAt)}
                        {loan.isOverdue && <span className="block text-xs">{loan.daysLate} jour(s) de retard</span>}
                      </td>
                      <td className="py-2 pr-3">
                        <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${meta.className}`}>{meta.label}</span>
                        {loan.status === "RETURNED" && loan.returnCondition === "DAMAGED" && <span className="block text-xs text-orange-700">rendu abîmé</span>}
                      </td>
                      <td className="py-2 text-right">
                        {loan.status === "OUT" && (
                          <div className="flex justify-end gap-3 text-xs font-semibold">
                            {can("ISSUE_STOCK") && <button type="button" className="text-[#13234b] hover:underline" onClick={() => setReturning(loan)}>Rendre</button>}
                            {can("MOVE_STOCK") && <button type="button" className="text-slate-500 hover:underline" onClick={() => void extend(loan)}>Prolonger</button>}
                            {can("ADJUST_STOCK") && <button type="button" className="text-slate-500 hover:text-red-700 hover:underline" onClick={() => void lost(loan)}>Perdu</button>}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {loans.meta.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-end gap-3 text-sm text-slate-500">
                <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Précédent</Button>
                <span>Page {loans.meta.page} / {loans.meta.totalPages}</span>
                <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={page >= loans.meta.totalPages} onClick={() => setPage((p) => p + 1)}>Suivant</Button>
              </div>
            )}
          </div>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <h2 className="text-lg font-semibold text-[#13234b]">Outils</h2>
          {!tools ? (
            <div className="grid min-h-[20vh] place-items-center"><Spinner className="h-6 w-6" /></div>
          ) : tools.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">Aucun article de type « Outil » ou « Équipement réutilisable » dans le catalogue.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Outil</th>
                    <th className="py-2 pr-3 text-right">Au magasin</th>
                    <th className="py-2 pr-3 text-right">En prêt</th>
                    <th className="py-2 pr-3">Contrôle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tools.map((tool) => {
                    const meta = INSPECTION_STATE_META[tool.inspection.state] ?? INSPECTION_STATE_META.NONE;
                    return (
                      <tr key={tool.item.id}>
                        <td className="py-2 pr-3">
                          <Link to={`/stocks/items/${tool.item.id}`} className="font-medium text-[#13234b] hover:underline">{tool.item.name}</Link>
                          <p className="text-xs text-slate-400">{tool.item.sku}</p>
                        </td>
                        <td className="py-2 pr-3 text-right">
                          {formatQty(tool.available, tool.item.unit)}
                          {tool.quarantine > 0 && <span className="block text-xs text-orange-700">+ {formatQty(tool.quarantine)} en quarantaine</span>}
                        </td>
                        <td className="py-2 pr-3 text-right">
                          {formatQty(tool.onLoan, tool.item.unit)}
                          {tool.overdueLoans > 0 && <span className="block text-xs font-semibold text-red-700">{tool.overdueLoans} en retard</span>}
                        </td>
                        <td className="py-2 pr-3">
                          <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${meta.className}`}>{meta.label}</span>
                          {tool.inspection.nextDueAt && <span className="block text-xs text-slate-500">prochain : {frDay(tool.inspection.nextDueAt)}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="text-lg font-semibold text-[#13234b]">Contrôles à prévoir</h2>
          {due.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">Aucun contrôle échu ou dû dans les 30 jours.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {due.map((row) => {
                const meta = INSPECTION_STATE_META[row.state] ?? INSPECTION_STATE_META.NONE;
                return (
                  <li key={row.id} className="py-2 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      {row.item ? (
                        <Link to={`/stocks/items/${row.item.id}`} className="font-medium text-[#13234b] hover:underline">{row.item.name}</Link>
                      ) : (
                        <span>—</span>
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${meta.className}`}>{meta.label}</span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {INSPECTION_TYPE_LABELS[row.type] ?? row.type}
                      {row.lot ? ` · ${lotLabel(row.lot)}` : ""}
                      {row.nextDueAt ? ` · échéance ${frDay(row.nextDueAt)}` : ""}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {lending && <LendToolModal tools={toolChoices} onClose={() => setLending(false)} onDone={done} />}
      {returning && <ReturnToolModal loan={returning} onClose={() => setReturning(null)} onDone={done} />}
    </div>
  );
};

export default StockToolsPage;
