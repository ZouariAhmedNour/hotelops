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
