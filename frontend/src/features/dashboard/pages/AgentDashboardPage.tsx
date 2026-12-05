import { useCallback } from "react";
import { RefreshCw } from "lucide-react";

import StatCard from "../components/StatCard";
import TicketMiniList from "../components/TicketMiniList";
import { useDashboardData } from "../hooks/useDashboardData";
import Card from "../../../shared/components/ui/Card";
import Button from "../../../shared/components/ui/Button";
import LoadingState from "../../../shared/components/feedback/LoadingState";
import ErrorState from "../../../shared/components/feedback/ErrorState";
import apiClient from "../../../shared/api/apiClient";
import type { ApiResponse } from "../../../shared/types/api.types";
import type { MaintenanceTicket } from "../../maintenance/types/maintenance.types";
import { useAuth } from "../../auth/contexts/useAuth";

interface AgentTodayStats {
  assignedToday: number;
  inProgress: number;
  urgent: number;
  completedToday: number;
}

/** Tableau de bord d'un agent de maintenance : SES tickets, données réelles. */
const AgentDashboardPage = () => {
  const { user } = useAuth();

  const loader = useCallback(async () => {
    const [stats, tasks] = await Promise.all([
      apiClient.get<ApiResponse<AgentTodayStats>>("/agent/stats/today"),
      apiClient.get<ApiResponse<{ tasks: MaintenanceTicket[] }>>("/agent/tasks", { params: { limit: 10 } }),
    ]);
    return { stats: stats.data.data, tasks: tasks.data.data.tasks ?? [] };
  }, []);

  const { data, loading, refreshing, error, refresh } = useDashboardData(loader);

  if (loading) return <LoadingState label="Chargement de vos interventions..." />;
  if (error && !data) return <ErrorState message={error} />;
  if (!data) return null;

  const { stats, tasks } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">Mes interventions</p>
          <h1 className="mt-2 text-5xl font-semibold tracking-tight text-[#13234b]">Bonjour, {user?.firstName}</h1>
          <p className="mt-2 text-lg text-slate-500">Voici les tickets qui vous sont assignés.</p>
        </div>
        <Button variant="secondary" className="rounded-full px-5 py-3" onClick={() => void refresh()} disabled={refreshing}>
          <RefreshCw size={16} className={`mr-2 ${refreshing ? "animate-spin" : ""}`} />
          {refreshing ? "Actualisation..." : "Actualiser"}
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard label="Assignés aujourd’hui" value={stats.assignedToday} />
        <StatCard label="En cours" value={stats.inProgress} helper="Interventions actives" />
        <StatCard label="Urgents" value={stats.urgent} variant={stats.urgent > 0 ? "danger" : "default"} helper="Priorité critique" />
        <StatCard label="Terminés aujourd’hui" value={stats.completedToday} variant="success" />
      </div>

      <Card className="p-6">
        <h2 className="text-2xl font-semibold text-[#13234b]">Mes tickets à traiter</h2>
        <TicketMiniList tickets={tasks} emptyLabel="Aucun ticket ne vous est assigné pour le moment." />
      </Card>
    </div>
  );
};

export default AgentDashboardPage;
