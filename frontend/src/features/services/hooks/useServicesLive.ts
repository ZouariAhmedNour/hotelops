import { useCallback, useEffect, useRef, useState } from "react";
import { servicesApi, getApiErrorMessage } from "../api/servicesApi";
import type { LiveActivity, ServiceEvent, ServiceKpis } from "../types/services.types";
import { useServiceStream } from "./useServiceStream";

const FALLBACK_POLL_MS = 60_000;

/**
 * Données du tableau de bord Services : KPI + activité en cours.
 * - rechargement immédiat (regroupé sur 400 ms) à chaque évènement SSE ;
 * - filet de sécurité : rafraîchissement toutes les 60 s, même sans évènement.
 */
export function useServicesLive() {
  const [kpis, setKpis] = useState<ServiceKpis | null>(null);
  const [live, setLive] = useState<LiveActivity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastEvent, setLastEvent] = useState<ServiceEvent | null>(null);
  const debounceRef = useRef<number | undefined>(undefined);

  const refresh = useCallback(async () => {
    try {
      const [nextKpis, nextLive] = await Promise.all([servicesApi.getKpis(), servicesApi.getLive()]);
      setKpis(nextKpis);
      setLive(nextLive);
      setError("");
    } catch (err) {
      setError(getApiErrorMessage(err, "Impossible de charger le suivi des services."));
    } finally {
      setLoading(false);
    }
  }, []);

  const scheduleRefresh = useCallback(() => {
    window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => void refresh(), 400);
  }, [refresh]);

  const streamStatus = useServiceStream(
    useCallback(
      (event: ServiceEvent) => {
        setLastEvent(event);
        scheduleRefresh();
      },
      [scheduleRefresh],
    ),
  );

  useEffect(() => {
    const first = window.setTimeout(() => void refresh(), 0);
    const poll = window.setInterval(() => void refresh(), FALLBACK_POLL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(poll);
      window.clearTimeout(debounceRef.current);
    };
  }, [refresh]);

  return { kpis, live, loading, error, refresh, streamStatus, lastEvent };
}
