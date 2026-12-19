import type { Decimal, LotRef } from "../types/stock.types";

export const UNIT_LABELS: Record<string, string> = {
  PIECE: "pièce",
  BOX: "boîte",
  LITER: "litre",
  METER: "mètre",
  KILOGRAM: "kg",
  ROLL: "rouleau",
  KIT: "kit",
  PAIR: "paire",
  SET: "lot",
};

export const ISSUE_REASON_LABELS: Record<string, string> = {
  WORK_ORDER: "Intervention (ticket)",
  PREVENTIVE: "Préventive",
  INTERNAL_USE: "Usage interne",
  LOAN: "Prêt",
  OTHER: "Autre",
};

/** « 12,5 pièce » ; tiret si la quantité est inconnue. */
export const formatQty = (value: Decimal | undefined, unit?: string): string => {
  if (value === null || value === undefined || value === "") return "—";
  const text = Number(value).toLocaleString("fr-FR", { maximumFractionDigits: 3 });
  return unit ? `${text} ${UNIT_LABELS[unit] ?? unit}` : text;
};

export const lotLabel = (lot: LotRef | null): string => {
  if (!lot) return "";
  const name = lot.serialNumber ? `N° ${lot.serialNumber}` : `Lot ${lot.lotNumber ?? "?"}`;
  return lot.expiresAt ? `${name} · pér. ${new Date(lot.expiresAt).toLocaleDateString("fr-FR", { timeZone: "UTC" })}` : name;
};

/** Saisie au clavier : accepte la virgule. NaN si vide. */
export const parseQty = (text: string): number => (text.trim() === "" ? NaN : Number(text.replace(",", ".")));
