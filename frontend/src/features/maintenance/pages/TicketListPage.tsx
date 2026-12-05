import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import Button from "../../../shared/components/ui/Button";
import LoadingState from "../../../shared/components/feedback/LoadingState";
import ErrorState from "../../../shared/components/feedback/ErrorState";
import EmptyState from "../../../shared/components/feedback/EmptyState";

import TicketTable from "../components/TicketTable";
import { useTickets } from "../hooks/useTickets";
import type { TicketFilters as TicketFiltersType } from "../types/maintenance.types";
import TicketFilters from "../components/TicketFilters";

/** Filtres initiaux lus dans l'URL (liens « Tout voir » des tableaux de bord). */
const filtersFromUrl = (params: URLSearchParams): TicketFiltersType => ({
  page: 1,
  limit: 20,
  ...(params.get("priorityCode") ? { priorityCode: params.get("priorityCode") as string } : {}),
  ...(params.get("statusCode") ? { statusCode: params.get("statusCode") as string } : {}),
  ...(params.get("unassignedOnly") === "true" ? { unassignedOnly: true } : {}),
  ...(params.get("overdueOnly") === "true" ? { overdueOnly: true } : {}),
});

const TicketListPage = () => {
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState<TicketFiltersType>(() => filtersFromUrl(searchParams));

  // La recherche texte n'est envoyée qu'après 350 ms sans frappe
  // (avant : une requête par lettre, et le champ perdait le focus).
  const [debouncedFilters, setDebouncedFilters] = useState(filters);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedFilters(filters), 350);
    return () => window.clearTimeout(timer);
  }, [filters]);

  const { data, loading, error } = useTickets(debouncedFilters);

  // Tout changement de filtre (hors pagination) revient à la page 1.
  const handleFiltersChange = (next: TicketFiltersType) => {
    setFilters(next);
  };

  const handlePageChange = (page: number) => {
    setFilters((previous) => ({
      ...previous,
      page,
    }));
  };

  // Chargement plein écran uniquement au premier affichage : ensuite les
  // filtres restent à l'écran (sinon le champ de recherche était démonté).
  if (loading && !data && !error) return <LoadingState label="Chargement des tickets..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">
            Maintenance
          </p>

          <h1 className="mt-2 text-4xl font-semibold text-[#13234b]">
            Tickets de maintenance
          </h1>
        </div>

        <Link to="/tickets/new">
          <Button className="rounded-full px-5 py-3">+ Nouveau ticket</Button>
        </Link>
      </div>

      <TicketFilters filters={filters} onChange={handleFiltersChange} />

      {loading && <p className="text-sm text-slate-400">Mise à jour…</p>}

      {error ? (
        <ErrorState message={error} />
      ) : !data || data.data.length === 0 ? (
        <EmptyState
          title="Aucun ticket trouvé"
          message="Aucun ticket ne correspond aux critères actuels."
        />
      ) : (
        <TicketTable tickets={data.data} />
      )}

      {data && data.pagination.totalPages > 1 && (
        <div className="flex justify-center gap-2">
          {Array.from(
            { length: data.pagination.totalPages },
            (_, index) => index + 1
          ).map((page) => (
            <button
              key={page}
              onClick={() => handlePageChange(page)}
              className={`rounded-lg px-3 py-1 text-sm ${
                page === data.pagination.page
                  ? "bg-[#13234b] text-white"
                  : "border border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              {page}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default TicketListPage;