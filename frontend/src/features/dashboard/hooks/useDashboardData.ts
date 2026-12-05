import { useCallback, useEffect, useState } from "react";

type ApiError = { response?: { data?: { message?: string } } };

/**
 * Chargement générique des données d'un tableau de bord : premier chargement,
 * bouton « Actualiser » et message d'erreur lisible.
 */
export function useDashboardData<T>(loader: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      try {
        setData(await loader());
        setError("");
      } catch (err) {
        setError((err as ApiError).response?.data?.message || "Impossible de charger le tableau de bord.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loader],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  return { data, loading, refreshing, error, refresh: () => load(true) };
}
