import type { MovementKind } from "../api/stockApi";
import type { StockMovement } from "../types/stock.types";

export type ModalKind = MovementKind | "receive";

export const MODAL_TITLES: Record<ModalKind, string> = {
  receive: "Réceptionner",
  issue: "Sortir du stock",
  return: "Retour au magasin",
  transfer: "Transférer",
  adjust: "Ajuster après comptage",
  quarantine: "Mettre en quarantaine",
  release: "Libérer de la quarantaine",
  scrap: "Mettre au rebut",
};

/** Description lisible : « Magasin / Zone A → Atelier », motif, ticket… */
export const movementWhere = (movement: StockMovement): string => {
  if (movement.fromBinLabel && movement.toBinLabel) {
    return movement.fromBinLabel === movement.toBinLabel ? movement.fromBinLabel : `${movement.fromBinLabel} → ${movement.toBinLabel}`;
  }
  return movement.toBinLabel ?? movement.fromBinLabel ?? "—";
};