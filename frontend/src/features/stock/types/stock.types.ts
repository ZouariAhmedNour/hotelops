// Types du magasin de maintenance (miroir de /api/stock). Les Decimal arrivent en chaînes.

export type Decimal = string | number | null;

export type StockCapability = "VIEW" | "MANAGE_ITEMS" | "MANAGE_SETTINGS" | "VIEW_COSTS" | "VIEW_AUDIT";

export interface StockMeta {
  capabilities: StockCapability[];
  currency: string;
  itemTypes: string[];
  units: string[];
  criticalities: string[];
  statuses: string[];
  warehouseTypes: string[];
  documentTypes: string[];
}

export interface PersonRef {
  id: number;
  firstName: string;
  lastName: string;
}

export interface StockCategory {
  id: number;
  name: string;
  code: string;
  parentId: number | null;
  sortOrder: number;
  isActive: boolean;
  _count?: { items: number; children: number };
}

export interface Supplier {
  id: number;
  name: string;
  code: string | null;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  website: string | null;
  notes: string | null;
  isActive: boolean;
  _count?: { items: number };
}

export interface StockBin {
  id: number;
  code: string;
  zone: string | null;
  rack: string | null;
  shelf: string | null;
  bin: string | null;
  description: string | null;
  isActive: boolean;
  label: string;
}

export interface Warehouse {
  id: number;
  name: string;
  code: string;
  type: string;
  description: string | null;
  isActive: boolean;
  location: { id: number; name: string; code: string } | null;
  bins: StockBin[];
}

export interface BinRef {
  id: number;
  code: string;
  warehouse: { id: number; name: string; code: string };
}

export interface StockItemSummary {
  id: number;
  sku: string;
  name: string;
  type: string;
  unit: string;
  brand: string | null;
  manufacturerRef: string | null;
  criticality: string;
  status: string;
  isStocked: boolean;
  isLotTracked: boolean;
  isSerialized: boolean;
  photos: string[];
  unitCost: Decimal;
  currency: string;
  archivedAt: string | null;
  updatedAt: string;
  category: { id: number; name: string; parent: { id: number; name: string } | null } | null;
  defaultBin: BinRef | null;
  defaultBinLabel: string | null;
  _count: { suppliers: number; compatibleAssets: number };
}

export interface ItemSupplierLink {
  id: number;
  supplierRef: string | null;
  price: Decimal;
  currency: string;
  minOrderQty: Decimal;
  leadTimeDays: number | null;
  isPreferred: boolean;
  lastPurchasedAt: string | null;
  notes: string | null;
  supplier: { id: number; name: string; phone: string | null; email: string | null; isActive: boolean };
}

export interface ItemAssetLink {
  id: number;
  notes: string | null;
  createdAt: string;
  asset: { id: number; name: string; code: string; category: string | null; icon: string | null };
  verifiedBy: PersonRef | null;
}

export interface ItemDocument {
  id: number;
  type: string;
  fileName: string;
  filePath: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
  uploadedBy: PersonRef | null;
}

export interface StockItemDetail extends StockItemSummary {
  description: string | null;
  categoryId: number | null;
  defaultBinId: number | null;
  manufacturer: string | null;
  barcode: string | null;
  criticalityReason: string | null;
  minQty: Decimal;
  maxQty: Decimal;
  reorderPoint: Decimal;
  safetyQty: Decimal;
  leadTimeDays: number | null;
  notes: string | null;
  version: number;
  createdAt: string;
  createdBy: PersonRef | null;
  updatedBy: PersonRef | null;
  suppliers: ItemSupplierLink[];
  compatibleAssets: ItemAssetLink[];
  documents: ItemDocument[];
}

export interface ItemPayload {
  sku: string;
  name: string;
  description?: string | null;
  type: string;
  categoryId?: number | null;
  unit: string;
  brand?: string | null;
  manufacturer?: string | null;
  manufacturerRef?: string | null;
  barcode?: string | null;
  criticality?: string;
  criticalityReason?: string | null;
  status?: string;
  isStocked?: boolean;
  isLotTracked?: boolean;
  isSerialized?: boolean;
  minQty?: number | null;
  maxQty?: number | null;
  reorderPoint?: number | null;
  safetyQty?: number | null;
  leadTimeDays?: number | null;
  defaultBinId?: number | null;
  unitCost?: number | null;
  currency?: string;
  notes?: string | null;
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  items: T[];
  meta: PageMeta;
}

export interface AuditEvent {
  id: number;
  entityType: string;
  entityId: number;
  action: string;
  changes: Record<string, unknown> | null;
  createdAt: string;
  user: PersonRef | null;
}
