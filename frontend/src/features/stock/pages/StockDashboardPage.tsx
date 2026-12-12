import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, BarChart3, ClipboardList, RefreshCw, ShoppingCart, Wrench } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { PageHeader } from "../components/Pills";
import { formatDate, formatPrice, formatQty } from "../utils/labels";
import type { StockDashboard } from "../types/stock.types";

const Kpi = ({ label, value, to, tone = "neutral", hint }: { label: string; value: ReactNode; to?: string; tone?: "neutral" | "warn" | "danger" | "ok"; hint?: string }) => {
  const colors = {
    neutral: "text-[#13234b]",
    ok: "text-emerald-700",
    warn: "text-amber-700",
    danger: "text-red-700",
  };
  const body = (
    <Card className={`h-full p-4 transition ${to ? "hover:shadow-md" : ""}`}>
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{label}</p>
      <p className={`mt-2 text-3xl font-semibold ${colors[tone]}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </Card>
  );
  return to ? <Link to={to} className="block">{body}</Link> : body;
};

const Section = ({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) => (
  <section className="space-y-3">
    <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-500">{icon} {title}</h2>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{children}</div>
  </section>
);

/** Tableau de bord du magasin : ce qui demande une action aujourd'hui, puis l'activité du mois. */
const StockDashboardPage = () => {
  const { meta, can } = useStockMeta();
  const [data, setData] = useState<StockDashboard | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await stockApi.dashboard());
      setError("");
    } catch (err) {
      setError(stockErrorMessage(err, "Impossible de charger le tableau de bord."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  if (meta && !can("VIEW_REPORTS")) return <ErrorState title="Accès refusé" message="Le tableau de bord du magasin est réservé aux responsables." />;
  if (error && !data) return <ErrorState title="Tableau de bord" message={error} />;
  if (!data) return <div className="grid min-h-[40vh] place-items-center"><Spinner className="h-8 w-8" /></div>;

  const { kpis } = data;
  const currency = meta?.currency ?? "TND";
  const maxDay = Math.max(1, ...data.activity.map((day) => day.issues + day.receipts + day.returns));
  const tone = (value: number, level: "warn" | "danger" = "warn") => (value > 0 ? level : "ok");

  return (
    <div className="space-y-8">
      <PageHeader
        title="Tableau de bord du magasin"
        subtitle={`Mis à jour le ${formatDate(data.generatedAt)}`}
        actions={
          <>
            <Link to="/stocks/reports"><Button variant="secondary" className="rounded-full px-5 py-3"><BarChart3 size={16} className="mr-2" /> Rapports</Button></Link>
            <Button className="rounded-full px-5 py-3" disabled={loading} onClick={() => void load()}><RefreshCw size={16} className="mr-2" /> Actualiser</Button>
          </>
        }
      />

      <Section icon={<AlertTriangle size={16} />} title="Alertes stock">
        <Kpi label="Critiques en rupture / sous le minimum" value={kpis.criticalAlerts} tone={tone(kpis.criticalAlerts, "danger")} to="/stocks" />
        <Kpi label="Sous le seuil de réappro" value={kpis.lowStock} tone={tone(kpis.lowStock)} to="/stocks/replenishment" />
        <Kpi label="Lots périmés en stock" value={kpis.expiredLots} tone={tone(kpis.expiredLots, "danger")} hint="à rebuter ou mettre en quarantaine" />
        <Kpi label="Lots périmés sous 30 jours" value={kpis.expiringSoonLots} tone={tone(kpis.expiringSoonLots)} />
        <Kpi label="Lignes en quarantaine" value={kpis.quarantineLines} tone={tone(kpis.quarantineLines)} />
      </Section>

      <Section icon={<ShoppingCart size={16} />} title="Achats">
        <Kpi label="Demandes à valider" value={kpis.pendingRequests} tone={tone(kpis.pendingRequests)} to="/stocks/replenishment" />
        <Kpi label="Bons à valider" value={kpis.ordersToApprove} tone={tone(kpis.ordersToApprove)} to="/stocks/purchase-orders" />
        <Kpi label="Livraisons en retard" value={kpis.lateOrders} tone={tone(kpis.lateOrders, "danger")} to="/stocks/purchase-orders" />
        {kpis.stockValue !== null && (
          <Kpi
            label="Valeur du stock"
            value={<span className="text-2xl">{formatPrice(kpis.stockValue, currency)}</span>}
            hint={kpis.itemsWithoutCost ? `${kpis.itemsWithoutCost} article(s) sans prix` : undefined}
            to="/stocks/reports?type=valuation"
          />
        )}
        <Kpi label="Articles actifs" value={kpis.activeItems} to="/stocks" />
      </Section>

      <Section icon={<Wrench size={16} />} title="Interventions et outillage">
        <Kpi label="Réservations ouvertes" value={kpis.openReservations} to="/stocks/work-orders" />
        <Kpi label="Prêts d’outils en retard" value={kpis.overdueLoans} tone={tone(kpis.overdueLoans, "danger")} to="/stocks/tools" />
        <Kpi label="Contrôles d’outils à faire" value={kpis.inspectionsDue} tone={tone(kpis.inspectionsDue)} to="/stocks/tools" />
      </Section>

      <Section icon={<ClipboardList size={16} />} title="Inventaires">
        <Kpi label="Inventaires en cours" value={kpis.activeCounts} to="/stocks/counts" />
        <Kpi
          label="Articles à recompter"
          value={kpis.itemsDueForCount}
          tone={tone(kpis.itemsDueForCount)}
          hint={`critiques ${data.countFrequencyDays.CRITICAL} j · importants ${data.countFrequencyDays.IMPORTANT} j · normaux ${data.countFrequencyDays.NORMAL} j`}
          to="/stocks/counts"
        />
      </Section>

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card className="p-5">
          <h2 className="text-lg font-semibold text-[#13234b]">Activité des 30 derniers jours</h2>
          <div className="mt-2 flex gap-4 text-xs text-slate-500">
            <span className="flex items-center gap-1"><span className="h-2 w-3 rounded bg-[#13234b]" /> Sorties</span>
            <span className="flex items-center gap-1"><span className="h-2 w-3 rounded bg-emerald-500" /> Réceptions</span>
            <span className="flex items-center gap-1"><span className="h-2 w-3 rounded bg-amber-400" /> Retours</span>
          </div>
          <div className="mt-4 flex h-44 items-end gap-1" role="img" aria-label="Nombre de mouvements par jour">
            {data.activity.map((day) => (
              <div
                key={day.day}
                className="flex flex-1 flex-col-reverse overflow-hidden rounded-t"
                style={{ height: `${((day.issues + day.receipts + day.returns) / maxDay) * 100}%`, minHeight: 2 }}
                title={`${new Date(`${day.day}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })} : ${day.issues} sortie(s), ${day.receipts} réception(s), ${day.returns} retour(s)${day.issueValue ? ` · ${formatPrice(day.issueValue, currency)}` : ""}`}
              >
                <div className="bg-[#13234b]" style={{ flexGrow: day.issues }} />
                <div className="bg-emerald-500" style={{ flexGrow: day.receipts }} />
                <div className="bg-amber-400" style={{ flexGrow: day.returns }} />
                {day.issues + day.receipts + day.returns === 0 && <div className="flex-1 bg-slate-100" />}
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-xs text-slate-400">
            <span>{new Date(`${data.activity[0].day}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })}</span>
            <span>aujourd’hui</span>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-lg font-semibold text-[#13234b]">Plus consommés (30 j)</h2>
          {data.topConsumed.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Aucune sortie sur la période.</p>
          ) : (
            <ol className="mt-3 space-y-2 text-sm">
              {data.topConsumed.map((row, index) => (
                <li key={row.itemId} className="flex items-center justify-between gap-3">
                  <Link to={`/stocks/items/${row.itemId}`} className="min-w-0 truncate text-slate-700 hover:underline">{index + 1}. {row.name}</Link>
                  <span className="whitespace-nowrap text-right font-semibold text-[#13234b]">
                    {formatQty(row.quantity, row.unit)}
                    {row.value !== null && <span className="block text-xs font-normal text-slate-400">{formatPrice(row.value, currency)}</span>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="text-lg font-semibold text-[#13234b]">Articles critiques à traiter</h2>
        {data.criticalItems.length === 0 ? (
          <p className="mt-3 text-sm text-emerald-700">Aucun article critique en rupture ni sous son minimum.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {data.criticalItems.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                <Link to={`/stocks/items/${item.id}`} className="font-medium text-[#13234b] hover:underline">
                  {item.name} <span className="text-xs font-normal text-slate-400">{item.sku}</span>
                </Link>
                <span className={item.available === 0 ? "font-semibold text-red-700" : "text-amber-700"}>
                  {item.available === 0 ? "rupture" : `${formatQty(item.available, item.unit)} / min ${formatQty(item.minQty)}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
};

export default StockDashboardPage;
