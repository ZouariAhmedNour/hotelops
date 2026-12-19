// Types du magasin utilisés par l'espace mobile de l'agent (sous-ensemble de l'API /api/stock).

export type Decimal = string | number | null;

export interface PersonRef {
  id: number;
  firstName: string;
  lastName: string;
}

export type CountStatus = "OPEN" | "SUBMITTED" | "POSTED" | "CANCELLED";

export interface CountProgress {
  lines: number;
  counted: number;
  withVariance: number;
}

export interface StockCount {
  id: number;
  number: string;
  title: string;
  status: CountStatus;
  isBlind: boolean;
  notes: string | null;
  version: number;
  createdAt: string;
  warehouse: { id: number; name: string; code: string };
  bin: { id: number; label: string } | null;
  category: { id: number; name: string } | null;
  assignedTo: PersonRef | null;
  createdBy: PersonRef | null;
  progress: CountProgress;
}

export interface StockCountDetail extends StockCount {
  expectedHidden: boolean;
  bins: { id: number; label: string }[];
}

export interface LotRef {
  id: number;
  lotNumber: string | null;
  serialNumber: string | null;
  expiresAt: string | null;
}

export interface StockCountLine {
  id: number;
  status: string;
  expectedQty: Decimal;
  countedQty: Decimal;
  countedAt: string | null;
  isExtra: boolean;
  item: { id: number; sku: string; name: string; unit: string; barcode: string | null; isSerialized: boolean };
  lot: LotRef | null;
  bin: { id: number; label: string };
}

export interface StockItemSummary {
  id: number;
  sku: string;
  name: string;
  unit: string;
  brand: string | null;
  isLotTracked: boolean;
  isSerialized: boolean;
  archivedAt: string | null;
  defaultBinLabel: string | null;
  stock?: { available: number; quarantine: number };
}

export interface StockBalanceRow {
  id: number;
  status: "AVAILABLE" | "QUARANTINE" | string;
  quantity: Decimal;
  bin: { id: number; label: string; isActive: boolean };
  lot: (LotRef & { isExpired: boolean; isExpiringSoon: boolean }) | null;
}

export interface ItemStock {
  itemId: number;
  unit: string;
  totals: { available: number; quarantine: number; total: number; reserved: number; free: number };
  alerts: { belowReorderPoint: boolean; belowMin: boolean; expiredLots: number; expiringSoonLots: number };
  balances: StockBalanceRow[];
}

export interface ItemLot extends LotRef {
  isExpired: boolean;
  inStock: number;
}

export interface Warehouse {
  id: number;
  name: string;
  isActive: boolean;
  bins: { id: number; label: string; isActive: boolean }[];
}

export interface StockMeta {
  capabilities: string[];
  userId: number | null;
  issueReasons: string[];
}

export interface Paginated<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}
