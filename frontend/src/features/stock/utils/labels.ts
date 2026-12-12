import type { Decimal } from "../types/stock.types";

export const ITEM_TYPE_LABELS: Record<string, string> = {
  SPARE_PART: "Pièce de rechange",
  CONSUMABLE: "Consommable",
  CHEMICAL: "Produit chimique / technique",
  TOOL: "Outil",
  REUSABLE_EQUIPMENT: "Équipement réutilisable",
  OTHER: "Autre",
};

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

export const CRITICALITY_META: Record<string, { label: string; className: string; hint: string }> = {
  NORMAL: { label: "Normale", className: "bg-slate-100 text-slate-600", hint: "Indisponibilité sans impact immédiat" },
  IMPORTANT: { label: "Importante", className: "bg-amber-100 text-amber-800", hint: "Gêne pour les clients ou l’exploitation" },
  CRITICAL: { label: "Critique", className: "bg-red-100 text-red-700", hint: "Risque pour la sécurité ou arrêt d’un service" },
};

export const STATUS_META: Record<string, { label: string; className: string }> = {
  ACTIVE: { label: "Actif", className: "bg-emerald-100 text-emerald-800" },
  INACTIVE: { label: "Inactif", className: "bg-slate-200 text-slate-600" },
  OBSOLETE: { label: "Obsolète", className: "bg-slate-200 text-slate-600" },
  QUARANTINE: { label: "En quarantaine", className: "bg-orange-100 text-orange-800" },
  OUT_OF_SERVICE: { label: "Hors service", className: "bg-red-100 text-red-700" },
};

export const WAREHOUSE_TYPE_LABELS: Record<string, string> = {
  MAIN: "Magasin principal",
  RESERVE: "Réserve / local d’étage",
  WORKSHOP: "Atelier",
  VEHICLE: "Véhicule / chariot",
  OTHER: "Autre",
};

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  DATASHEET: "Fiche technique",
  WARRANTY: "Garantie",
  CERTIFICATE: "Certificat",
  SDS: "Fiche de données de sécurité (FDS)",
  PHOTO: "Photo",
  OTHER: "Autre document",
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  CREATED: "Création",
  UPDATED: "Modification",
  ARCHIVED: "Archivage",
  RESTORED: "Restauration",
  DEACTIVATED: "Désactivation",
  REACTIVATED: "Réactivation",
  SUPPLIER_LINKED: "Fournisseur ajouté / modifié",
  SUPPLIER_UNLINKED: "Fournisseur retiré",
  ASSET_LINKED: "Compatibilité ajoutée",
  ASSET_UNLINKED: "Compatibilité retirée",
  PHOTO_ADDED: "Photo ajoutée",
  PHOTO_REMOVED: "Photo supprimée",
  DOCUMENT_ADDED: "Document ajouté",
  DOCUMENT_REMOVED: "Document supprimé",
  CANCELLED: "Annulation",
  CLOSED: "Clôture",
  EQUIVALENT_ADDED: "Équivalence ajoutée",
  EQUIVALENT_REMOVED: "Équivalence retirée",
  LOST: "Outil perdu",
  EXTENDED: "Prêt prolongé",
  INSPECTION_PASSED: "Contrôle conforme",
  INSPECTION_FAILED: "Contrôle non conforme",
  APPROVED: "Validation",
  REJECTED: "Refus",
  SENT: "Envoi au fournisseur",
};

export const formatQty = (value: Decimal, unit?: string): string => {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  const text = amount.toLocaleString("fr-FR", { maximumFractionDigits: 3 });
  return unit ? `${text} ${UNIT_LABELS[unit] ?? unit}` : text;
};

export const formatPrice = (value: Decimal, currency = "TND"): string => {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  try {
    return new Intl.NumberFormat("fr-TN", { style: "currency", currency, maximumFractionDigits: 3 }).format(amount);
  } catch {
    return `${amount.toLocaleString("fr-FR")} ${currency}`;
  }
};

export const formatDate = (iso: string | null | undefined): string =>
  iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—";

export const personName = (person: { firstName: string; lastName: string } | null | undefined): string =>
  person ? `${person.firstName} ${person.lastName}` : "—";


/* ===================== PR 2 : quantités et mouvements ===================== */

export const MOVEMENT_TYPE_META: Record<string, { label: string; className: string }> = {
  RECEIPT: { label: "Réception", className: "bg-emerald-100 text-emerald-800" },
  ISSUE: { label: "Sortie", className: "bg-sky-100 text-sky-800" },
  RETURN: { label: "Retour", className: "bg-teal-100 text-teal-800" },
  TRANSFER: { label: "Transfert", className: "bg-indigo-100 text-indigo-800" },
  ADJUSTMENT: { label: "Ajustement", className: "bg-amber-100 text-amber-800" },
  QUARANTINE: { label: "Quarantaine", className: "bg-orange-100 text-orange-800" },
  RELEASE: { label: "Libération", className: "bg-lime-100 text-lime-800" },
  SCRAP: { label: "Rebut", className: "bg-red-100 text-red-700" },
  REVERSAL: { label: "Annulation", className: "bg-slate-200 text-slate-700" },
  LOAN: { label: "Prêt d’outil", className: "bg-violet-100 text-violet-800" },
  LOAN_RETURN: { label: "Retour de prêt", className: "bg-violet-100 text-violet-800" },
};

export const BALANCE_STATUS_LABELS: Record<string, string> = {
  AVAILABLE: "Disponible",
  QUARANTINE: "Quarantaine",
};

export const REASON_LABELS: Record<string, string> = {
  // Sorties
  WORK_ORDER: "Intervention (ticket)",
  PREVENTIVE: "Maintenance préventive",
  INTERNAL_USE: "Usage interne",
  LOAN: "Prêt",
  // Ajustements
  COUNT_CORRECTION: "Correction après comptage",
  FOUND: "Article retrouvé",
  LOST: "Perte / disparition",
  DATA_ENTRY_ERROR: "Erreur de saisie",
  // Rebut
  DAMAGED: "Endommagé",
  EXPIRED: "Périmé",
  DEFECTIVE: "Défectueux",
  OBSOLETE: "Obsolète",
  // Quarantaine
  SUSPECTED_DEFECT: "Défaut suspecté",
  AWAITING_INSPECTION: "En attente de contrôle",
  SUPPLIER_RETURN: "Retour fournisseur prévu",
  RECALL: "Rappel fabricant",
  // Retours
  GOOD: "Bon état",
  OTHER: "Autre",
};

export const lotLabel = (lot: { lotNumber: string | null; serialNumber: string | null; expiresAt?: string | null } | null): string => {
  if (!lot) return "—";
  const name = lot.serialNumber ? `N° ${lot.serialNumber}` : `Lot ${lot.lotNumber ?? "?"}`;
  return lot.expiresAt ? `${name} · pér. ${new Date(lot.expiresAt).toLocaleDateString("fr-FR", { timeZone: "UTC" })}` : name;
};

/** Sens d'un mouvement pour l'affichage : +, − ou ⇄ (changement sans variation du total). */
export const movementSign = (movement: { fromBinLabel: string | null; toBinLabel: string | null; type: string }): "+" | "−" | "⇄" => {
  if (movement.fromBinLabel && movement.toBinLabel) return "⇄";
  return movement.toBinLabel ? "+" : "−";
};

/* ===================== PR 3 : pièces des ordres de travail ===================== */

export const RESERVATION_STATUS_META: Record<string, { label: string; className: string }> = {
  OPEN: { label: "À préparer", className: "bg-sky-100 text-sky-800" },
  PARTIAL: { label: "Remise en partie", className: "bg-amber-100 text-amber-800" },
  FULFILLED: { label: "Remise", className: "bg-emerald-100 text-emerald-800" },
  CANCELLED: { label: "Annulée", className: "bg-slate-200 text-slate-600" },
  CLOSED: { label: "Clôturée", className: "bg-slate-200 text-slate-700" },
};

/* ===================== PR 4 : outillage ===================== */

export const TOOL_TYPES: readonly string[] = ["TOOL", "REUSABLE_EQUIPMENT"];

export const INSPECTION_TYPE_LABELS: Record<string, string> = {
  CALIBRATION: "Étalonnage",
  INSPECTION: "Contrôle périodique",
  SAFETY_CHECK: "Vérification de sécurité",
  MAINTENANCE: "Entretien",
};

export const INSPECTION_STATE_META: Record<string, { label: string; className: string }> = {
  OK: { label: "À jour", className: "bg-emerald-100 text-emerald-800" },
  DUE_SOON: { label: "Bientôt dû", className: "bg-amber-100 text-amber-800" },
  OVERDUE: { label: "Échu", className: "bg-red-100 text-red-700" },
  FAIL: { label: "Non conforme", className: "bg-red-600 text-white" },
  NONE: { label: "Aucun contrôle", className: "bg-slate-100 text-slate-500" },
};

export const LOAN_STATUS_META: Record<string, { label: string; className: string }> = {
  OUT: { label: "En prêt", className: "bg-sky-100 text-sky-800" },
  RETURNED: { label: "Rendu", className: "bg-emerald-100 text-emerald-800" },
  LOST: { label: "Perdu", className: "bg-red-100 text-red-700" },
};

/** Date du jour + n jours, au format AAAA-MM-JJ (champs <input type="date">). */
export const isoDay = (offsetDays = 0): string => {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

export const frDay = (iso: string | null | undefined): string =>
  iso ? new Date(iso).toLocaleDateString("fr-FR", { timeZone: "UTC" }) : "—";

/* ===================== PR 5 : réapprovisionnement et achats ===================== */

export const PURCHASE_REQUEST_STATUS_META: Record<string, { label: string; className: string }> = {
  PENDING: { label: "En attente", className: "bg-amber-100 text-amber-800" },
  APPROVED: { label: "Validée", className: "bg-sky-100 text-sky-800" },
  REJECTED: { label: "Refusée", className: "bg-red-100 text-red-700" },
  ORDERED: { label: "Commandée", className: "bg-emerald-100 text-emerald-800" },
  CANCELLED: { label: "Annulée", className: "bg-slate-200 text-slate-600" },
};

export const PURCHASE_ORDER_STATUS_META: Record<string, { label: string; className: string }> = {
  DRAFT: { label: "Brouillon", className: "bg-slate-100 text-slate-700" },
  APPROVED: { label: "Validé", className: "bg-sky-100 text-sky-800" },
  SENT: { label: "Envoyé", className: "bg-indigo-100 text-indigo-800" },
  PARTIALLY_RECEIVED: { label: "Reçu en partie", className: "bg-amber-100 text-amber-800" },
  RECEIVED: { label: "Reçu", className: "bg-emerald-100 text-emerald-800" },
  CLOSED: { label: "Soldé", className: "bg-slate-200 text-slate-700" },
  CANCELLED: { label: "Annulé", className: "bg-red-100 text-red-700" },
};

export const PURCHASE_REASON_LABELS: Record<string, string> = {
  REORDER: "Réapprovisionnement",
  WORK_ORDER: "Intervention",
  OTHER: "Autre besoin",
};

/* ===================== PR 6 : inventaires ===================== */

export const COUNT_STATUS_META: Record<string, { label: string; className: string }> = {
  OPEN: { label: "Comptage en cours", className: "bg-sky-100 text-sky-800" },
  SUBMITTED: { label: "Écarts à valider", className: "bg-amber-100 text-amber-800" },
  POSTED: { label: "Validé", className: "bg-emerald-100 text-emerald-800" },
  CANCELLED: { label: "Annulé", className: "bg-slate-200 text-slate-600" },
};

/* ===================== PR 7 : rapports ===================== */

/**
 * Export CSV lisible par Excel en français : séparateur « ; », virgule décimale,
 * BOM UTF-8 pour les accents.
 */
export function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const cell = (value: string | number | null | undefined) => {
    if (value === null || value === undefined) return "";
    // Une cellule texte commençant par = + - @ serait interprétée comme une formule par Excel.
    const text = typeof value === "number" ? String(value).replace(".", ",") : /^[=+\-@]/.test(value) ? `'${value}` : value;
    return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = [headers, ...rows].map((row) => row.map(cell).join(";")).join("\r\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
