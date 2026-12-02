import StatCard from "../../dashboard/components/StatCard";
import Card from "../../../shared/components/ui/Card";
import type { ServiceKpis } from "../types/services.types";
import { DOMAIN_LABELS, formatMoney } from "../utils/labels";

const ServiceKpiGrid = ({ kpis }: { kpis: ServiceKpis }) => {
  const maxOrders = Math.max(1, ...kpis.last7Days.map((day) => day.orders));
  const domains = Object.entries(kpis.bookings.todayByDomain).filter(([, count]) => (count ?? 0) > 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Commandes en cours"
          value={kpis.orders.active}
          helper={`${kpis.orders.today} commande(s) aujourd'hui`}
          variant={kpis.orders.active > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Réservations à confirmer"
          value={kpis.bookings.pendingToConfirm}
          helper={`${kpis.bookings.today} réservation(s) prévues aujourd'hui`}
          variant={kpis.bookings.pendingToConfirm > 0 ? "danger" : "success"}
        />
        <StatCard
          label="Chiffre du jour"
          value={formatMoney(kpis.orders.revenueToday)}
          helper={`${kpis.orders.unpaidDelivered} commande(s) livrée(s) non réglée(s)`}
          variant="success"
        />
        <StatCard
          label="Délai moyen de livraison"
          value={kpis.orders.avgDeliveryMinutes ? `${kpis.orders.avgDeliveryMinutes} min` : "—"}
          helper="Room service, 7 derniers jours"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <p className="text-sm uppercase tracking-[0.18em] text-slate-400">Commandes — 7 derniers jours</p>
          <div className="mt-6 flex h-40 items-end gap-3">
            {kpis.last7Days.map((day) => (
              <div key={day.day} className="flex flex-1 flex-col items-center gap-2" title={`${day.orders} commande(s) — ${formatMoney(day.revenue)}`}>
                <span className="text-xs font-semibold text-slate-600">{day.orders}</span>
                <div
                  className="w-full rounded-t-xl bg-[#13234b]/80 transition-all"
                  style={{ height: `${Math.max(4, (day.orders / maxOrders) * 110)}px` }}
                />
                <span className="text-[11px] text-slate-400">
                  {new Date(day.day).toLocaleDateString("fr-FR", { weekday: "short", timeZone: "UTC" })}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <p className="text-sm uppercase tracking-[0.18em] text-slate-400">Catalogue</p>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Catégories actives</dt><dd className="font-semibold text-[#13234b]">{kpis.catalog.activeCategories}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Prestations actives</dt><dd className="font-semibold text-[#13234b]">{kpis.catalog.activeItems}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Temporairement indisponibles</dt><dd className="font-semibold text-amber-700">{kpis.catalog.unavailableItems}</dd></div>
          </dl>
          <p className="mt-6 text-sm uppercase tracking-[0.18em] text-slate-400">Réservations du jour</p>
          {domains.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">Aucune réservation active aujourd'hui.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {domains.map(([domain, count]) => (
                <li key={domain} className="flex justify-between">
                  <span className="text-slate-500">{DOMAIN_LABELS[domain as keyof typeof DOMAIN_LABELS] ?? domain}</span>
                  <span className="font-semibold text-[#13234b]">{count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
};

export default ServiceKpiGrid;
