// src/services/stock/stockWorkOrderService.ts
// =====================================================================
// Magasin — PR 3 : pièces liées aux ordres de travail (tickets).
// Réservations, consommation réelle, coût par ticket et par équipement,
// équivalences validées. Les quantités ne bougent que via stockMovementService.
// =====================================================================
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { conflict, forbidden, notFound, unprocessable } from '../../utils/appError';
import { buildPageMeta } from '../../types/service.types';
import { recordAudit } from './stockAuditService';
import {
  checkQuantity,
  dec,
  freeQuantity,
  loadItem,
  lockItem,
  movementSelect,
  presentMovement,
  run,
} from './stockMovementService';
import type {
  AddEquivalentInput,
  AssetCostsQuery,
  CreateReservationInput,
  ListReservationsQuery,
} from '../../validators/stockValidators';

const ACTIVE = ['OPEN', 'PARTIAL'];
const personSelect = { select: { id: true, firstName: true, lastName: true } } as const;
const round2 = (value: number) => Math.round(value * 100) / 100;
const fmtQ = (value: Prisma.Decimal | number) =>
  Math.max(0, Number(value)).toLocaleString('fr-FR', { maximumFractionDigits: 3 });

const reservationSelect = {
  id: true,
  quantity: true,
  issuedQty: true,
  status: true,
  neededBy: true,
  notes: true,
  closeReason: true,
  closedAt: true,
  createdAt: true,
  ticket: { select: { id: true, ticketNumber: true, title: true } },
  item: { select: { id: true, sku: true, name: true, unit: true, isLotTracked: true, isSerialized: true } },
  asset: { select: { id: true, name: true, code: true } },
  requestedBy: personSelect,
  closedBy: personSelect,
} satisfies Prisma.StockReservationSelect;

type ReservationRow = Prisma.StockReservationGetPayload<{ select: typeof reservationSelect }>;
const presentReservation = (reservation: ReservationRow) => ({
  ...reservation,
  outstanding: ACTIVE.includes(reservation.status)
    ? Math.max(0, Number(reservation.quantity) - Number(reservation.issuedQty))
    : 0,
});

/** Sens d'un mouvement pour la consommation : sortie +, retour −, annulation = inverse. */
const SIGN: Record<string, number> = { ISSUE: 1, RETURN: -1 };
const signOf = (movement: { type: string; reason: string | null }) =>
  movement.type === 'REVERSAL' ? -(SIGN[movement.reason ?? ''] ?? 0) : SIGN[movement.type] ?? 0;

/* ------------------------------ Réservations ----------------------------- */

export async function getReservation(id: number) {
  const reservation = await prisma.stockReservation.findUnique({ where: { id }, select: reservationSelect });
  if (!reservation) throw notFound('Réservation introuvable');
  return presentReservation(reservation);
}

export async function reserve(input: CreateReservationInput, userId: number | null) {
  const id = await run(async (tx) => {
    await lockItem(tx, input.itemId);
    const item = await loadItem(tx, input.itemId);
    checkQuantity(item, input.quantity, { allowMany: true });
    const ticket = await tx.maintenanceTicket.findUnique({ where: { id: input.ticketId }, select: { id: true } });
    if (!ticket) throw notFound('Ticket introuvable');
    if (input.assetId) {
      const asset = await tx.maintenanceAsset.findUnique({ where: { id: input.assetId }, select: { id: true } });
      if (!asset) throw notFound('Équipement introuvable');
    }
    const quantity = dec(input.quantity);
    const { free } = await freeQuantity(tx, item.id);
    if (quantity.greaterThan(free)) {
      throw conflict(`Stock libre insuffisant pour ${item.sku} : ${fmtQ(free)} non réservé(s). Regardez les articles équivalents.`);
    }
    const reservation = await tx.stockReservation.create({
      data: {
        ticketId: ticket.id,
        itemId: item.id,
        assetId: input.assetId ?? null,
        quantity,
        neededBy: input.neededBy ? new Date(`${input.neededBy}T00:00:00Z`) : null,
        notes: input.notes ?? null,
        requestedById: userId,
      },
      select: { id: true },
    });
    await recordAudit(tx, {
      entityType: 'RESERVATION',
      entityId: reservation.id,
      action: 'CREATED',
      userId,
      changes: { ticketId: ticket.id, itemId: item.id, quantity: input.quantity },
    });
    return reservation.id;
  });
  return getReservation(id);
}

export async function cancelReservation(id: number, reason: string, userId: number | null, canManageOthers: boolean) {
  await run(async (tx) => {
    const reservation = await tx.stockReservation.findUnique({ where: { id } });
    if (!reservation) throw notFound('Réservation introuvable');
    if (!ACTIVE.includes(reservation.status)) throw unprocessable('Réservation déjà soldée, annulée ou clôturée');
    if (!canManageOthers && reservation.requestedById !== userId) {
      throw forbidden('Vous ne pouvez annuler que vos propres réservations');
    }
    const status = dec(reservation.issuedQty).isZero() ? 'CANCELLED' : 'CLOSED';
    await tx.stockReservation.update({
      where: { id },
      data: { status, closeReason: reason, closedById: userId, closedAt: new Date() },
    });
    await recordAudit(tx, { entityType: 'RESERVATION', entityId: id, action: status, userId, changes: { reason } });
  });
  return getReservation(id);
}

export async function listReservations(query: ListReservationsQuery) {
  const where: Prisma.StockReservationWhereInput = {
    ...(query.status === 'ACTIVE' ? { status: { in: ACTIVE } } : query.status ? { status: query.status } : {}),
    ...(query.itemId ? { itemId: query.itemId } : {}),
    ...(query.ticketId ? { ticketId: query.ticketId } : {}),
  };
  const [total, rows] = await prisma.$transaction([
    prisma.stockReservation.count({ where }),
    prisma.stockReservation.findMany({
      where,
      orderBy: [{ neededBy: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: reservationSelect,
    }),
  ]);
  return { items: rows.map(presentReservation), meta: buildPageMeta(query.page, query.limit, total) };
}

/* ------------------------------ Tickets ------------------------------ */

export async function lookupTicket(ticketNumber: string) {
  const ticket = await prisma.maintenanceTicket.findUnique({
    where: { ticketNumber: ticketNumber.toUpperCase() },
    select: { id: true, ticketNumber: true, title: true },
  });
  if (!ticket) throw notFound(`Ticket ${ticketNumber} introuvable`);
  return ticket;
}

/** Pièces d'un ticket : réservations, mouvements, consommation réelle et coût. */
export async function getTicketParts(ticketId: number, includeCosts: boolean) {
  const ticket = await prisma.maintenanceTicket.findUnique({
    where: { id: ticketId },
    select: { id: true, ticketNumber: true, title: true, locationId: true },
  });
  if (!ticket) throw notFound('Ticket introuvable');
  const [location, reservations, movements] = await Promise.all([
    prisma.location.findUnique({ where: { id: ticket.locationId }, select: { id: true, name: true, code: true } }),
    prisma.stockReservation.findMany({ where: { ticketId }, orderBy: { createdAt: 'desc' }, select: reservationSelect }),
    prisma.stockMovement.findMany({
      where: { ticketId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: movementSelect,
    }),
  ]);

  type Line = {
    item: { id: number; sku: string; name: string; unit: string };
    issued: number;
    returned: number;
    net: number;
    cost: number;
  };
  const byItem = new Map<number, Line>();
  for (const movement of movements) {
    const sign = signOf(movement);
    if (!sign) continue;
    const quantity = Number(movement.quantity);
    const line = byItem.get(movement.item.id) ?? { item: movement.item, issued: 0, returned: 0, net: 0, cost: 0 };
    const original = movement.type === 'REVERSAL' ? movement.reason : movement.type;
    const undo = movement.type === 'REVERSAL' ? -1 : 1;
    if (original === 'ISSUE') line.issued += undo * quantity;
    if (original === 'RETURN') line.returned += undo * quantity;
    line.net += sign * quantity;
    line.cost += sign * quantity * Number(movement.unitCost ?? 0);
    byItem.set(movement.item.id, line);
  }
  const consumption = [...byItem.values()].map((line) => ({ ...line, cost: includeCosts ? round2(line.cost) : null }));
  const totalCost = includeCosts ? round2([...byItem.values()].reduce((sum, line) => sum + line.cost, 0)) : null;

  return {
    ticket: { ...ticket, location },
    reservations: reservations.map(presentReservation),
    movements: movements.map(presentMovement).map((movement) => (includeCosts ? movement : { ...movement, unitCost: null })),
    consumption,
    totalCost,
  };
}

/** Clôture les pièces d'un ticket : libère ce qui est réservé et non remis. */
export async function closeTicketParts(ticketId: number, userId: number | null) {
  return run(async (tx) => {
    const ticket = await tx.maintenanceTicket.findUnique({ where: { id: ticketId }, select: { id: true } });
    if (!ticket) throw notFound('Ticket introuvable');
    const open = await tx.stockReservation.findMany({
      where: { ticketId, status: { in: ACTIVE } },
      select: { id: true, issuedQty: true },
    });
    for (const reservation of open) {
      await tx.stockReservation.update({
        where: { id: reservation.id },
        data: {
          status: dec(reservation.issuedQty).isZero() ? 'CANCELLED' : 'CLOSED',
          closeReason: 'Pièces du ticket clôturées',
          closedById: userId,
          closedAt: new Date(),
        },
      });
    }
    await recordAudit(tx, { entityType: 'TICKET_PARTS', entityId: ticketId, action: 'CLOSED', userId, changes: { released: open.length } });
    return open.length;
  });
}

/* --------------------------- Coût par équipement --------------------------- */

export async function assetCosts(query: AssetCostsQuery) {
  const end = query.to ? new Date(`${query.to}T00:00:00Z`) : null;
  if (end) end.setUTCDate(end.getUTCDate() + 1);
  const createdAt = {
    ...(query.from ? { gte: new Date(`${query.from}T00:00:00Z`) } : {}),
    ...(end ? { lt: end } : {}),
  };
  const rows = await prisma.stockMovement.findMany({
    where: {
      assetId: { not: null },
      type: { in: ['ISSUE', 'RETURN', 'REVERSAL'] },
      ...(query.from || query.to ? { createdAt } : {}),
    },
    select: {
      type: true,
      reason: true,
      quantity: true,
      unitCost: true,
      ticketId: true,
      asset: { select: { id: true, name: true, code: true, category: true } },
    },
  });
  type Asset = NonNullable<(typeof rows)[number]['asset']>;
  const byAsset = new Map<number, { asset: Asset; cost: number; tickets: Set<number>; movements: number }>();
  for (const row of rows) {
    if (!row.asset) continue;
    const sign = signOf(row);
    if (!sign) continue;
    const entry = byAsset.get(row.asset.id) ?? { asset: row.asset, cost: 0, tickets: new Set<number>(), movements: 0 };
    entry.cost += sign * Number(row.quantity) * Number(row.unitCost ?? 0);
    entry.movements += 1;
    if (row.ticketId) entry.tickets.add(row.ticketId);
    byAsset.set(row.asset.id, entry);
  }
  return [...byAsset.values()]
    .map((entry) => ({ asset: entry.asset, cost: round2(entry.cost), tickets: entry.tickets.size, movements: entry.movements }))
    .sort((a, b) => b.cost - a.cost);
}

/* ------------------------------ Équivalences ------------------------------ */

export async function listEquivalents(itemId: number) {
  const links = await prisma.stockItemEquivalent.findMany({
    where: { itemId },
    orderBy: { equivalent: { name: 'asc' } },
    select: {
      id: true,
      notes: true,
      createdAt: true,
      validatedBy: personSelect,
      equivalent: { select: { id: true, sku: true, name: true, unit: true, archivedAt: true } },
    },
  });
  const result = [];
  for (const link of links) {
    const { free } = await freeQuantity(prisma, link.equivalent.id);
    result.push({ ...link, free: Math.max(0, free.toNumber()) });
  }
  return result;
}

export async function addEquivalent(itemId: number, input: AddEquivalentInput, userId: number | null) {
  if (itemId === input.equivalentId) throw unprocessable('Un article ne peut pas être son propre équivalent');
  const [item, equivalent] = await Promise.all([
    prisma.stockItem.findUnique({ where: { id: itemId }, select: { id: true, unit: true } }),
    prisma.stockItem.findUnique({ where: { id: input.equivalentId }, select: { id: true, unit: true, sku: true, archivedAt: true } }),
  ]);
  if (!item || !equivalent) throw notFound('Article introuvable');
  if (equivalent.archivedAt) throw unprocessable(`${equivalent.sku} est archivé`);
  if (item.unit !== equivalent.unit) throw unprocessable('Les deux articles doivent avoir la même unité');
  try {
    await prisma.$transaction(async (tx) => {
      await tx.stockItemEquivalent.create({
        data: { itemId, equivalentId: input.equivalentId, notes: input.notes ?? null, validatedById: userId },
      });
      await recordAudit(tx, {
        entityType: 'ITEM',
        entityId: itemId,
        action: 'EQUIVALENT_ADDED',
        userId,
        changes: { equivalentId: input.equivalentId, notes: input.notes ?? null },
      });
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('Cette équivalence est déjà enregistrée');
    }
    throw err;
  }
  return listEquivalents(itemId);
}

export async function removeEquivalent(itemId: number, equivalentId: number, userId: number | null) {
  await prisma.$transaction(async (tx) => {
    const result = await tx.stockItemEquivalent.deleteMany({ where: { itemId, equivalentId } });
    if (result.count === 0) throw notFound('Équivalence introuvable');
    await recordAudit(tx, { entityType: 'ITEM', entityId: itemId, action: 'EQUIVALENT_REMOVED', userId, changes: { equivalentId } });
  });
  return listEquivalents(itemId);
}
