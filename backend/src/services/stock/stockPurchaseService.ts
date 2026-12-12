// src/services/stock/stockPurchaseService.ts
// =====================================================================
// Magasin — PR 5 : réapprovisionnement et achats.
//   Suggestions (calculées) → demandes d'achat → bon de commande
//   (brouillon → validé → envoyé) → réceptions liées au bon.
// Aucune commande n'est transmise automatiquement : « envoyé » est une
// action manuelle, possible seulement après la validation d'un responsable.
// =====================================================================
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { conflict, forbidden, notFound, unprocessable } from '../../utils/appError';
import { buildPageMeta } from '../../types/service.types';
import { COUNTABLE_UNITS, DEFAULT_CURRENCY, OPEN_ORDER_STATUSES } from '../../types/stock.types';
import { recordAudit } from './stockAuditService';
import { dec, freeQuantity, movementSelect, presentMovement, receive, resolveTicket, run } from './stockMovementService';
import type {
  CreatePurchaseOrderInput,
  CreatePurchaseRequestInput,
  ListPurchaseOrdersQuery,
  ListPurchaseRequestsQuery,
  MarkSentInput,
  OrderFromRequestsInput,
  ReceiveOrderInput,
  RequestsFromSuggestionsInput,
  UpdatePurchaseOrderInput,
} from '../../validators/stockValidators';

type Tx = Prisma.TransactionClient;
type Dec = Prisma.Decimal;
const personSelect = { select: { id: true, firstName: true, lastName: true } } as const;
const parseDate = (value: string) => new Date(`${value}T00:00:00Z`);
const formatNumber = (prefix: 'DA' | 'BC', id: number) => `${prefix}-${new Date().getUTCFullYear()}-${String(id).padStart(5, '0')}`;
const round2 = (value: number) => Math.round(value * 100) / 100;
const CRITICALITY_ORDER: Record<string, number> = { CRITICAL: 0, IMPORTANT: 1, NORMAL: 2 };

function assertQuantity(sku: string, unit: string, quantity: number) {
  if (COUNTABLE_UNITS.includes(unit) && !Number.isInteger(quantity)) {
    throw unprocessable(`Quantité entière attendue pour ${sku} (unité : ${unit})`);
  }
}

async function assertSupplier(tx: Tx, supplierId: number) {
  const supplier = await tx.supplier.findUnique({ where: { id: supplierId }, select: { isActive: true } });
  if (!supplier) throw notFound('Fournisseur introuvable');
  if (!supplier.isActive) throw unprocessable('Fournisseur désactivé');
}

/* ============================== Suggestions ============================== */

/**
 * Articles à réapprovisionner : stock libre (hors réservations) + quantités déjà
 * commandées + demandes en cours ≤ seuil. Quantité proposée = jusqu'au stock
 * maximum (ou 2 × le seuil), arrondie au minimum de commande du fournisseur.
 */
export async function listSuggestions() {
  const items = await prisma.stockItem.findMany({
    where: { archivedAt: null, isStocked: true, reorderPoint: { not: null }, status: { not: 'OBSOLETE' } },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      sku: true,
      name: true,
      unit: true,
      criticality: true,
      minQty: true,
      reorderPoint: true,
      maxQty: true,
      leadTimeDays: true,
      suppliers: {
        where: { supplier: { isActive: true } },
        orderBy: [{ isPreferred: 'desc' }, { price: 'asc' }],
        select: {
          price: true,
          minOrderQty: true,
          leadTimeDays: true,
          supplierRef: true,
          isPreferred: true,
          supplier: { select: { id: true, name: true } },
        },
      },
    },
  });
  if (items.length === 0) return [];
  const ids = items.map((item) => item.id);
  const [openLines, openRequests] = await Promise.all([
    prisma.stockPurchaseOrderLine.findMany({
      where: { itemId: { in: ids }, order: { status: { in: [...OPEN_ORDER_STATUSES] } } },
      select: { itemId: true, quantity: true, receivedQty: true },
    }),
    prisma.stockPurchaseRequest.findMany({
      where: { itemId: { in: ids }, status: { in: ['PENDING', 'APPROVED'] } },
      select: { itemId: true, quantity: true },
    }),
  ]);

  const suggestions = [];
  for (const item of items) {
    const { free } = await freeQuantity(prisma, item.id);
    const freeQty = free.toNumber();
    const onOrder = openLines
      .filter((line) => line.itemId === item.id)
      .reduce((sum, line) => sum + Math.max(0, Number(line.quantity) - Number(line.receivedQty)), 0);
    const requested = openRequests.filter((request) => request.itemId === item.id).reduce((sum, request) => sum + Number(request.quantity), 0);
    const projected = freeQty + onOrder + requested;
    const reorderPoint = Number(item.reorderPoint);
    if (projected > reorderPoint) continue;

    const target = item.maxQty !== null ? Number(item.maxQty) : Math.max(reorderPoint * 2, 1);
    const preferred = item.suppliers[0] ?? null;
    let quantity = Math.max(target - projected, 0);
    const minOrder = preferred?.minOrderQty !== null && preferred?.minOrderQty !== undefined ? Number(preferred.minOrderQty) : 0;
    if (quantity > 0 && quantity < minOrder) quantity = minOrder;
    quantity = COUNTABLE_UNITS.includes(item.unit) ? Math.ceil(quantity) : Math.round(quantity * 1000) / 1000;
    if (quantity <= 0) continue;

    suggestions.push({
      item: { id: item.id, sku: item.sku, name: item.name, unit: item.unit, criticality: item.criticality },
      free: freeQty,
      onOrder,
      requested,
      minQty: item.minQty !== null ? Number(item.minQty) : null,
      reorderPoint,
      maxQty: item.maxQty !== null ? Number(item.maxQty) : null,
      belowMin: item.minQty !== null && freeQty < Number(item.minQty),
      suggestedQty: quantity,
      leadTimeDays: preferred?.leadTimeDays ?? item.leadTimeDays,
      supplier: preferred
        ? { id: preferred.supplier.id, name: preferred.supplier.name, price: preferred.price, supplierRef: preferred.supplierRef }
        : null,
      suppliers: item.suppliers.map((link) => ({ id: link.supplier.id, name: link.supplier.name, price: link.price })),
    });
  }
  return suggestions.sort(
    (a, b) =>
      (CRITICALITY_ORDER[a.item.criticality] ?? 3) - (CRITICALITY_ORDER[b.item.criticality] ?? 3) ||
      Number(b.belowMin) - Number(a.belowMin) ||
      a.item.name.localeCompare(b.item.name),
  );
}

/* ============================ Demandes d'achat ============================ */

const requestSelect = {
  id: true,
  number: true,
  quantity: true,
  neededBy: true,
  reason: true,
  notes: true,
  status: true,
  decidedAt: true,
  decisionNote: true,
  createdAt: true,
  item: { select: { id: true, sku: true, name: true, unit: true } },
  ticket: { select: { id: true, ticketNumber: true, title: true } },
  supplier: { select: { id: true, name: true } },
  requestedBy: personSelect,
  decidedBy: personSelect,
  orderLine: { select: { id: true, order: { select: { id: true, number: true, status: true } } } },
} satisfies Prisma.StockPurchaseRequestSelect;

export async function getRequest(id: number) {
  const request = await prisma.stockPurchaseRequest.findUnique({ where: { id }, select: requestSelect });
  if (!request) throw notFound('Demande d’achat introuvable');
  return request;
}

export async function listRequests(query: ListPurchaseRequestsQuery, userId: number | null) {
  const where: Prisma.StockPurchaseRequestWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.itemId ? { itemId: query.itemId } : {}),
    ...(query.mine && userId ? { requestedById: userId } : {}),
  };
  const [total, rows] = await prisma.$transaction([
    prisma.stockPurchaseRequest.count({ where }),
    prisma.stockPurchaseRequest.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: requestSelect,
    }),
  ]);
  return { items: rows, meta: buildPageMeta(query.page, query.limit, total) };
}

async function createRequestTx(
  tx: Tx,
  data: {
    itemId: number;
    quantity: number;
    reason: string;
    neededBy?: Date | null;
    ticketId?: number | null;
    supplierId?: number | null;
    notes?: string | null;
  },
  userId: number | null,
) {
  const item = await tx.stockItem.findUnique({ where: { id: data.itemId }, select: { id: true, sku: true, unit: true, archivedAt: true } });
  if (!item) throw notFound('Article introuvable');
  if (item.archivedAt) throw unprocessable(`${item.sku} est archivé`);
  assertQuantity(item.sku, item.unit, data.quantity);
  if (data.supplierId) await assertSupplier(tx, data.supplierId);
  const created = await tx.stockPurchaseRequest.create({
    data: {
      number: `TMP-${randomUUID()}`,
      itemId: item.id,
      quantity: dec(data.quantity),
      neededBy: data.neededBy ?? null,
      reason: data.reason,
      ticketId: data.ticketId ?? null,
      supplierId: data.supplierId ?? null,
      notes: data.notes ?? null,
      requestedById: userId,
    },
    select: { id: true },
  });
  await tx.stockPurchaseRequest.update({ where: { id: created.id }, data: { number: formatNumber('DA', created.id) } });
  await recordAudit(tx, {
    entityType: 'PURCHASE_REQUEST',
    entityId: created.id,
    action: 'CREATED',
    userId,
    changes: { itemId: item.id, quantity: data.quantity, reason: data.reason },
  });
  return created.id;
}

export async function createRequest(input: CreatePurchaseRequestInput, userId: number | null) {
  const id = await run(async (tx) => {
    const ticketId = await resolveTicket(tx, input.ticketNumber);
    return createRequestTx(
      tx,
      {
        itemId: input.itemId,
        quantity: input.quantity,
        reason: input.reason,
        neededBy: input.neededBy ? parseDate(input.neededBy) : null,
        ticketId,
        supplierId: input.supplierId ?? null,
        notes: input.notes ?? null,
      },
      userId,
    );
  });
  return getRequest(id);
}

export async function createRequestsFromSuggestions(input: RequestsFromSuggestionsInput, userId: number | null) {
  const ids = await run(async (tx) => {
    const created: number[] = [];
    for (const line of input.lines) {
      created.push(
        await createRequestTx(tx, { itemId: line.itemId, quantity: line.quantity, reason: 'REORDER', supplierId: line.supplierId ?? null }, userId),
      );
    }
    return created;
  });
  return prisma.stockPurchaseRequest.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' }, select: requestSelect });
}

export async function decideRequest(id: number, decision: 'APPROVE' | 'REJECT', note: string | null | undefined, userId: number | null) {
  await run(async (tx) => {
    const updated = await tx.stockPurchaseRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        decidedById: userId,
        decidedAt: new Date(),
        decisionNote: note ?? null,
      },
    });
    if (updated.count === 0) {
      const exists = await tx.stockPurchaseRequest.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw notFound('Demande d’achat introuvable');
      throw unprocessable('Seule une demande en attente peut être validée ou refusée');
    }
    await recordAudit(tx, {
      entityType: 'PURCHASE_REQUEST',
      entityId: id,
      action: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
      userId,
      changes: { note: note ?? null },
    });
  });
  return getRequest(id);
}

export async function cancelRequest(id: number, note: string, userId: number | null, canManageAll: boolean) {
  await run(async (tx) => {
    const request = await tx.stockPurchaseRequest.findUnique({ where: { id }, select: { status: true, requestedById: true } });
    if (!request) throw notFound('Demande d’achat introuvable');
    if (!canManageAll && request.requestedById !== userId) throw forbidden('Vous ne pouvez annuler que vos propres demandes');
    const updated = await tx.stockPurchaseRequest.updateMany({
      where: { id, status: { in: ['PENDING', 'APPROVED'] }, orderLineId: null },
      data: { status: 'CANCELLED', decidedById: userId, decidedAt: new Date(), decisionNote: note },
    });
    if (updated.count === 0) throw unprocessable('Cette demande ne peut plus être annulée (déjà commandée, refusée ou annulée)');
    await recordAudit(tx, { entityType: 'PURCHASE_REQUEST', entityId: id, action: 'CANCELLED', userId, changes: { note } });
  });
  return getRequest(id);
}

/* ============================ Bons de commande ============================ */

const orderListSelect = {
  id: true,
  number: true,
  status: true,
  currency: true,
  expectedAt: true,
  createdAt: true,
  approvedAt: true,
  sentAt: true,
  supplier: { select: { id: true, name: true } },
  createdBy: personSelect,
  lines: { select: { quantity: true, receivedQty: true, unitPrice: true } },
} satisfies Prisma.StockPurchaseOrderSelect;

const orderDetailSelect = {
  id: true,
  number: true,
  status: true,
  currency: true,
  expectedAt: true,
  notes: true,
  supplierRef: true,
  createdAt: true,
  updatedAt: true,
  approvedAt: true,
  sentAt: true,
  closedAt: true,
  closeReason: true,
  version: true,
  supplier: { select: { id: true, name: true, code: true, contactName: true, phone: true, email: true, address: true } },
  createdBy: personSelect,
  approvedBy: personSelect,
  sentBy: personSelect,
  closedBy: personSelect,
  lines: {
    orderBy: { id: 'asc' },
    select: {
      id: true,
      quantity: true,
      receivedQty: true,
      unitPrice: true,
      supplierRef: true,
      notes: true,
      item: {
        select: { id: true, sku: true, name: true, unit: true, isLotTracked: true, isSerialized: true, defaultBinId: true, manufacturerRef: true },
      },
      requests: { select: { id: true, number: true } },
    },
  },
} satisfies Prisma.StockPurchaseOrderSelect;

type LineAmounts = { quantity: Dec; receivedQty: Dec; unitPrice: Dec | null };
const summarize = (lines: LineAmounts[]) => {
  const ordered = lines.reduce((sum, line) => sum + Number(line.quantity), 0);
  const received = lines.reduce((sum, line) => sum + Math.min(Number(line.receivedQty), Number(line.quantity)), 0);
  const total = lines.reduce((sum, line) => sum + (line.unitPrice !== null ? Number(line.quantity) * Number(line.unitPrice) : 0), 0);
  return {
    lineCount: lines.length,
    total: round2(total),
    missingPrices: lines.filter((line) => line.unitPrice === null).length,
    receivedPercent: ordered > 0 ? Math.round((received / ordered) * 100) : 0,
  };
};

export async function listOrders(query: ListPurchaseOrdersQuery) {
  const where: Prisma.StockPurchaseOrderWhereInput = {
    ...(query.status ? { status: query.status } : query.open ? { status: { in: [...OPEN_ORDER_STATUSES] } } : {}),
    ...(query.supplierId ? { supplierId: query.supplierId } : {}),
  };
  const [total, rows] = await prisma.$transaction([
    prisma.stockPurchaseOrder.count({ where }),
    prisma.stockPurchaseOrder.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: orderListSelect,
    }),
  ]);
  return {
    items: rows.map(({ lines, ...order }) => ({ ...order, ...summarize(lines) })),
    meta: buildPageMeta(query.page, query.limit, total),
  };
}

export async function getOrder(id: number) {
  const order = await prisma.stockPurchaseOrder.findUnique({ where: { id }, select: orderDetailSelect });
  if (!order) throw notFound('Bon de commande introuvable');
  const receipts = await prisma.stockMovement.findMany({
    where: { purchaseOrderId: id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: movementSelect,
  });
  return {
    ...order,
    ...summarize(order.lines),
    lines: order.lines.map((line) => ({
      ...line,
      remaining: Math.max(0, Number(line.quantity) - Number(line.receivedQty)),
      lineTotal: line.unitPrice !== null ? round2(Number(line.quantity) * Number(line.unitPrice)) : null,
    })),
    receipts: receipts.map(presentMovement),
  };
}

type LineInput = { itemId: number; quantity: number; unitPrice?: number | null; supplierRef?: string | null; notes?: string | null };

/** Contrôle les lignes et complète prix / référence depuis la fiche fournisseur de l'article. */
async function buildLines(tx: Tx, supplierId: number, lines: LineInput[]) {
  const built = [];
  for (const [index, line] of lines.entries()) {
    const item = await tx.stockItem.findUnique({
      where: { id: line.itemId },
      select: {
        id: true,
        sku: true,
        unit: true,
        archivedAt: true,
        suppliers: { where: { supplierId }, select: { price: true, supplierRef: true } },
      },
    });
    if (!item) throw notFound(`Article introuvable (ligne ${index + 1})`);
    if (item.archivedAt) throw unprocessable(`${item.sku} est archivé (ligne ${index + 1})`);
    assertQuantity(item.sku, item.unit, line.quantity);
    const link = item.suppliers[0];
    built.push({
      itemId: item.id,
      quantity: dec(line.quantity),
      unitPrice: line.unitPrice ?? link?.price ?? null,
      supplierRef: line.supplierRef ?? link?.supplierRef ?? null,
      notes: line.notes ?? null,
    });
  }
  return built;
}

export async function createOrder(input: CreatePurchaseOrderInput, userId: number | null) {
  const id = await run(async (tx) => {
    await assertSupplier(tx, input.supplierId);
    const lines = await buildLines(tx, input.supplierId, input.lines);
    const order = await tx.stockPurchaseOrder.create({
      data: {
        number: `TMP-${randomUUID()}`,
        supplierId: input.supplierId,
        currency: DEFAULT_CURRENCY,
        expectedAt: input.expectedAt ? parseDate(input.expectedAt) : null,
        notes: input.notes ?? null,
        createdById: userId,
        lines: { create: lines },
      },
      select: { id: true },
    });
    await tx.stockPurchaseOrder.update({ where: { id: order.id }, data: { number: formatNumber('BC', order.id) } });
    await recordAudit(tx, { entityType: 'PURCHASE_ORDER', entityId: order.id, action: 'CREATED', userId, changes: { supplierId: input.supplierId, lines: lines.length } });
    return order.id;
  });
  return getOrder(id);
}

/** Modifier un brouillon (verrou optimiste). Les demandes liées restent rattachées par article. */
export async function updateOrder(id: number, input: UpdatePurchaseOrderInput, userId: number | null) {
  await run(async (tx) => {
    const order = await tx.stockPurchaseOrder.findUnique({
      where: { id },
      select: { status: true, supplierId: true, lines: { select: { id: true } } },
    });
    if (!order) throw notFound('Bon de commande introuvable');
    if (order.status !== 'DRAFT') throw unprocessable('Seul un brouillon peut être modifié');
    const bumped = await tx.stockPurchaseOrder.updateMany({
      where: { id, status: 'DRAFT', version: input.version },
      data: {
        version: { increment: 1 },
        expectedAt: input.expectedAt ? parseDate(input.expectedAt) : null,
        notes: input.notes ?? null,
      },
    });
    if (bumped.count === 0) throw conflict('Ce bon a été modifié entre-temps : rechargez la page');

    const lines = await buildLines(tx, order.supplierId, input.lines);
    const linked = await tx.stockPurchaseRequest.findMany({
      where: { orderLineId: { in: order.lines.map((line) => line.id) } },
      select: { id: true, itemId: true },
    });
    if (linked.length) {
      await tx.stockPurchaseRequest.updateMany({ where: { id: { in: linked.map((request) => request.id) } }, data: { orderLineId: null } });
    }
    await tx.stockPurchaseOrderLine.deleteMany({ where: { orderId: id } });
    for (const line of lines) {
      const created = await tx.stockPurchaseOrderLine.create({ data: { ...line, orderId: id }, select: { id: true, itemId: true } });
      const requestIds = linked.filter((request) => request.itemId === created.itemId).map((request) => request.id);
      if (requestIds.length) {
        await tx.stockPurchaseRequest.updateMany({ where: { id: { in: requestIds } }, data: { orderLineId: created.id } });
      }
    }
    // Article retiré du bon : ses demandes redeviennent « validées », à commander ailleurs.
    const orphans = linked.filter((request) => !lines.some((line) => line.itemId === request.itemId)).map((request) => request.id);
    if (orphans.length) {
      await tx.stockPurchaseRequest.updateMany({ where: { id: { in: orphans } }, data: { status: 'APPROVED' } });
    }
    await recordAudit(tx, { entityType: 'PURCHASE_ORDER', entityId: id, action: 'UPDATED', userId, changes: { lines: lines.length } });
  });
  return getOrder(id);
}

/** Regroupe des demandes validées en un bon de commande brouillon (une ligne par article). */
export async function orderFromRequests(input: OrderFromRequestsInput, userId: number | null) {
  const id = await run(async (tx) => {
    await assertSupplier(tx, input.supplierId);
    const requestIds = [...new Set(input.requestIds)];
    const requests = await tx.stockPurchaseRequest.findMany({
      where: { id: { in: requestIds } },
      select: { id: true, number: true, status: true, itemId: true, quantity: true, orderLineId: true },
    });
    if (requests.length !== requestIds.length) throw notFound('Demande d’achat introuvable');
    const invalid = requests.find((request) => request.status !== 'APPROVED' || request.orderLineId !== null);
    if (invalid) throw unprocessable(`${invalid.number} n’est pas une demande validée en attente de commande`);

    const byItem = new Map<number, { quantity: Dec; requestIds: number[] }>();
    for (const request of requests) {
      const entry = byItem.get(request.itemId) ?? { quantity: dec(0), requestIds: [] };
      entry.quantity = entry.quantity.plus(request.quantity);
      entry.requestIds.push(request.id);
      byItem.set(request.itemId, entry);
    }
    const lines = await buildLines(
      tx,
      input.supplierId,
      [...byItem.entries()].map(([itemId, entry]) => ({ itemId, quantity: entry.quantity.toNumber() })),
    );
    const order = await tx.stockPurchaseOrder.create({
      data: {
        number: `TMP-${randomUUID()}`,
        supplierId: input.supplierId,
        currency: DEFAULT_CURRENCY,
        expectedAt: input.expectedAt ? parseDate(input.expectedAt) : null,
        notes: input.notes ?? null,
        createdById: userId,
      },
      select: { id: true },
    });
    await tx.stockPurchaseOrder.update({ where: { id: order.id }, data: { number: formatNumber('BC', order.id) } });
    for (const line of lines) {
      const created = await tx.stockPurchaseOrderLine.create({ data: { ...line, orderId: order.id }, select: { id: true } });
      const ids = byItem.get(line.itemId)?.requestIds ?? [];
      // Condition sur le statut : deux personnes ne peuvent pas commander la même demande.
      const updated = await tx.stockPurchaseRequest.updateMany({
        where: { id: { in: ids }, status: 'APPROVED', orderLineId: null },
        data: { status: 'ORDERED', orderLineId: created.id },
      });
      if (updated.count !== ids.length) throw conflict('Une des demandes vient d’être commandée par quelqu’un d’autre : rechargez la page');
    }
    await recordAudit(tx, {
      entityType: 'PURCHASE_ORDER',
      entityId: order.id,
      action: 'CREATED',
      userId,
      changes: { supplierId: input.supplierId, fromRequests: requestIds },
    });
    return order.id;
  });
  return getOrder(id);
}

/** Validation humaine : le responsable valide la version qu'il a sous les yeux. */
export async function approveOrder(id: number, version: number, userId: number | null) {
  await run(async (tx) => {
    const order = await tx.stockPurchaseOrder.findUnique({ where: { id }, select: { status: true, _count: { select: { lines: true } } } });
    if (!order) throw notFound('Bon de commande introuvable');
    if (order.status !== 'DRAFT') throw unprocessable('Seul un brouillon peut être validé');
    if (order._count.lines === 0) throw unprocessable('Le bon de commande est vide');
    const updated = await tx.stockPurchaseOrder.updateMany({
      where: { id, status: 'DRAFT', version },
      data: { status: 'APPROVED', approvedById: userId, approvedAt: new Date(), version: { increment: 1 } },
    });
    if (updated.count === 0) throw conflict('Ce bon a été modifié entre-temps : rechargez la page avant de le valider');
    await recordAudit(tx, { entityType: 'PURCHASE_ORDER', entityId: id, action: 'APPROVED', userId });
  });
  return getOrder(id);
}

/** « Envoyé » est déclaré par une personne (mail, téléphone…) : rien n'est transmis automatiquement. */
export async function markSent(id: number, input: MarkSentInput, userId: number | null) {
  await run(async (tx) => {
    const updated = await tx.stockPurchaseOrder.updateMany({
      where: { id, status: 'APPROVED' },
      data: {
        status: 'SENT',
        sentById: userId,
        sentAt: new Date(),
        ...(input.supplierRef !== undefined ? { supplierRef: input.supplierRef } : {}),
        ...(input.expectedAt ? { expectedAt: parseDate(input.expectedAt) } : {}),
      },
    });
    if (updated.count === 0) {
      const exists = await tx.stockPurchaseOrder.findUnique({ where: { id }, select: { status: true } });
      if (!exists) throw notFound('Bon de commande introuvable');
      throw unprocessable('Le bon doit être validé par un responsable avant d’être marqué comme envoyé');
    }
    await recordAudit(tx, { entityType: 'PURCHASE_ORDER', entityId: id, action: 'SENT', userId, changes: { supplierRef: input.supplierRef ?? null } });
  });
  return getOrder(id);
}

/** Annuler un bon sans réception. Les demandes liées redeviennent « validées ». */
export async function cancelOrder(id: number, reason: string, userId: number | null) {
  await run(async (tx) => {
    const order = await tx.stockPurchaseOrder.findUnique({
      where: { id },
      select: { status: true, lines: { select: { id: true, receivedQty: true } } },
    });
    if (!order) throw notFound('Bon de commande introuvable');
    if (order.lines.some((line) => dec(line.receivedQty).greaterThan(0))) {
      throw unprocessable('Des marchandises ont déjà été reçues : utilisez « Solder » pour clôturer le bon');
    }
    const updated = await tx.stockPurchaseOrder.updateMany({
      where: { id, status: { in: ['DRAFT', 'APPROVED', 'SENT'] } },
      data: { status: 'CANCELLED', closedById: userId, closedAt: new Date(), closeReason: reason },
    });
    if (updated.count === 0) throw unprocessable('Ce bon ne peut plus être annulé');
    await tx.stockPurchaseRequest.updateMany({
      where: { orderLineId: { in: order.lines.map((line) => line.id) } },
      data: { status: 'APPROVED', orderLineId: null },
    });
    await recordAudit(tx, { entityType: 'PURCHASE_ORDER', entityId: id, action: 'CANCELLED', userId, changes: { reason } });
  });
  return getOrder(id);
}

/** Solder un bon reçu en partie : le reliquat est abandonné. */
export async function closeOrder(id: number, reason: string, userId: number | null) {
  await run(async (tx) => {
    const updated = await tx.stockPurchaseOrder.updateMany({
      where: { id, status: 'PARTIALLY_RECEIVED' },
      data: { status: 'CLOSED', closedById: userId, closedAt: new Date(), closeReason: reason },
    });
    if (updated.count === 0) {
      const exists = await tx.stockPurchaseOrder.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw notFound('Bon de commande introuvable');
      throw unprocessable('Seul un bon reçu en partie peut être soldé');
    }
    await recordAudit(tx, { entityType: 'PURCHASE_ORDER', entityId: id, action: 'CLOSED', userId, changes: { reason } });
  });
  return getOrder(id);
}

/** Réception liée au bon : réutilise la réception de la PR 2 (lots, n° de série, coûts). */
export async function receiveOrder(id: number, input: ReceiveOrderInput, userId: number | null) {
  const order = await prisma.stockPurchaseOrder.findUnique({ where: { id }, select: { lines: { select: { id: true, itemId: true } } } });
  if (!order) throw notFound('Bon de commande introuvable');
  const lines = input.lines.map((line, index) => {
    const orderLine = order.lines.find((candidate) => candidate.id === line.lineId);
    if (!orderLine) throw unprocessable(`Ligne ${index + 1} : elle ne fait pas partie de ce bon`);
    return {
      itemId: orderLine.itemId,
      binId: line.binId,
      quantity: line.quantity,
      lotNumber: line.lotNumber ?? null,
      expiresAt: line.expiresAt ?? null,
      serialNumbers: line.serialNumbers,
      unitCost: line.unitCost ?? null,
    };
  });
  const result = await receive(
    { supplierId: null, reference: input.reference ?? null, notes: input.notes ?? null, lines },
    userId,
    { orderId: id, lineIds: input.lines.map((line) => line.lineId) },
  );
  return { batchId: result.batchId, order: await getOrder(id) };
}
