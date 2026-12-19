// src/validators/stockValidators.ts
import { z } from 'zod';
import { safeText } from './common';
import {
  STOCK_CRITICALITIES,
  STOCK_DOCUMENT_TYPES,
  STOCK_ITEM_STATUSES,
  STOCK_ITEM_TYPES,
  STOCK_UNITS,
  WAREHOUSE_TYPES,
  ADJUSTMENT_REASONS,
  ISSUE_REASONS,
  QUARANTINE_REASONS,
  SCRAP_REASONS,
  STOCK_BALANCE_STATUSES,
  STOCK_MOVEMENT_TYPES,
  COUNT_STATUSES,
} from '../types/stock.types';

/* ------------------------------ Briques ------------------------------ */

const dbId = z.number().int().positive().max(2_147_483_647);
const queryId = z.coerce.number().int().positive().max(2_147_483_647);
const boolFlag = z.enum(['true', 'false']).transform((value) => value === 'true');

/** Code lisible (SKU, code magasin…) : lettres, chiffres, - _ . / */
const code = (max = 40) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[A-Za-z0-9._/-]+$/, 'Lettres, chiffres et . _ - / uniquement')
    .transform((value) => value.toUpperCase());

const quantity = z.number().nonnegative().max(999_999_999);
const money = z.number().nonnegative().max(9_999_999_999);
const currency = z.string().trim().length(3).regex(/^[A-Za-z]{3}$/).transform((value) => value.toUpperCase());
const optionalText = (max: number) => safeText(1, max).optional().nullable();
const url = z.string().trim().max(300).regex(/^https?:\/\/[^\s"'<>]+$/i, 'URL http(s) attendue');
const photoUrl = z
  .string()
  .trim()
  .max(500)
  .regex(/^(https?:\/\/|\/uploads\/)[^\s"'<>]+$/i, 'URL de photo invalide');

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/* ----------------------------- Catégories ---------------------------- */

export const createCategorySchema = z.object({
  name: safeText(2, 80),
  code: code(40),
  parentId: dbId.optional().nullable(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});
export const updateCategorySchema = createCategorySchema
  .partial()
  .extend({ isActive: z.boolean().optional() });
export type CreateStockCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateStockCategoryInput = z.infer<typeof updateCategorySchema>;

/* ----------------------------- Fournisseurs -------------------------- */

export const createSupplierSchema = z.object({
  name: safeText(2, 120),
  code: code(40).optional().nullable(),
  contactName: optionalText(120),
  phone: z.string().trim().regex(/^\+?[0-9 ().-]{6,25}$/, 'Téléphone invalide').optional().nullable(),
  email: z.string().trim().toLowerCase().max(254).email().optional().nullable(),
  address: optionalText(300),
  website: url.optional().nullable(),
  notes: optionalText(2000),
});
export const updateSupplierSchema = createSupplierSchema
  .partial()
  .extend({ isActive: z.boolean().optional() });
export const listSuppliersQuerySchema = z.object({
  search: z.string().trim().min(1).max(80).optional(),
  includeInactive: boolFlag.optional(),
});
export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

/* ------------------------- Magasins / emplacements ------------------- */

export const createWarehouseSchema = z.object({
  name: safeText(2, 120),
  code: code(30),
  type: z.enum(WAREHOUSE_TYPES).optional(),
  locationId: dbId.optional().nullable(),
  description: optionalText(500),
});
export const updateWarehouseSchema = createWarehouseSchema
  .partial()
  .extend({ isActive: z.boolean().optional() });
export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;
export type UpdateWarehouseInput = z.infer<typeof updateWarehouseSchema>;

const binPart = z.string().trim().min(1).max(20).regex(/^[A-Za-z0-9 ._-]+$/, 'Caractères non autorisés');
export const createBinSchema = z.object({
  code: code(40),
  zone: binPart.optional().nullable(),
  rack: binPart.optional().nullable(),
  shelf: binPart.optional().nullable(),
  bin: binPart.optional().nullable(),
  description: optionalText(300),
});
export const updateBinSchema = createBinSchema.partial().extend({ isActive: z.boolean().optional() });
export type CreateBinInput = z.infer<typeof createBinSchema>;
export type UpdateBinInput = z.infer<typeof updateBinSchema>;

/* ------------------------------ Articles ----------------------------- */

const thresholdsAreConsistent = (data: {
  minQty?: number | null;
  maxQty?: number | null;
  reorderPoint?: number | null;
}) => {
  const { minQty, maxQty, reorderPoint } = data;
  if (minQty != null && maxQty != null && minQty > maxQty) return false;
  if (reorderPoint != null && maxQty != null && reorderPoint > maxQty) return false;
  return true;
};
const THRESHOLD_MESSAGE = 'Seuils incohérents : minimum ≤ seuil de réapprovisionnement ≤ maximum';

const itemBase = z.object({
  sku: code(40),
  name: safeText(2, 150),
  description: optionalText(3000),
  photos: z.array(photoUrl).max(10).optional(),
  type: z.enum(STOCK_ITEM_TYPES),
  categoryId: dbId.optional().nullable(),
  unit: z.enum(STOCK_UNITS),
  brand: optionalText(80),
  manufacturer: optionalText(120),
  manufacturerRef: optionalText(80),
  barcode: z.string().trim().min(3).max(64).regex(/^[A-Za-z0-9._/-]+$/).optional().nullable(),
  criticality: z.enum(STOCK_CRITICALITIES).optional(),
  criticalityReason: optionalText(500),
  status: z.enum(STOCK_ITEM_STATUSES).optional(),
  isStocked: z.boolean().optional(),
  isLotTracked: z.boolean().optional(),
  isSerialized: z.boolean().optional(),
  minQty: quantity.optional().nullable(),
  maxQty: quantity.optional().nullable(),
  reorderPoint: quantity.optional().nullable(),
  safetyQty: quantity.optional().nullable(),
  leadTimeDays: z.number().int().min(0).max(365).optional().nullable(),
  defaultBinId: dbId.optional().nullable(),
  unitCost: money.optional().nullable(),
  currency: currency.optional(),
  notes: optionalText(3000),
});

export const createItemSchema = itemBase.refine(thresholdsAreConsistent, {
  message: THRESHOLD_MESSAGE,
  path: ['minQty'],
});

/** `version` : verrou optimiste, renvoyé tel que lu (évite d'écraser la modification d'un collègue). */
export const updateItemSchema = itemBase
  .partial()
  .extend({ version: z.number().int().min(0) })
  .refine(thresholdsAreConsistent, { message: THRESHOLD_MESSAGE, path: ['minQty'] });

export const listItemsQuerySchema = paginationQuery.extend({
  search: z.string().trim().min(1).max(80).optional(),
  type: z.enum(STOCK_ITEM_TYPES).optional(),
  categoryId: queryId.optional(),
  status: z.enum(STOCK_ITEM_STATUSES).optional(),
  criticality: z.enum(STOCK_CRITICALITIES).optional(),
  warehouseId: queryId.optional(),
  supplierId: queryId.optional(),
  assetId: queryId.optional(),
  includeArchived: boolFlag.optional(),
  lowStock: boolFlag.optional(),
  sortBy: z.enum(['name', 'sku', 'createdAt', 'updatedAt', 'criticality']).default('name'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

export type CreateItemInput = z.infer<typeof createItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export type ListItemsQuery = z.infer<typeof listItemsQuerySchema>;

/* ------------------- Références fournisseur d'un article ------------- */

export const upsertItemSupplierSchema = z.object({
  supplierId: dbId,
  supplierRef: optionalText(80),
  price: money.optional().nullable(),
  currency: currency.optional(),
  minOrderQty: quantity.optional().nullable(),
  leadTimeDays: z.number().int().min(0).max(365).optional().nullable(),
  isPreferred: z.boolean().optional(),
  lastPurchasedAt: z.coerce.date().optional().nullable(),
  notes: optionalText(1000),
});
export type UpsertItemSupplierInput = z.infer<typeof upsertItemSupplierSchema>;

/* ------------------------- Compatibilité équipements ----------------- */

export const addCompatibleAssetSchema = z.object({
  assetId: dbId,
  notes: optionalText(500),
});
export type AddCompatibleAssetInput = z.infer<typeof addCompatibleAssetSchema>;

/* ------------------------------ Documents ---------------------------- */

export const documentMetaSchema = z.object({
  type: z.enum(STOCK_DOCUMENT_TYPES).default('OTHER'),
});

export const auditQuerySchema = paginationQuery.extend({
  entityType: z.enum(['ITEM', 'SUPPLIER', 'WAREHOUSE', 'BIN', 'CATEGORY', 'RESERVATION', 'TICKET_PARTS', 'TOOL_LOAN', 'TOOL_INSPECTION', 'PURCHASE_REQUEST', 'PURCHASE_ORDER', 'COUNT']).optional(),
  entityId: queryId.optional(),
});

/* ===================== PR 2 : quantités et mouvements ===================== */

/** Quantité d'un mouvement : strictement positive, 3 décimales maximum. */
const moveQty = z
  .number()
  .positive()
  .max(9_999_999)
  .refine((value) => Math.abs(Math.round(value * 1000) - value * 1000) < 1e-6, '3 décimales maximum');
const lotText = z.string().trim().min(1).max(60).regex(/^[A-Za-z0-9._/ -]+$/, 'Lettres, chiffres, espace et . _ - / uniquement');
const ticketNumber = z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9._/-]+$/, 'Numéro de ticket invalide');
const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date AAAA-MM-JJ attendue');

export const receiptLineSchema = z.object({
  itemId: dbId,
  binId: dbId,
  quantity: moveQty,
  lotNumber: lotText.optional().nullable(),
  expiresAt: isoDate.optional().nullable(),
  serialNumbers: z.array(lotText).max(200).optional(),
  unitCost: money.optional().nullable(),
});

export const receiptSchema = z.object({
  supplierId: dbId.optional().nullable(),
  reference: optionalText(60),
  notes: optionalText(1000),
  lines: z.array(receiptLineSchema).min(1).max(100),
});
export type ReceiptInput = z.infer<typeof receiptSchema>;
export type ReceiptLineInput = z.infer<typeof receiptLineSchema>;

export const issueSchema = z.object({
  itemId: dbId,
  binId: dbId,
  lotId: dbId.optional().nullable(),
  quantity: moveQty,
  reason: z.enum(ISSUE_REASONS),
  ticketNumber: ticketNumber.optional().nullable(),
  notes: optionalText(1000),
  reservationId: dbId.optional().nullable(),
  issuedToId: dbId.optional().nullable(),
});
export type IssueInput = z.infer<typeof issueSchema>;

export const returnSchema = z.object({
  itemId: dbId,
  binId: dbId,
  lotId: dbId.optional().nullable(),
  quantity: moveQty,
  /** GOOD : remis en stock disponible ; DEFECTIVE : mis en quarantaine */
  condition: z.enum(['GOOD', 'DEFECTIVE']),
  ticketNumber: ticketNumber.optional().nullable(),
  notes: optionalText(1000),
  reservationId: dbId.optional().nullable(),
});
export type ReturnInput = z.infer<typeof returnSchema>;

export const transferSchema = z
  .object({
    itemId: dbId,
    lotId: dbId.optional().nullable(),
    fromBinId: dbId,
    toBinId: dbId,
    status: z.enum(STOCK_BALANCE_STATUSES).default('AVAILABLE'),
    quantity: moveQty,
    notes: optionalText(1000),
  })
  .refine((value) => value.fromBinId !== value.toBinId, { message: 'Emplacement d’arrivée identique au départ', path: ['toBinId'] });
export type TransferInput = z.infer<typeof transferSchema>;

export const adjustSchema = z.object({
  itemId: dbId,
  binId: dbId,
  lotId: dbId.optional().nullable(),
  status: z.enum(STOCK_BALANCE_STATUSES).default('AVAILABLE'),
  /** Quantité réellement comptée : l'écart est calculé par le serveur */
  countedQty: z.number().nonnegative().max(9_999_999),
  reason: z.enum(ADJUSTMENT_REASONS),
  notes: safeText(3, 1000),
});
export type AdjustInput = z.infer<typeof adjustSchema>;

export const quarantineSchema = z.object({
  itemId: dbId,
  binId: dbId,
  lotId: dbId.optional().nullable(),
  quantity: moveQty,
  reason: z.enum(QUARANTINE_REASONS),
  notes: optionalText(1000),
});
export type QuarantineInput = z.infer<typeof quarantineSchema>;

export const releaseSchema = z.object({
  itemId: dbId,
  binId: dbId,
  lotId: dbId.optional().nullable(),
  quantity: moveQty,
  notes: safeText(3, 1000),
});
export type ReleaseInput = z.infer<typeof releaseSchema>;

export const scrapSchema = z.object({
  itemId: dbId,
  binId: dbId,
  lotId: dbId.optional().nullable(),
  status: z.enum(STOCK_BALANCE_STATUSES).default('AVAILABLE'),
  quantity: moveQty,
  reason: z.enum(SCRAP_REASONS),
  notes: safeText(3, 1000),
});
export type ScrapInput = z.infer<typeof scrapSchema>;

export const reverseSchema = z.object({ notes: safeText(3, 1000) });

export const listMovementsQuerySchema = paginationQuery.extend({
  itemId: queryId.optional(),
  warehouseId: queryId.optional(),
  binId: queryId.optional(),
  type: z.enum(STOCK_MOVEMENT_TYPES).optional(),
  ticketId: queryId.optional(),
  userId: queryId.optional(),
  batchId: z.string().trim().uuid().optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});
export type ListMovementsQuery = z.infer<typeof listMovementsQuerySchema>;

/* ===================== PR 3 : pièces des ordres de travail ===================== */

export const createReservationSchema = z.object({
  ticketId: dbId,
  itemId: dbId,
  quantity: moveQty,
  assetId: dbId.optional().nullable(),
  neededBy: isoDate.optional().nullable(),
  notes: optionalText(1000),
});
export type CreateReservationInput = z.infer<typeof createReservationSchema>;

export const cancelReservationSchema = z.object({ reason: safeText(3, 500) });

export const listReservationsQuerySchema = paginationQuery.extend({
  status: z.enum(['ACTIVE', 'OPEN', 'PARTIAL', 'FULFILLED', 'CANCELLED', 'CLOSED']).optional(),
  itemId: queryId.optional(),
  ticketId: queryId.optional(),
});
export type ListReservationsQuery = z.infer<typeof listReservationsQuerySchema>;

export const ticketLookupQuerySchema = z.object({ number: ticketNumber });

export const addEquivalentSchema = z.object({ equivalentId: dbId, notes: optionalText(500) });
export type AddEquivalentInput = z.infer<typeof addEquivalentSchema>;

export const assetCostsQuerySchema = z.object({ from: isoDate.optional(), to: isoDate.optional() });
export type AssetCostsQuery = z.infer<typeof assetCostsQuerySchema>;

/* ===================== PR 4 : outillage ===================== */

export const lendToolSchema = z.object({
  itemId: dbId,
  binId: dbId,
  lotId: dbId.optional().nullable(),
  quantity: moveQty,
  borrowerId: dbId,
  dueAt: isoDate,
  ticketNumber: ticketNumber.optional().nullable(),
  notes: optionalText(1000),
});
export type LendToolInput = z.infer<typeof lendToolSchema>;

export const returnToolSchema = z.object({
  binId: dbId,
  condition: z.enum(['GOOD', 'DAMAGED']),
  notes: optionalText(1000),
});
export type ReturnToolInput = z.infer<typeof returnToolSchema>;

export const lostToolSchema = z.object({ notes: safeText(3, 1000) });
export const extendLoanSchema = z.object({ dueAt: isoDate });

export const listLoansQuerySchema = paginationQuery.extend({
  status: z.enum(['OUT', 'OVERDUE', 'RETURNED', 'LOST']).optional(),
  itemId: queryId.optional(),
  borrowerId: queryId.optional(),
  mine: boolFlag.optional(),
});
export type ListLoansQuery = z.infer<typeof listLoansQuerySchema>;

export const createInspectionSchema = z.object({
  lotId: dbId.optional().nullable(),
  type: z.enum(['CALIBRATION', 'INSPECTION', 'SAFETY_CHECK', 'MAINTENANCE']),
  performedAt: isoDate,
  result: z.enum(['PASS', 'FAIL']),
  nextDueAt: isoDate.optional().nullable(),
  provider: optionalText(120),
  certificateRef: optionalText(80),
  notes: optionalText(1000),
});
export type CreateInspectionInput = z.infer<typeof createInspectionSchema>;

/* ===================== PR 5 : réapprovisionnement et achats ===================== */

export const createPurchaseRequestSchema = z.object({
  itemId: dbId,
  quantity: moveQty,
  neededBy: isoDate.optional().nullable(),
  reason: z.enum(['REORDER', 'WORK_ORDER', 'OTHER']).default('OTHER'),
  ticketNumber: ticketNumber.optional().nullable(),
  supplierId: dbId.optional().nullable(),
  notes: optionalText(1000),
});
export type CreatePurchaseRequestInput = z.infer<typeof createPurchaseRequestSchema>;

export const requestsFromSuggestionsSchema = z.object({
  lines: z
    .array(z.object({ itemId: dbId, quantity: moveQty, supplierId: dbId.optional().nullable() }))
    .min(1)
    .max(100),
});
export type RequestsFromSuggestionsInput = z.infer<typeof requestsFromSuggestionsSchema>;

export const decideRequestSchema = z
  .object({ decision: z.enum(['APPROVE', 'REJECT']), note: optionalText(500) })
  .refine((value) => value.decision === 'APPROVE' || Boolean(value.note), {
    message: 'Motif obligatoire pour un refus',
    path: ['note'],
  });

export const cancelRequestSchema = z.object({ note: safeText(3, 500) });

export const listPurchaseRequestsQuerySchema = paginationQuery.extend({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'ORDERED', 'CANCELLED']).optional(),
  itemId: queryId.optional(),
  mine: boolFlag.optional(),
});
export type ListPurchaseRequestsQuery = z.infer<typeof listPurchaseRequestsQuerySchema>;

const purchaseOrderLineSchema = z.object({
  itemId: dbId,
  quantity: moveQty,
  unitPrice: money.optional().nullable(),
  supplierRef: optionalText(80),
  notes: optionalText(500),
});

export const createPurchaseOrderSchema = z.object({
  supplierId: dbId,
  expectedAt: isoDate.optional().nullable(),
  notes: optionalText(2000),
  lines: z.array(purchaseOrderLineSchema).min(1).max(200),
});
export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;

export const updatePurchaseOrderSchema = z.object({
  version: z.number().int().min(0),
  expectedAt: isoDate.optional().nullable(),
  notes: optionalText(2000),
  lines: z.array(purchaseOrderLineSchema).min(1).max(200),
});
export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderSchema>;

export const orderFromRequestsSchema = z.object({
  supplierId: dbId,
  requestIds: z.array(dbId).min(1).max(200),
  expectedAt: isoDate.optional().nullable(),
  notes: optionalText(2000),
});
export type OrderFromRequestsInput = z.infer<typeof orderFromRequestsSchema>;

export const approveOrderSchema = z.object({ version: z.number().int().min(0) });

export const markSentSchema = z.object({
  supplierRef: optionalText(80),
  expectedAt: isoDate.optional().nullable(),
});
export type MarkSentInput = z.infer<typeof markSentSchema>;

export const closeOrderSchema = z.object({ reason: safeText(3, 500) });

export const receiveOrderSchema = z.object({
  reference: optionalText(60),
  notes: optionalText(1000),
  lines: z
    .array(
      z.object({
        lineId: dbId,
        binId: dbId,
        quantity: moveQty,
        lotNumber: lotText.optional().nullable(),
        expiresAt: isoDate.optional().nullable(),
        serialNumbers: z.array(lotText).max(200).optional(),
        unitCost: money.optional().nullable(),
      }),
    )
    .min(1)
    .max(100),
});
export type ReceiveOrderInput = z.infer<typeof receiveOrderSchema>;

export const listPurchaseOrdersQuerySchema = paginationQuery.extend({
  status: z.enum(['DRAFT', 'APPROVED', 'SENT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED']).optional(),
  supplierId: queryId.optional(),
  open: boolFlag.optional(),
});
export type ListPurchaseOrdersQuery = z.infer<typeof listPurchaseOrdersQuerySchema>;

/* ===================== PR 6 : inventaires ===================== */

const countQty = z.number().nonnegative().max(9_999_999).multipleOf(0.001);

export const createCountSchema = z.object({
  title: safeText(3, 120),
  warehouseId: dbId,
  binId: dbId.optional().nullable(),
  categoryId: dbId.optional().nullable(),
  criticality: z.enum(STOCK_CRITICALITIES).optional().nullable(),
  onlyDue: z.boolean().default(false),
  isBlind: z.boolean().default(true),
  notes: optionalText(1000),
  /** Agent qui fera le comptage depuis l'application mobile */
  assignedToId: dbId,
});
export type CreateCountInput = z.infer<typeof createCountSchema>;

export const listCountsQuerySchema = paginationQuery.extend({
  status: z.enum(COUNT_STATUSES).optional(),
  warehouseId: queryId.optional(),
  /** Réservé au serveur : un agent ne voit que les inventaires qui lui sont confiés */
  assignedToId: queryId.optional(),
});
export type ListCountsQuery = z.infer<typeof listCountsQuerySchema>;

export const countLinesQuerySchema = z.object({
  binId: queryId.optional(),
  search: z.string().trim().max(80).optional(),
  pending: boolFlag.optional(),
});
export type CountLinesQuery = z.infer<typeof countLinesQuerySchema>;

export const enterCountSchema = z.object({
  countedQty: countQty,
  notes: optionalText(500),
});
export type EnterCountInput = z.infer<typeof enterCountSchema>;

export const addCountLineSchema = z.object({
  itemId: dbId,
  binId: dbId,
  lotId: dbId.optional().nullable(),
  countedQty: countQty,
  notes: optionalText(500),
});
export type AddCountLineInput = z.infer<typeof addCountLineSchema>;

export const countVersionSchema = z.object({ version: z.number().int().min(0) });
export const assignCountSchema = z.object({ version: z.number().int().min(0), assignedToId: dbId });
export const cancelCountSchema = z.object({ version: z.number().int().min(0), reason: safeText(3, 500) });

/* ===================== PR 7 : tableau de bord et rapports ===================== */

export const reportQuerySchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  warehouseId: queryId.optional(),
  categoryId: queryId.optional(),
  days: z.coerce.number().int().min(7).max(3650).optional(),
});
export type ReportQuery = z.infer<typeof reportQuerySchema>;
