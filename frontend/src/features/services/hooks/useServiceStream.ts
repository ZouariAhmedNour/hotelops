import { useEffect, useRef, useState } from "react";
import apiClient from "../../../shared/api/apiClient";
import type { ServiceEvent } from "../types/services.types";

export type StreamStatus = "connecting" | "live" | "offline";

/**
 * Abonnement au flux SSE /api/services/dashboard/stream.
 *
 * On utilise fetch() + ReadableStream plutôt que EventSource : EventSource ne
 * permet pas d'envoyer l'en-tête Authorization, il faudrait mettre le JWT dans
 * l'URL (il finirait dans les logs). Reconnexion automatique avec backoff.
 */
export function useServiceStream(onEvent: (event: ServiceEvent) => void): StreamStatus {
  const [status, setStatus] = useState<StreamStatus>("connecting");
  const handlerRef = useRef(onEvent);

  useEffect(() => {
    handlerRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    const controller = new AbortController();
    let retryTimer: number | undefined;
    let attempt = 0;
    let stopped = false;

    const baseURL = (apiClient.defaults.baseURL ?? "").replace(/\/$/, "");

    const scheduleReconnect = () => {
      if (stopped) return;
      setStatus("offline");
      const delay = Math.min(30_000, 2_000 * 2 ** attempt); // 2 s, 4 s, 8 s … 30 s
      attempt += 1;
      retryTimer = window.setTimeout(connect, delay);
    };

    const dispatchBlock = (block: string) => {
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) eventName = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }
      if (eventName === "ready") {
        attempt = 0;
        setStatus("live");
        return;
      }
      if (eventName !== "service" || dataLines.length === 0) return;
      try {
        handlerRef.current(JSON.parse(dataLines.join("\n")) as ServiceEvent);
      } catch {
        /* évènement mal formé : ignoré */
      }
    };

    async function connect() {
      if (stopped) return;
      setStatus("connecting");
      const token = localStorage.getItem("token");
      if (!token) {
        setStatus("offline");
        return;
      }

      try {
        const response = await fetch(`${baseURL}/services/dashboard/stream`, {
          headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
          signal: controller.signal,
          cache: "no-store",
        });

        if (response.status === 401 || response.status === 403) {
          setStatus("offline"); // session expirée : pas de boucle de reconnexion
          return;
        }
        if (!response.ok || !response.body) {
          scheduleReconnect();
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!stopped) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
          let separator = buffer.indexOf("\n\n");
          while (separator !== -1) {
            dispatchBlock(buffer.slice(0, separator));
            buffer = buffer.slice(separator + 2);
            separator = buffer.indexOf("\n\n");
          }
        }
        scheduleReconnect();
      } catch {
        if (!controller.signal.aborted) scheduleReconnect();
      }
    }

    void connect();

    return () => {
      stopped = true;
      controller.abort();
      if (retryTimer) window.clearTimeout(retryTimer);
    };
  }, []);

  return status;
}
