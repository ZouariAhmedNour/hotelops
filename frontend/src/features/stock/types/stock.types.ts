// Types du magasin de maintenance (miroir de /api/stock). Les Decimal arrivent en chaînes.

export type Decimal = string | number | null;

export type StockCapability =
  | "VIEW"
  | "MANAGE_ITEMS"
  | "MANAGE_SETTINGS"
  | "VIEW_COSTS"
  | "VIEW_AUDIT"
  | "ISSUE_STOCK"
  | "MOVE_STOCK"
  | "ADJUST_STOCK"
  | "RESERVE_STOCK"
  | "REQUEST_PURCHASES"
  | "MANAGE_PURCHASES"
  | "APPROVE_PURCHASES"
  | "COUNT_STOCK"
  | "MANAGE_COUNTS"
  | "VIEW_REPORTS";

export interface StockMeta {
  capabilities: StockCapability[];
  /** Utilisateur connecté (PR 5 : savoir qui peut annuler sa propre demande). */
  userId?: number | null;
  currency: string;
  itemTypes: string[];
  units: string[];
  criticalities: string[];
  statuses: string[];
  warehouseTypes: string[];
  documentTypes: string[];
  movementTypes: string[];
  issueReasons: string[];
  adjustmentReasons: string[];
  scrapReasons: string[];
  quarantineReasons: string[];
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
   /** Présent dans la liste du catalogue */
  stock?: { available: number; quarantine: number };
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


/* ===================== PR 2 : quantités et mouvements ===================== */

export type BalanceStatus = "AVAILABLE" | "QUARANTINE";

export interface LotRef {
  id: number;
  lotNumber: string | null;
  serialNumber: string | null;
  expiresAt: string | null;
}

export interface StockBalanceRow {
  id: number;
  status: BalanceStatus;
  quantity: Decimal;
  bin: BinRef & { label: string; isActive: boolean };
  lot: (LotRef & { isExpired: boolean; isExpiringSoon: boolean }) | null;
}

export interface StockMovement {
  id: number;
  type: string;
  quantity: Decimal;
  fromStatus: BalanceStatus | null;
  toStatus: BalanceStatus | null;
  unitCost: Decimal;
  reason: string | null;
  notes: string | null;
  reference: string | null;
  batchId: string | null;
  reversalOfId: number | null;
  createdAt: string;
  item: { id: number; sku: string; name: string; unit: string };
  lot: LotRef | null;
  fromBinLabel: string | null;
  toBinLabel: string | null;
  supplier: { id: number; name: string } | null;
  ticket: { id: number; ticketNumber: string; title: string } | null;
  user: PersonRef | null;
  reversedBy: { id: number; createdAt: string } | null;
  reservationId?: number | null;
  asset?: { id: number; name: string; code: string } | null;
  issuedTo?: PersonRef | null;
  purchaseOrder?: { id: number; number: string } | null;
}

export interface ItemStock {
  itemId: number;
  unit: string;
  totals: { available: number; quarantine: number; total: number; reserved: number; free: number };
  alerts: { belowReorderPoint: boolean; belowMin: boolean; aboveMax: boolean; expiredLots: number; expiringSoonLots: number };
  balances: StockBalanceRow[];
  recentMovements: StockMovement[];
}

export interface ItemLot extends LotRef {
  receivedAt: string;
  isExpired: boolean;
  inStock: number;
}

export interface ReceiptLinePayload {
  itemId: number;
  binId: number;
  quantity: number;
  lotNumber?: string | null;
  expiresAt?: string | null;
  serialNumbers?: string[];
  unitCost?: number | null;
}

/* ===================== PR 3 : pièces des ordres de travail ===================== */

export type ReservationStatus = "OPEN" | "PARTIAL" | "FULFILLED" | "CANCELLED" | "CLOSED";

export interface StockReservation {
  id: number;
  quantity: Decimal;
  issuedQty: Decimal;
  outstanding: number;
  status: ReservationStatus;
  neededBy: string | null;
  notes: string | null;
  closeReason: string | null;
  closedAt: string | null;
  createdAt: string;
  ticket: { id: number; ticketNumber: string; title: string };
  item: { id: number; sku: string; name: string; unit: string; isLotTracked: boolean; isSerialized: boolean };
  asset: { id: number; name: string; code: string } | null;
  requestedBy: PersonRef | null;
  closedBy: PersonRef | null;
}

export interface TicketConsumption {
  item: { id: number; sku: string; name: string; unit: string };
  issued: number;
  returned: number;
  net: number;
  cost: number | null;
}

export interface TicketParts {
  ticket: {
    id: number;
    ticketNumber: string;
    title: string;
    locationId: number;
    location: { id: number; name: string; code: string } | null;
  };
  reservations: StockReservation[];
  movements: StockMovement[];
  consumption: TicketConsumption[];
  totalCost: number | null;
}

export interface StockEquivalent {
  id: number;
  notes: string | null;
  createdAt: string;
  validatedBy: PersonRef | null;
  equivalent: { id: number; sku: string; name: string; unit: string; archivedAt: string | null };
  free: number;
}

export interface AssetCostRow {
  asset: { id: number; name: string; code: string; category: string | null };
  cost: number;
  tickets: number;
  movements: number;
}

/** Article minimal choisi dans une recherche. */
export interface PickedItem {
  id: number;
  sku: string;
  name: string;
  unit: string;
}

/* ===================== PR 4 : outillage ===================== */

export type InspectionState = "OK" | "DUE_SOON" | "OVERDUE" | "FAIL" | "NONE";

export interface ToolLoan {
  id: number;
  quantity: Decimal;
  status: "OUT" | "RETURNED" | "LOST";
  loanedAt: string;
  dueAt: string;
  returnedAt: string | null;
  returnCondition: string | null;
  notes: string | null;
  returnNotes: string | null;
  item: { id: number; sku: string; name: string; unit: string; type: string };
  lot: { id: number; lotNumber: string | null; serialNumber: string | null } | null;
  fromBin: { id: number };
  fromBinLabel: string | null;
  returnBinLabel: string | null;
  borrower: PersonRef | null;
  lentBy: PersonRef | null;
  receivedBy: PersonRef | null;
  ticket: { id: number; ticketNumber: string; title: string } | null;
  isOverdue: boolean;
  daysLate: number;
}

export interface ToolOverview {
  item: { id: number; sku: string; name: string; unit: string; type: string; isSerialized: boolean; criticality: string };
  available: number;
  quarantine: number;
  onLoan: number;
  overdueLoans: number;
  inspection: { state: InspectionState; nextDueAt: string | null };
}

export interface ToolInspection {
  id: number;
  itemId: number;
  lotId: number | null;
  type: string;
  result: "PASS" | "FAIL";
  performedAt: string;
  nextDueAt: string | null;
  provider: string | null;
  certificateRef: string | null;
  notes: string | null;
  createdAt: string;
  lot: { id: number; lotNumber: string | null; serialNumber: string | null } | null;
  performedBy: PersonRef | null;
  state: InspectionState;
  item?: { id: number; sku: string; name: string } | null;
}

export interface Borrower extends PersonRef {
  role: { code: string };
}

/** Outil choisi dans un formulaire de prêt. */
export interface ToolChoice {
  id: number;
  sku: string;
  name: string;
  unit: string;
  isSerialized: boolean;
}

/* ===================== PR 5 : réapprovisionnement et achats ===================== */

export type PurchaseRequestStatus = "PENDING" | "APPROVED" | "REJECTED" | "ORDERED" | "CANCELLED";
export type PurchaseOrderStatus = "DRAFT" | "APPROVED" | "SENT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CLOSED" | "CANCELLED";

export interface PurchaseSuggestion {
  item: { id: number; sku: string; name: string; unit: string; criticality: string };
  free: number;
  onOrder: number;
  requested: number;
  minQty: number | null;
  reorderPoint: number;
  maxQty: number | null;
  belowMin: boolean;
  suggestedQty: number;
  leadTimeDays: number | null;
  supplier: { id: number; name: string; price: Decimal; supplierRef: string | null } | null;
  suppliers: { id: number; name: string; price: Decimal }[];
}

export interface PurchaseRequest {
  id: number;
  number: string;
  quantity: Decimal;
  neededBy: string | null;
  reason: string;
  notes: string | null;
  status: PurchaseRequestStatus;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  item: { id: number; sku: string; name: string; unit: string };
  ticket: { id: number; ticketNumber: string; title: string } | null;
  supplier: { id: number; name: string } | null;
  requestedBy: PersonRef | null;
  decidedBy: PersonRef | null;
  orderLine: { id: number; order: { id: number; number: string; status: PurchaseOrderStatus } } | null;
}

export interface PurchaseOrderSummary {
  id: number;
  number: string;
  status: PurchaseOrderStatus;
  currency: string;
  expectedAt: string | null;
  createdAt: string;
  approvedAt: string | null;
  sentAt: string | null;
  supplier: { id: number; name: string };
  createdBy: PersonRef | null;
  lineCount: number;
  total: number;
  missingPrices: number;
  receivedPercent: number;
}

export interface PurchaseOrderLine {
  id: number;
  quantity: Decimal;
  receivedQty: Decimal;
  unitPrice: Decimal;
  supplierRef: string | null;
  notes: string | null;
  remaining: number;
  lineTotal: number | null;
  item: {
    id: number;
    sku: string;
    name: string;
    unit: string;
    isLotTracked: boolean;
    isSerialized: boolean;
    defaultBinId: number | null;
    manufacturerRef: string | null;
  };
  requests: { id: number; number: string }[];
}

export interface PurchaseOrderDetail extends Omit<PurchaseOrderSummary, "createdBy"> {
  notes: string | null;
  supplierRef: string | null;
  updatedAt: string;
  closedAt: string | null;
  closeReason: string | null;
  version: number;
  supplier: {
    id: number;
    name: string;
    code: string | null;
    contactName: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
  };
  createdBy: PersonRef | null;
  approvedBy: PersonRef | null;
  sentBy: PersonRef | null;
  closedBy: PersonRef | null;
  lines: PurchaseOrderLine[];
  receipts: StockMovement[];
}

export interface PurchaseOrderLinePayload {
  itemId: number;
  quantity: number;
  unitPrice?: number | null;
  supplierRef?: string | null;
  notes?: string | null;
}

export interface PurchaseReceiptLinePayload {
  lineId: number;
  binId: number;
  quantity: number;
  lotNumber?: string | null;
  expiresAt?: string | null;
  serialNumbers?: string[];
  unitCost?: number | null;
}

/* ===================== PR 6 : inventaires ===================== */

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
  onlyDue: boolean;
  isBlind: boolean;
  criticality: string | null;
  notes: string | null;
  version: number;
  createdAt: string;
  submittedAt: string | null;
  postedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  warehouse: { id: number; name: string; code: string };
  bin: { id: number; label: string } | null;
  category: { id: number; name: string } | null;
  /** Agent chargé du comptage (application mobile) */
  assignedTo: PersonRef | null;
  createdBy: PersonRef | null;
  submittedBy: PersonRef | null;
  postedBy: PersonRef | null;
  cancelledBy: PersonRef | null;
  progress: CountProgress;
}

export interface StockCountDetail extends StockCount {
  varianceValue: number | null;
  expectedHidden: boolean;
  bins: { id: number; label: string }[];
}

export interface StockCountLine {
  id: number;
  status: string;
  expectedQty: Decimal;
  countedQty: Decimal;
  systemQtyAtCount: Decimal;
  countedAt: string | null;
  isExtra: boolean;
  notes: string | null;
  postedDelta: Decimal;
  delta: number | null;
  deltaValue: number | null;
  countedBy: PersonRef | null;
  item: { id: number; sku: string; name: string; unit: string; barcode: string | null; isSerialized: boolean };
  lot: { id: number; lotNumber: string | null; serialNumber: string | null; expiresAt: string | null } | null;
  bin: { id: number; label: string };
}

/* ===================== PR 7 : tableau de bord et rapports ===================== */

export interface StockDashboard {
  generatedAt: string;
  kpis: {
    activeItems: number;
    lowStock: number;
    criticalAlerts: number;
    expiredLots: number;
    expiringSoonLots: number;
    quarantineLines: number;
    openReservations: number;
    overdueLoans: number;
    inspectionsDue: number;
    pendingRequests: number;
    ordersToApprove: number;
    lateOrders: number;
    activeCounts: number;
    itemsDueForCount: number;
    stockValue: number | null;
    itemsWithoutCost: number | null;
  };
  criticalItems: { id: number; sku: string; name: string; unit: string; available: number; minQty: number | null }[];
  activity: { day: string; issues: number; receipts: number; returns: number; issueValue: number }[];
  topConsumed: { itemId: number; sku: string; name: string; unit: string; quantity: number; value: number | null }[];
  countFrequencyDays: Record<string, number>;
}

export type StockReportType = "valuation" | "consumption" | "dormant" | "variances";

export interface StockReportResult {
  from?: string;
  to?: string;
  days?: number;
  lines: Record<string, unknown>[];
  totals: Record<string, unknown>;
}
