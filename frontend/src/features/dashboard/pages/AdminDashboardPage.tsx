import { useCallback } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";

import StatCard from "../components/StatCard";
import TicketMiniList from "../components/TicketMiniList";
import { useDashboardData } from "../hooks/useDashboardData";
import Card from "../../../shared/components/ui/Card";
import Button from "../../../shared/components/ui/Button";
import LoadingState from "../../../shared/components/feedback/LoadingState";
import ErrorState from "../../../shared/components/feedback/ErrorState";
import { ROUTES } from "../../../shared/config/routes";
import { useAuth } from "../../auth/contexts/useAuth";
import { ticketService } from "../../maintenance/api/ticket.service";
import { servicesApi } from "../../services/api/servicesApi";
import { formatMoney } from "../../services/utils/labels";

/** Vue globale de l'administrateur : chiffres réels de la maintenance et des services. */
const AdminDashboardPage = () => {
  const { user } = useAuth();

  const loader = useCallback(async () => {
    const [stats, critical, overdue, services] = await Promise.all([
      ticketService.statsOverview(),
      ticketService.list({ priorityCode: "CRITICAL", limit: 5, sortBy: "createdAt", sortOrder: "desc" }),
      ticketService.list({ overdueOnly: true, limit: 5, sortBy: "dueAt", sortOrder: "asc" }),
      // Le module services peut ne pas être configuré : on n'empêche pas l'affichage.
      servicesApi.getKpis().catch(() => null),
    ]);
    return { stats, critical: critical.data, overdue: overdue.data, services };
  }, []);

  const { data, loading, refreshing, error, refresh } = useDashboardData(loader);

  if (loading) return <LoadingState label="Chargement du tableau de bord..." />;
  if (error && !data) return <ErrorState message={error} />;
  if (!data) return null;

  const { stats, critical, overdue, services } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">Administration générale</p>
          <h1 className="mt-2 text-5xl font-semibold tracking-tight text-[#13234b]">Bonjour, {user?.firstName}</h1>
          <p className="mt-2 text-lg text-slate-500">Vue globale des opérations de l’hôtel.</p>
        </div>

        <Button className="rounded-full px-5 py-3" onClick={() => void refresh()} disabled={refreshing}>
          <RefreshCw size={16} className={`mr-2 ${refreshing ? "animate-spin" : ""}`} />
          {refreshing ? "Actualisation..." : "Actualiser"}
        </Button>
      </div>

      {error && <div className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</div>}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Tickets" value={stats.total} helper={`${stats.new} nouveau(x), ${stats.inProgress} en cours`} />
        <StatCard label="Critiques" value={stats.critical} variant={stats.critical > 0 ? "danger" : "default"} helper="Priorité critique" />
        <StatCard label="En retard" value={stats.overdue} variant={stats.overdue > 0 ? "warning" : "success"} helper="Délai (SLA) dépassé" />
        <StatCard
          label="Résolus aujourd’hui"
          value={stats.resolvedToday}
          variant="success"
          helper={stats.averageResolutionHours ? `Résolution moyenne : ${stats.averageResolutionHours} h` : undefined}
        />
      </div>

      {services && (
        <div className="grid gap-4 md:grid-cols-3">
          <StatCard label="Commandes en cours" value={services.orders.active} helper={`${services.orders.today} aujourd’hui`} />
          <StatCard label="Réservations à confirmer" value={services.bookings.pendingToConfirm} variant={services.bookings.pendingToConfirm > 0 ? "warning" : "default"} />
          <StatCard label="Chiffre services du jour" value={formatMoney(services.orders.revenueToday)} variant="success" />
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-semibold text-[#13234b]">Tickets critiques récents</h2>
            <Link to={`${ROUTES.TICKETS}?priorityCode=CRITICAL`} className="text-sm font-semibold text-[#13234b] hover:underline">
              Tout voir
            </Link>
          </div>
          <TicketMiniList tickets={critical} emptyLabel="Aucun ticket critique. 👍" />
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-semibold text-[#13234b]">Tickets en retard</h2>
            <Link to={`${ROUTES.TICKETS}?overdueOnly=true`} className="text-sm font-semibold text-[#13234b] hover:underline">
              Tout voir
            </Link>
          </div>
          <TicketMiniList tickets={overdue} emptyLabel="Aucun ticket en retard." />
        </Card>
      </div>
    </div>
  );
};

export default AdminDashboardPage;
