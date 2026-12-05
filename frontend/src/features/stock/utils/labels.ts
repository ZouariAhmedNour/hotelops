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
