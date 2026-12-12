// src/types/stock.types.ts
// Listes de valeurs du magasin de maintenance. Stockées en chaînes en base :
// on peut en ajouter ici sans migration (penser à ajouter le libellé côté dashboard).

export const STOCK_ITEM_TYPES = [
  'SPARE_PART', // pièce de rechange
  'CONSUMABLE', // consommable
  'CHEMICAL', // produit chimique / technique
  'TOOL', // outil
  'REUSABLE_EQUIPMENT', // équipement réutilisable
  'OTHER',
] as const;
export type StockItemType = (typeof STOCK_ITEM_TYPES)[number];

export const STOCK_UNITS = [
  'PIECE',
  'BOX',
  'LITER',
  'METER',
  'KILOGRAM',
  'ROLL',
  'KIT',
  'PAIR',
  'SET',
] as const;
export type StockUnit = (typeof STOCK_UNITS)[number];

/** Impact d'une indisponibilité : sécurité, clients, exploitation. */
export const STOCK_CRITICALITIES = ['NORMAL', 'IMPORTANT', 'CRITICAL'] as const;
export type StockCriticality = (typeof STOCK_CRITICALITIES)[number];

export const STOCK_ITEM_STATUSES = [
  'ACTIVE',
  'INACTIVE',
  'OBSOLETE',
  'QUARANTINE',
  'OUT_OF_SERVICE',
] as const;
export type StockItemStatus = (typeof STOCK_ITEM_STATUSES)[number];

export const WAREHOUSE_TYPES = ['MAIN', 'RESERVE', 'WORKSHOP', 'VEHICLE', 'OTHER'] as const;
export type WarehouseType = (typeof WAREHOUSE_TYPES)[number];

export const STOCK_DOCUMENT_TYPES = [
  'DATASHEET', // fiche technique
  'WARRANTY', // garantie
  'CERTIFICATE', // certificat
  'SDS', // fiche de données de sécurité (FDS)
  'PHOTO',
  'OTHER',
] as const;
export type StockDocumentType = (typeof STOCK_DOCUMENT_TYPES)[number];

/* ------------------------- PR 2 : mouvements ------------------------- */

export const STOCK_MOVEMENT_TYPES = [
  'RECEIPT', // réception fournisseur
  'ISSUE', // sortie (intervention, usage interne)
  'RETURN', // retour au magasin
  'TRANSFER', // changement d'emplacement
  'ADJUSTMENT', // correction après comptage
  'QUARANTINE', // blocage
  'RELEASE', // libération de quarantaine
  'SCRAP', // rebut
  'REVERSAL', // annulation d'un mouvement
  'LOAN', // prêt d'outil
  'LOAN_RETURN', // retour d'un prêt d'outil
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const STOCK_BALANCE_STATUSES = ['AVAILABLE', 'QUARANTINE'] as const;
export type StockBalanceStatus = (typeof STOCK_BALANCE_STATUSES)[number];

export const ISSUE_REASONS = ['WORK_ORDER', 'PREVENTIVE', 'INTERNAL_USE', 'LOAN', 'OTHER'] as const;
export const ADJUSTMENT_REASONS = ['COUNT_CORRECTION', 'FOUND', 'LOST', 'DAMAGED', 'DATA_ENTRY_ERROR', 'OTHER'] as const;
export const SCRAP_REASONS = ['DAMAGED', 'EXPIRED', 'DEFECTIVE', 'OBSOLETE', 'OTHER'] as const;
export const QUARANTINE_REASONS = ['SUSPECTED_DEFECT', 'AWAITING_INSPECTION', 'SUPPLIER_RETURN', 'RECALL', 'OTHER'] as const;

/** Unités qui ne se fractionnent pas : quantité entière obligatoire. */
export const COUNTABLE_UNITS: readonly string[] = ['PIECE', 'BOX', 'ROLL', 'KIT', 'PAIR', 'SET'];

/* -------------------- PR 3 : ordres de travail -------------------- */

export const RESERVATION_STATUSES = ['OPEN', 'PARTIAL', 'FULFILLED', 'CANCELLED', 'CLOSED'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

/* ------------------------- PR 4 : outillage ------------------------- */

/** Types d'articles qui se prêtent (et se contrôlent périodiquement). */
export const TOOL_ITEM_TYPES: readonly string[] = ['TOOL', 'REUSABLE_EQUIPMENT'];

/* --------------------- PR 5 : réapprovisionnement --------------------- */

export const PURCHASE_REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'ORDERED', 'CANCELLED'] as const;
export const PURCHASE_ORDER_STATUSES = [
  'DRAFT', // brouillon, modifiable
  'APPROVED', // validé par un responsable
  'SENT', // transmis au fournisseur (action manuelle)
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CLOSED', // soldé avec un reliquat abandonné
  'CANCELLED',
] as const;
/** Bons dont la marchandise est encore attendue. */
export const OPEN_ORDER_STATUSES: readonly string[] = ['DRAFT', 'APPROVED', 'SENT', 'PARTIALLY_RECEIVED'];

/* ---------------- PR 6 : inventaires / PR 7 : pilotage ---------------- */

export const COUNT_STATUSES = ['OPEN', 'SUBMITTED', 'POSTED', 'CANCELLED'] as const;
export type CountStatus = (typeof COUNT_STATUSES)[number];

/**
 * Inventaire tournant : délai maximal entre deux comptages selon la criticité
 * (les articles critiques sont comptés plus souvent).
 */
export const COUNT_FREQUENCY_DAYS: Record<string, number> = { CRITICAL: 30, IMPORTANT: 90, NORMAL: 180 };

/** Rapports disponibles dans « Rapports magasin ». */
export const STOCK_REPORT_TYPES = ['valuation', 'consumption', 'dormant', 'variances'] as const;
export type StockReportType = (typeof STOCK_REPORT_TYPES)[number];

/** Devise par défaut : celle déjà utilisée par le module Services (dinar tunisien). */
export const DEFAULT_CURRENCY = process.env.STOCK_CURRENCY || 'TND';

/** Libellé lisible d'un emplacement : « Magasin technique / R2 / Étagère B / Bac 14 ». */
export function formatBinLabel(
  warehouseName: string,
  bin: { zone?: string | null; rack?: string | null; shelf?: string | null; bin?: string | null; code: string },
): string {
  const parts = [
    bin.zone ? `Zone ${bin.zone}` : null,
    bin.rack ? `R${bin.rack.replace(/^r/i, '')}` : null,
    bin.shelf ? `Étagère ${bin.shelf}` : null,
    bin.bin ? `Bac ${bin.bin}` : null,
  ].filter(Boolean);
  return [warehouseName, ...(parts.length ? parts : [bin.code])].join(' / ');
}
