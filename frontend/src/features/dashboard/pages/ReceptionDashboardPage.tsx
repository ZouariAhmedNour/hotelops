import { useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { RefreshCw } from "lucide-react";

import StatCard from "../components/StatCard";
import TicketMiniList from "../components/TicketMiniList";
import { useDashboardData } from "../hooks/useDashboardData";
import Card from "../../../shared/components/ui/Card";
import Button from "../../../shared/components/ui/Button";
import LoadingState from "../../../shared/components/feedback/LoadingState";
import ErrorState from "../../../shared/components/feedback/ErrorState";
import { ROLES } from "../../../shared/config/roles";
import { ROUTES } from "../../../shared/config/routes";
import { hasRole } from "../../../shared/utils/permissions";
import { useAuth } from "../../auth/contexts/useAuth";
import { ticketService } from "../../maintenance/api/ticket.service";
import { servicesApi } from "../../services/api/servicesApi";

/**
 * Tableau de bord de la réception : incidents à suivre et demandes clients
 * (room service, réservations), avec des données réelles.
 */
const ReceptionDashboardPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  // Ce tableau sert aussi aux rôles sans accès maintenance / services (housekeeping, finance).
  const canSeeTickets = hasRole(user?.role?.code, [ROLES.ADMIN, ROLES.RECEPTION, ROLES.CHEF_MAINT]);
  const canSeeServices = hasRole(user?.role?.code, [ROLES.ADMIN, ROLES.RECEPTION]);

  const loader = useCallback(async () => {
    const [stats, unassigned, recent, services] = await Promise.all([
      canSeeTickets ? ticketService.statsOverview() : Promise.resolve(null),
      canSeeTickets ? ticketService.list({ unassignedOnly: true, limit: 5, sortBy: "createdAt", sortOrder: "desc" }) : Promise.resolve(null),
      canSeeTickets ? ticketService.list({ limit: 5, sortBy: "createdAt", sortOrder: "desc" }) : Promise.resolve(null),
      canSeeServices ? servicesApi.getKpis().catch(() => null) : Promise.resolve(null),
    ]);
    return { stats, unassigned: unassigned?.data ?? [], recent: recent?.data ?? [], services };
  }, [canSeeTickets, canSeeServices]);

  const { data, loading, refreshing, error, refresh } = useDashboardData(loader);

  if (loading) return <LoadingState label="Chargement du tableau de bord..." />;
  if (error && !data) return <ErrorState message={error} />;
  if (!data) return null;

  const { stats, unassigned, recent, services } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight text-[#13234b]">Bonjour, {user?.firstName}</h1>
          <p className="mt-2 text-lg text-slate-500">
            {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
          </p>
        </div>

        <div className="flex gap-3">
          <Button variant="secondary" className="rounded-full px-5 py-3" onClick={() => void refresh()} disabled={refreshing}>
            <RefreshCw size={16} className={`mr-2 ${refreshing ? "animate-spin" : ""}`} />
            {refreshing ? "Actualisation..." : "Actualiser"}
          </Button>
          {canSeeTickets && (
            <Button className="rounded-full px-5 py-3" onClick={() => navigate(ROUTES.TICKET_CREATE)}>
              + Nouvel incident
            </Button>
          )}
        </div>
      </div>

      {error && <div className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</div>}

      {(stats || services) && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {stats && <StatCard label="Incidents non assignés" value={stats.new} variant={stats.new > 0 ? "warning" : "success"} />}
          {stats && <StatCard label="Critiques" value={stats.critical} variant={stats.critical > 0 ? "danger" : "default"} />}
          {services && <StatCard label="Commandes en cours" value={services.orders.active} helper="Room service" />}
          {services && (
            <StatCard
              label="Réservations à confirmer"
              value={services.bookings.pendingToConfirm}
              variant={services.bookings.pendingToConfirm > 0 ? "warning" : "default"}
            />
          )}
        </div>
      )}

      {canSeeTickets ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-2xl font-semibold text-slate-900">À assigner</h3>
              <Link to={`${ROUTES.TICKETS}?unassignedOnly=true`} className="text-sm font-semibold text-[#13234b] hover:underline">
                Tout voir
              </Link>
            </div>
            <TicketMiniList tickets={unassigned} emptyLabel="Tous les incidents sont assignés." />
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-2xl font-semibold text-slate-900">Derniers signalements</h3>
              {canSeeServices && (
                <Link to={ROUTES.SERVICES} className="text-sm font-semibold text-[#13234b] hover:underline">
                  Suivi des services →
                </Link>
              )}
            </div>
            <TicketMiniList tickets={recent} emptyLabel="Aucun signalement pour le moment." />
          </Card>
        </div>
      ) : (
        <Card className="p-6 text-slate-500">Votre espace sera enrichi prochainement.</Card>
      )}
    </div>
  );
};

export default ReceptionDashboardPage;
