import { useEffect, useState } from "react";
import { stockApi } from "../api/stockApi";
import type { StockCapability, StockMeta } from "../types/stock.types";

let cache: StockMeta | null = null;

/**
 * Capacités de l'utilisateur sur le magasin (calculées par le serveur à partir
 * de son rôle) et listes de valeurs. L'interface s'en sert pour afficher ou
 * masquer les actions ; le serveur applique de toute façon les mêmes règles.
 */
export function useStockMeta() {
  const [meta, setMeta] = useState<StockMeta | null>(cache);
  const [error, setError] = useState("");

  useEffect(() => {
    if (cache) return;
    let ignore = false;
    stockApi
      .meta()
      .then((value) => {
        cache = value;
        if (!ignore) setMeta(value);
      })
      .catch(() => !ignore && setError("Impossible de charger les droits du magasin."));
    return () => {
      ignore = true;
    };
  }, []);

  const can = (capability: StockCapability) => meta?.capabilities.includes(capability) ?? false;
  return { meta, can, error };
}

/** À appeler à la déconnexion si besoin (changement d'utilisateur). */
export const resetStockMetaCache = () => {
  cache = null;
};
