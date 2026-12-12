// src/services/stock/stockMovementService.ts
// =====================================================================
// Magasin de maintenance — PR 2 : SEUL endroit qui modifie les quantités.
//
// Chaque opération s'exécute dans UNE transaction qui :
//   1. vérifie l'article, l'emplacement, le lot et la quantité ;
//   2. met à jour StockBalance de façon atomique (jamais de stock négatif,
//      même si deux techniciens sortent la même pièce au même moment) ;
//   3. écrit le StockMovement qui explique la variation.
// Si une étape échoue, rien n'est enregistré.
// =====================================================================
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { conflict, notFound, unprocessable } from '../../utils/appError';
import { buildPageMeta } from '../../types/service.types';
import { COUNTABLE_UNITS, formatBinLabel, type StockBalanceStatus } from '../../types/stock.types';
import type {
  AdjustInput,
  IssueInput,
  ListMovementsQuery,
  QuarantineInput,
  ReceiptInput,
  ReleaseInput,
  ReturnInput,
  ScrapInput,
  TransferInput,
} from '../../validators/stockValidators';

type Tx = Prisma.TransactionClient;
type Dec = Prisma.Decimal;
const dec = (value: number | string | Dec) => new Prisma.Decimal(value);
const fmt = (value: number | string | Dec) => Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 3 });
const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

/* ----------------------------- Sélections ----------------------------- */

const binSelect = {
  id: true,
  code: true,
  zone: true,
  rack: true,
  shelf: true,
  bin: true,
  warehouse: { select: { id: true, name: true, code: true } },
} satisfies Prisma.StockBinSelect;

const lotSelect = { id: true, lotNumber: true, serialNumber: true, expiresAt: true } satisfies Prisma.StockLotSelect;

const movementSelect = {
  id: true,
  type: true,
  quantity: true,
  fromStatus: true,
  toStatus: true,
  unitCost: true,
  reason: true,
  notes: true,
  reference: true,
  batchId: true,
  reversalOfId: true,
  createdAt: true,
  item: { select: { id: true, sku: true, name: true, unit: true } },
  lot: { select: lotSelect },
  fromBin: { select: binSelect },
  toBin: { select: binSelect },
  supplier: { select: { id: true, name: true } },
  ticket: { select: { id: true, ticketNumber: true, title: true } },
  user: { select: { id: true, firstName: true, lastName: true } },
  reversedBy: { select: { id: true, createdAt: true } },
  reservationId: true,
  asset: { select: { id: true, name: true, code: true } },
  issuedTo: { select: { id: true, firstName: true, lastName: true } },
  purchaseOrder: { select: { id: true, number: true } },
} satisfies Prisma.StockMovementSelect;

type BinRow = { code: string; zone: string | null; rack: string | null; shelf: string | null; bin: string | null; warehouse: { name: string } };
const binLabel = (bin: BinRow | null) => (bin ? formatBinLabel(bin.warehouse.name, bin) : null);

type MovementRow = Prisma.StockMovementGetPayload<{ select: typeof movementSelect }>;
const presentMovement = (movement: MovementRow) => ({
  ...movement,
  fromBinLabel: binLabel(movement.fromBin),
  toBinLabel: binLabel(movement.toBin),
});

/* ------------------------------ Contrôles ----------------------------- */

const todayUtc = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};
const isExpired = (expiresAt: Date | null | undefined) => !!expiresAt && expiresAt < todayUtc();

type ItemCtx = {
  id: number;
  sku: string;
  name: string;
  unit: string;
  unitCost: Dec | null;
  isLotTracked: boolean;
  isSerialized: boolean;
};

async function loadItem(tx: Tx, itemId: number): Promise<ItemCtx> {
  const item = await tx.stockItem.findUnique({
    where: { id: itemId },
    select: { id: true, sku: true, name: true, unit: true, unitCost: true, isLotTracked: true, isSerialized: true, archivedAt: true },
  });
  if (!item) throw notFound('Article introuvable');
  if (item.archivedAt) throw unprocessable(`Article ${item.sku} archivé : restaurez-le avant tout mouvement`);
  return item;
}

function checkQuantity(item: ItemCtx, quantity: number, { allowMany = false } = {}) {
  if (COUNTABLE_UNITS.includes(item.unit) && !Number.isInteger(quantity)) {
    throw unprocessable(`Quantité entière attendue pour ${item.sku} (unité : ${item.unit})`);
  }
  if (item.isSerialized && !allowMany && quantity !== 1) {
    throw unprocessable(`${item.sku} est suivi par numéro de série : une unité à la fois`);
  }
}

async function loadBin(tx: Tx, binId: number, { allowInactive = false } = {}) {
  const bin = await tx.stockBin.findUnique({
    where: { id: binId },
    select: { ...binSelect, isActive: true, warehouse: { select: { id: true, name: true, code: true, isActive: true } } },
  });
  if (!bin) throw notFound('Emplacement introuvable');
  if (!allowInactive && (!bin.isActive || !bin.warehouse.isActive)) {
    throw unprocessable(`Emplacement ${bin.code} désactivé`);
  }
  return { id: bin.id, label: formatBinLabel(bin.warehouse.name, bin) };
}

async function resolveLot(tx: Tx, item: ItemCtx, lotId: number | null | undefined) {
  if (lotId == null) {
    if (item.isLotTracked || item.isSerialized) {
      throw unprocessable(`Précisez le ${item.isSerialized ? 'numéro de série' : 'lot'} de ${item.sku}`);
    }
    return null;
  }
  const lot = await tx.stockLot.findUnique({ where: { id: lotId } });
  if (!lot || lot.itemId !== item.id) throw notFound('Lot introuvable pour cet article');
  return lot;
}

async function resolveTicket(tx: Tx, ticketNumber: string | null | undefined) {
  if (!ticketNumber) return null;
  const ticket = await tx.maintenanceTicket.findUnique({ where: { ticketNumber }, select: { id: true } });
  if (!ticket) throw notFound(`Ticket ${ticketNumber} introuvable`);
  return ticket.id;
}

/* ------------------------- Variations de stock ------------------------ */

interface Bucket {
  itemId: number;
  binId: number;
  lotId: number | null;
  status: StockBalanceStatus | string;
}
const bucketKey = (bucket: Bucket) => `${bucket.itemId}:${bucket.binId}:${bucket.lotId ?? 0}:${bucket.status}`;

/** Ajout atomique (crée la ligne si besoin, sans risque de doublon). */
async function addToBucket(tx: Tx, bucket: Bucket, quantity: Dec) {
  await tx.$executeRaw`
    INSERT INTO "StockBalance" ("key", "itemId", "binId", "lotId", "status", "quantity", "updatedAt")
    VALUES (${bucketKey(bucket)}, ${bucket.itemId}, ${bucket.binId}, ${bucket.lotId}, ${bucket.status}, ${quantity}, NOW())
    ON CONFLICT ("key") DO UPDATE
      SET "quantity" = "StockBalance"."quantity" + EXCLUDED."quantity", "updatedAt" = NOW()`;
}

/**
 * Retrait atomique : la condition « quantity >= demandé » est réévaluée par
 * PostgreSQL après verrouillage de la ligne, donc deux retraits simultanés ne
 * peuvent pas faire passer le stock sous zéro.
 */
async function removeFromBucket(tx: Tx, bucket: Bucket, quantity: Dec, where: string) {
  const key = bucketKey(bucket);
  const result = await tx.stockBalance.updateMany({
    where: { key, quantity: { gte: quantity } },
    data: { quantity: { decrement: quantity } },
  });
  if (result.count === 0) {
    const current = await tx.stockBalance.findUnique({ where: { key }, select: { quantity: true } });
    const state = bucket.status === 'QUARANTINE' ? 'en quarantaine' : 'disponible';
    throw conflict(`Stock insuffisant ${where} : ${fmt(current?.quantity ?? 0)} ${state}, ${fmt(quantity)} demandé`);
  }
}

async function run<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(fn, TX_OPTIONS);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('Opération simultanée détectée ou doublon (lot, n° de série, annulation) : rechargez et réessayez');
    }
    throw err;
  }
}

/* -------------------------- Réservations (PR 3) ------------------------- */

/** Verrouille la fiche article : sérialise réservations et sorties libres d'un même article. */
async function lockItem(tx: Tx, itemId: number) {
  await tx.$queryRaw`SELECT "id" FROM "StockItem" WHERE "id" = ${itemId} FOR UPDATE`;
}

/** Quantité réservée et pas encore remise (réservations ouvertes). */
async function reservedOutstanding(tx: Tx, itemId: number): Promise<Dec> {
  const rows = await tx.$queryRaw<{ qty: Dec | null }[]>`
    SELECT COALESCE(SUM("quantity" - "issuedQty"), 0) AS qty
    FROM "StockReservation"
    WHERE "itemId" = ${itemId} AND "status" IN ('OPEN', 'PARTIAL')`;
  return dec(rows[0]?.qty ?? 0);
}

/** Disponible utilisable (hors quarantaine et lots périmés) moins les réservations ouvertes. */
async function freeQuantity(tx: Tx, itemId: number) {
  const available = await tx.stockBalance.aggregate({
    where: {
      itemId,
      status: 'AVAILABLE',
      OR: [{ lotId: null }, { lot: { expiresAt: null } }, { lot: { expiresAt: { gte: todayUtc() } } }],
    },
    _sum: { quantity: true },
  });
  const usable = dec(available._sum.quantity ?? 0);
  const reserved = await reservedOutstanding(tx, itemId);
  return { usable, reserved, free: usable.minus(reserved) };
}

/* ------------------------------ Réception ----------------------------- */

/** Lien optionnel avec un bon de commande (PR 5) : une ligne de bon par ligne reçue. */
export interface PurchaseReceiptLink {
  orderId: number;
  lineIds: number[];
}

export async function receive(input: ReceiptInput, userId: number | null, purchase?: PurchaseReceiptLink) {
  const batchId = randomUUID();
  const ids = await run(async (tx) => {
    // Réception d'un bon de commande : le bon est verrouillé pour éviter deux réceptions simultanées.
    let order: { id: number; supplierId: number; lines: { id: number; itemId: number; quantity: Dec; receivedQty: Dec; unitPrice: Dec | null }[] } | null = null;
    if (purchase) {
      await tx.$queryRaw`SELECT "id" FROM "StockPurchaseOrder" WHERE "id" = ${purchase.orderId} FOR UPDATE`;
      const found = await tx.stockPurchaseOrder.findUnique({
        where: { id: purchase.orderId },
        select: {
          id: true,
          status: true,
          supplierId: true,
          lines: { select: { id: true, itemId: true, quantity: true, receivedQty: true, unitPrice: true } },
        },
      });
      if (!found) throw notFound('Bon de commande introuvable');
      if (!['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(found.status)) {
        throw unprocessable('Ce bon de commande ne peut pas être réceptionné : il doit être validé et non soldé');
      }
      order = found;
    }
    const supplierId = order ? order.supplierId : input.supplierId ?? null;
    if (supplierId) {
      const supplier = await tx.supplier.findUnique({ where: { id: supplierId }, select: { isActive: true } });
      if (!supplier) throw notFound('Fournisseur introuvable');
      if (!supplier.isActive && !order) throw unprocessable('Fournisseur désactivé');
    }
    const receivedNow = new Map<number, Dec>();
    const created: number[] = [];
    for (const [index, line] of input.lines.entries()) {
      const where = `(ligne ${index + 1})`;
      const item = await loadItem(tx, line.itemId);
      const bin = await loadBin(tx, line.binId);
      checkQuantity(item, line.quantity, { allowMany: true });

      let orderLine: { id: number; unitPrice: Dec | null } | null = null;
      if (order && purchase) {
        const found = order.lines.find((candidate) => candidate.id === purchase.lineIds[index]);
        if (!found || found.itemId !== item.id) throw unprocessable(`Article différent de la ligne du bon de commande ${where}`);
        const already = receivedNow.get(found.id) ?? dec(0);
        const remaining = dec(found.quantity).minus(found.receivedQty).minus(already);
        if (dec(line.quantity).greaterThan(remaining)) {
          throw unprocessable(`${item.sku} ${where} : il ne reste que ${fmt(remaining.isNegative() ? 0 : remaining)} à recevoir sur ce bon`);
        }
        receivedNow.set(found.id, already.plus(line.quantity));
        orderLine = found;
      }

      const expiresAt = line.expiresAt ? new Date(`${line.expiresAt}T00:00:00Z`) : null;
      if (expiresAt && Number.isNaN(expiresAt.getTime())) throw unprocessable(`Date de péremption invalide ${where}`);
      if (isExpired(expiresAt)) throw unprocessable(`Lot déjà périmé ${where} : refusez la livraison ou mettez-le au rebut`);
      const unitCost: number | Dec | null = line.unitCost ?? orderLine?.unitPrice ?? null;
      const base = {
        type: 'RECEIPT',
        itemId: item.id,
        toBinId: bin.id,
        toStatus: 'AVAILABLE',
        unitCost,
        supplierId,
        reference: input.reference ?? null,
        notes: input.notes ?? null,
        batchId,
        purchaseOrderId: order?.id ?? null,
        purchaseOrderLineId: orderLine?.id ?? null,
        userId,
      };

      if (item.isSerialized) {
        const serials = [...new Set((line.serialNumbers ?? []).map((value) => value.trim().toUpperCase()))];
        if (serials.length !== line.quantity) {
          throw unprocessable(`${item.sku} ${where} : saisissez ${line.quantity} numéro(s) de série différent(s)`);
        }
        for (const serialNumber of serials) {
          const existing = await tx.stockLot.findUnique({ where: { itemId_serialNumber: { itemId: item.id, serialNumber } } });
          if (existing) throw conflict(`N° de série ${serialNumber} déjà connu pour ${item.sku}`);
          const lot = await tx.stockLot.create({
            data: { itemId: item.id, serialNumber, expiresAt, supplierId, unitCost },
          });
          await addToBucket(tx, { itemId: item.id, binId: bin.id, lotId: lot.id, status: 'AVAILABLE' }, dec(1));
          const movement = await tx.stockMovement.create({ data: { ...base, lotId: lot.id, quantity: dec(1) }, select: { id: true } });
          created.push(movement.id);
        }
      } else {
        if (line.serialNumbers?.length) throw unprocessable(`${item.sku} n’est pas suivi par numéro de série ${where}`);
        let lotId: number | null = null;
        if (item.isLotTracked) {
          if (!line.lotNumber) throw unprocessable(`Numéro de lot obligatoire pour ${item.sku} ${where}`);
          const lotNumber = line.lotNumber.trim().toUpperCase();
          const existing = await tx.stockLot.findUnique({ where: { itemId_lotNumber: { itemId: item.id, lotNumber } } });
          if (existing) {
            const sameDate = (existing.expiresAt?.getTime() ?? null) === (expiresAt?.getTime() ?? null);
            if (expiresAt && !sameDate) {
              throw conflict(`Le lot ${lotNumber} existe déjà avec une autre date de péremption ${where}`);
            }
            lotId = existing.id;
          } else {
            const lot = await tx.stockLot.create({
              data: { itemId: item.id, lotNumber, expiresAt, supplierId, unitCost },
            });
            lotId = lot.id;
          }
        } else if (line.lotNumber || line.expiresAt) {
          throw unprocessable(`${item.sku} n’est pas géré par lot ${where} : activez le suivi par lot sur la fiche`);
        }
        const quantity = dec(line.quantity);
        await addToBucket(tx, { itemId: item.id, binId: bin.id, lotId, status: 'AVAILABLE' }, quantity);
        const movement = await tx.stockMovement.create({ data: { ...base, lotId, quantity }, select: { id: true } });
        created.push(movement.id);
      }

      if (orderLine) {
        await tx.stockPurchaseOrderLine.update({
          where: { id: orderLine.id },
          data: { receivedQty: { increment: dec(line.quantity) } },
        });
      }
      if (supplierId) {
        await tx.stockItemSupplier.updateMany({
          where: { itemId: item.id, supplierId },
          data: { lastPurchasedAt: new Date() },
        });
      }
    }
    if (order) await refreshOrderStatus(tx, order.id);
    return created;
  });
  return { batchId, movements: await movementsByIds(ids) };
}

/** Recalcule le statut d'un bon de commande à partir des quantités reçues. */
async function refreshOrderStatus(tx: Tx, orderId: number) {
  const order = await tx.stockPurchaseOrder.findUnique({
    where: { id: orderId },
    select: { status: true, sentAt: true, lines: { select: { quantity: true, receivedQty: true } } },
  });
  if (!order || !['APPROVED', 'SENT', 'PARTIALLY_RECEIVED', 'RECEIVED'].includes(order.status)) return;
  const anyReceived = order.lines.some((line) => dec(line.receivedQty).greaterThan(0));
  const allReceived = order.lines.length > 0 && order.lines.every((line) => dec(line.receivedQty).greaterThanOrEqualTo(line.quantity));
  const status = allReceived ? 'RECEIVED' : anyReceived ? 'PARTIALLY_RECEIVED' : order.sentAt ? 'SENT' : 'APPROVED';
  if (status !== order.status) await tx.stockPurchaseOrder.update({ where: { id: orderId }, data: { status } });
}

/* ------------------------------- Sorties ------------------------------ */

export async function issue(input: IssueInput, userId: number | null) {
  const id = await run(async (tx) => {
    await lockItem(tx, input.itemId);
    const item = await loadItem(tx, input.itemId);
    checkQuantity(item, input.quantity);
    const bin = await loadBin(tx, input.binId, { allowInactive: true });
    const lot = await resolveLot(tx, item, input.lotId);
    if (lot && isExpired(lot.expiresAt)) {
      throw unprocessable(`Lot ${lot.lotNumber ?? lot.serialNumber} périmé : il ne peut pas être utilisé (rebut)`);
    }
    const quantity = dec(input.quantity);

    let ticketId: number | null;
    let assetId: number | null = null;
    let issuedToId: number | null = input.issuedToId ?? null;
    if (input.reservationId) {
      // Remise d'une réservation : la pièce était déjà bloquée pour ce ticket.
      const reservation = await tx.stockReservation.findUnique({ where: { id: input.reservationId } });
      if (!reservation || reservation.itemId !== item.id) throw notFound('Réservation introuvable pour cet article');
      if (reservation.status !== 'OPEN' && reservation.status !== 'PARTIAL') {
        throw unprocessable('Cette réservation est déjà soldée, annulée ou clôturée');
      }
      const outstanding = dec(reservation.quantity).minus(reservation.issuedQty);
      if (quantity.greaterThan(outstanding)) {
        throw unprocessable(`Il ne reste que ${fmt(outstanding)} à remettre sur cette réservation`);
      }
      ticketId = reservation.ticketId;
      assetId = reservation.assetId;
      issuedToId = issuedToId ?? reservation.requestedById;
      const issued = dec(reservation.issuedQty).plus(quantity);
      await tx.stockReservation.update({
        where: { id: reservation.id },
        data: { issuedQty: issued, status: issued.greaterThanOrEqualTo(reservation.quantity) ? 'FULFILLED' : 'PARTIAL' },
      });
    } else {
      ticketId = await resolveTicket(tx, input.ticketNumber);
      if (input.reason === 'WORK_ORDER' && !ticketId) throw unprocessable('Indiquez le numéro du ticket d’intervention');
      // Sortie libre : elle ne doit pas prendre des pièces réservées pour d'autres tickets.
      const { free } = await freeQuantity(tx, item.id);
      if (quantity.greaterThan(free)) {
        throw conflict(`Stock non réservé insuffisant : ${fmt(free.isNegative() ? 0 : free)} libre, le reste est réservé pour des tickets`);
      }
    }
    if (issuedToId) {
      const receiver = await tx.user.findUnique({ where: { id: issuedToId }, select: { id: true } });
      if (!receiver) throw notFound('Technicien destinataire introuvable');
    }

    await removeFromBucket(tx, { itemId: item.id, binId: bin.id, lotId: lot?.id ?? null, status: 'AVAILABLE' }, quantity, `dans ${bin.label}`);
    const movement = await tx.stockMovement.create({
      data: {
        type: 'ISSUE',
        itemId: item.id,
        lotId: lot?.id ?? null,
        quantity,
        fromBinId: bin.id,
        fromStatus: 'AVAILABLE',
        unitCost: lot?.unitCost ?? item.unitCost,
        reason: input.reason,
        ticketId,
        reservationId: input.reservationId ?? null,
        assetId,
        issuedToId,
        notes: input.notes ?? null,
        userId,
      },
      select: { id: true },
    });
    return movement.id;
  });
  return getMovement(id);
}

export async function returnToStock(input: ReturnInput, userId: number | null) {
  const id = await run(async (tx) => {
    const item = await loadItem(tx, input.itemId);
    checkQuantity(item, input.quantity);
    const bin = await loadBin(tx, input.binId);
    const lot = await resolveLot(tx, item, input.lotId);
    if (lot && item.isSerialized) {
      const inStock = await tx.stockBalance.aggregate({ where: { lotId: lot.id }, _sum: { quantity: true } });
      if (Number(inStock._sum.quantity ?? 0) > 0) throw conflict(`Le n° de série ${lot.serialNumber} est déjà en stock`);
    }
    let ticketId = await resolveTicket(tx, input.ticketNumber);
    let assetId: number | null = null;
    if (input.reservationId) {
      const reservation = await tx.stockReservation.findUnique({ where: { id: input.reservationId } });
      if (!reservation || reservation.itemId !== item.id) throw notFound('Réservation introuvable pour cet article');
      ticketId = reservation.ticketId;
      assetId = reservation.assetId;
    }
    const status = input.condition === 'GOOD' ? 'AVAILABLE' : 'QUARANTINE';
    const quantity = dec(input.quantity);
    await addToBucket(tx, { itemId: item.id, binId: bin.id, lotId: lot?.id ?? null, status }, quantity);
    const movement = await tx.stockMovement.create({
      data: {
        type: 'RETURN',
        itemId: item.id,
        lotId: lot?.id ?? null,
        quantity,
        toBinId: bin.id,
        toStatus: status,
        unitCost: lot?.unitCost ?? item.unitCost,
        reason: input.condition,
        ticketId,
        reservationId: input.reservationId ?? null,
        assetId,
        notes: input.notes ?? null,
        userId,
      },
      select: { id: true },
    });
    return movement.id;
  });
  return getMovement(id);
}

/* ---------------------- Transfert, quarantaine, rebut ------------------- */

export async function transfer(input: TransferInput, userId: number | null) {
  const id = await run(async (tx) => {
    const item = await loadItem(tx, input.itemId);
    checkQuantity(item, input.quantity);
    const from = await loadBin(tx, input.fromBinId, { allowInactive: true });
    const to = await loadBin(tx, input.toBinId);
    const lot = await resolveLot(tx, item, input.lotId);
    const quantity = dec(input.quantity);
    const lotId = lot?.id ?? null;
    await removeFromBucket(tx, { itemId: item.id, binId: from.id, lotId, status: input.status }, quantity, `dans ${from.label}`);
    await addToBucket(tx, { itemId: item.id, binId: to.id, lotId, status: input.status }, quantity);
    const movement = await tx.stockMovement.create({
      data: {
        type: 'TRANSFER',
        itemId: item.id,
        lotId,
        quantity,
        fromBinId: from.id,
        fromStatus: input.status,
        toBinId: to.id,
        toStatus: input.status,
        notes: input.notes ?? null,
        userId,
      },
      select: { id: true },
    });
    return movement.id;
  });
  return getMovement(id);
}

async function changeStatus(
  kind: 'QUARANTINE' | 'RELEASE',
  input: QuarantineInput | ReleaseInput,
  reason: string | null,
  userId: number | null,
) {
  const id = await run(async (tx) => {
    const item = await loadItem(tx, input.itemId);
    checkQuantity(item, input.quantity);
    const bin = await loadBin(tx, input.binId, { allowInactive: true });
    const lot = await resolveLot(tx, item, input.lotId);
    if (kind === 'RELEASE' && lot && isExpired(lot.expiresAt)) {
      throw unprocessable('Lot périmé : il ne peut qu’être mis au rebut');
    }
    const from = kind === 'QUARANTINE' ? 'AVAILABLE' : 'QUARANTINE';
    const to = kind === 'QUARANTINE' ? 'QUARANTINE' : 'AVAILABLE';
    const quantity = dec(input.quantity);
    const lotId = lot?.id ?? null;
    await removeFromBucket(tx, { itemId: item.id, binId: bin.id, lotId, status: from }, quantity, `dans ${bin.label}`);
    await addToBucket(tx, { itemId: item.id, binId: bin.id, lotId, status: to }, quantity);
    const movement = await tx.stockMovement.create({
      data: {
        type: kind,
        itemId: item.id,
        lotId,
        quantity,
        fromBinId: bin.id,
        fromStatus: from,
        toBinId: bin.id,
        toStatus: to,
        reason,
        notes: input.notes ?? null,
        userId,
      },
      select: { id: true },
    });
    return movement.id;
  });
  return getMovement(id);
}

export const quarantine = (input: QuarantineInput, userId: number | null) => changeStatus('QUARANTINE', input, input.reason, userId);
export const release = (input: ReleaseInput, userId: number | null) => changeStatus('RELEASE', input, null, userId);

export async function scrap(input: ScrapInput, userId: number | null) {
  const id = await run(async (tx) => {
    const item = await loadItem(tx, input.itemId);
    checkQuantity(item, input.quantity);
    const bin = await loadBin(tx, input.binId, { allowInactive: true });
    const lot = await resolveLot(tx, item, input.lotId);
    const quantity = dec(input.quantity);
    await removeFromBucket(tx, { itemId: item.id, binId: bin.id, lotId: lot?.id ?? null, status: input.status }, quantity, `dans ${bin.label}`);
    const movement = await tx.stockMovement.create({
      data: {
        type: 'SCRAP',
        itemId: item.id,
        lotId: lot?.id ?? null,
        quantity,
        fromBinId: bin.id,
        fromStatus: input.status,
        unitCost: lot?.unitCost ?? item.unitCost,
        reason: input.reason,
        notes: input.notes,
        userId,
      },
      select: { id: true },
    });
    return movement.id;
  });
  return getMovement(id);
}

/* ----------------------------- Ajustement ----------------------------- */

/** Ajustement à partir de la quantité COMPTÉE : le serveur calcule l'écart sous verrou. */
export async function adjust(input: AdjustInput, userId: number | null) {
  const id = await run(async (tx) => {
    const item = await loadItem(tx, input.itemId);
    if (COUNTABLE_UNITS.includes(item.unit) && !Number.isInteger(input.countedQty)) {
      throw unprocessable(`Quantité entière attendue pour ${item.sku}`);
    }
    if (item.isSerialized && input.countedQty > 1) throw unprocessable('Un numéro de série se compte 0 ou 1');
    const lot = await resolveLot(tx, item, input.lotId);
    const bucket: Bucket = { itemId: item.id, binId: input.binId, lotId: lot?.id ?? null, status: input.status };
    const rows = await tx.$queryRaw<{ quantity: Dec }[]>`
      SELECT "quantity" FROM "StockBalance" WHERE "key" = ${bucketKey(bucket)} FOR UPDATE`;
    const current = dec(rows[0]?.quantity ?? 0);
    const counted = dec(input.countedQty);
    const delta = counted.minus(current);
    if (delta.isZero()) throw unprocessable('Aucun écart : la quantité comptée correspond déjà au stock');
    const bin = await loadBin(tx, input.binId, { allowInactive: delta.isNegative() });
    const quantity = delta.abs();
    if (delta.isPositive()) await addToBucket(tx, bucket, quantity);
    else await removeFromBucket(tx, bucket, quantity, `dans ${bin.label}`);
    const movement = await tx.stockMovement.create({
      data: {
        type: 'ADJUSTMENT',
        itemId: item.id,
        lotId: lot?.id ?? null,
        quantity,
        ...(delta.isPositive()
          ? { toBinId: bin.id, toStatus: input.status }
          : { fromBinId: bin.id, fromStatus: input.status }),
        unitCost: lot?.unitCost ?? item.unitCost,
        reason: input.reason,
        reference: `Compté ${fmt(counted)} / système ${fmt(current)}`,
        notes: input.notes,
        userId,
      },
      select: { id: true },
    });
    return movement.id;
  });
  return getMovement(id);
}

/* ------------------------------ Annulation ---------------------------- */

/** Annule un mouvement en créant le mouvement inverse (l'original reste visible). */
export async function reverse(movementId: number, notes: string, userId: number | null) {
  const id = await run(async (tx) => {
    const original = await tx.stockMovement.findUnique({
      where: { id: movementId },
      include: { reversedBy: { select: { id: true } } },
    });
    if (!original) throw notFound('Mouvement introuvable');
    if (original.type === 'REVERSAL') throw unprocessable('Une annulation ne s’annule pas : enregistrez un nouveau mouvement');
    if (original.type === 'LOAN' || original.type === 'LOAN_RETURN') {
      throw unprocessable('Un prêt d’outil se corrige depuis la page Outillage (retour ou perte)');
    }
    if (original.reversedBy) throw conflict('Ce mouvement a déjà été annulé');
    await lockItem(tx, original.itemId);
    await loadItem(tx, original.itemId);
    const quantity = dec(original.quantity);
    if (original.toBinId && original.toStatus) {
      const bin = await loadBin(tx, original.toBinId, { allowInactive: true });
      await removeFromBucket(
        tx,
        { itemId: original.itemId, binId: original.toBinId, lotId: original.lotId, status: original.toStatus },
        quantity,
        `dans ${bin.label} (déjà consommé ou déplacé ?)`,
      );
    }
    if (original.fromBinId && original.fromStatus) {
      await loadBin(tx, original.fromBinId);
      await addToBucket(tx, { itemId: original.itemId, binId: original.fromBinId, lotId: original.lotId, status: original.fromStatus }, quantity);
    }
    // Annuler une réception de bon de commande remet la quantité « à recevoir ».
    if (original.type === 'RECEIPT' && original.purchaseOrderLineId && original.purchaseOrderId) {
      await tx.$queryRaw`SELECT "id" FROM "StockPurchaseOrder" WHERE "id" = ${original.purchaseOrderId} FOR UPDATE`;
      await tx.stockPurchaseOrderLine.update({
        where: { id: original.purchaseOrderLineId },
        data: { receivedQty: { decrement: quantity } },
      });
      await refreshOrderStatus(tx, original.purchaseOrderId);
    }
    // Annuler une remise rouvre la réservation correspondante.
    if (original.type === 'ISSUE' && original.reservationId) {
      const reservation = await tx.stockReservation.findUnique({ where: { id: original.reservationId } });
      if (reservation) {
        const issued = Prisma.Decimal.max(dec(0), dec(reservation.issuedQty).minus(quantity));
        const reopen = ['OPEN', 'PARTIAL', 'FULFILLED'].includes(reservation.status);
        await tx.stockReservation.update({
          where: { id: reservation.id },
          data: { issuedQty: issued, ...(reopen ? { status: issued.isZero() ? 'OPEN' : 'PARTIAL' } : {}) },
        });
      }
    }
    const movement = await tx.stockMovement.create({
      data: {
        type: 'REVERSAL',
        itemId: original.itemId,
        lotId: original.lotId,
        quantity,
        fromBinId: original.toBinId,
        fromStatus: original.toStatus,
        toBinId: original.fromBinId,
        toStatus: original.fromStatus,
        unitCost: original.unitCost,
        reason: original.type,
        notes,
        supplierId: original.supplierId,
        ticketId: original.ticketId,
        reversalOfId: original.id,
        reservationId: original.reservationId,
        assetId: original.assetId,
        issuedToId: original.issuedToId,
        purchaseOrderId: original.purchaseOrderId,
        purchaseOrderLineId: original.purchaseOrderLineId,
        userId,
      },
      select: { id: true },
    });
    return movement.id;
  });
  return getMovement(id);
}

/* ------------------------------- Lecture ------------------------------ */

async function movementsByIds(ids: number[]) {
  const rows = await prisma.stockMovement.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' }, select: movementSelect });
  return rows.map(presentMovement);
}

export async function getMovement(id: number) {
  const movement = await prisma.stockMovement.findUnique({ where: { id }, select: movementSelect });
  if (!movement) throw notFound('Mouvement introuvable');
  return presentMovement(movement);
}

export async function listMovements(query: ListMovementsQuery) {
  const and: Prisma.StockMovementWhereInput[] = [];
  if (query.binId) and.push({ OR: [{ fromBinId: query.binId }, { toBinId: query.binId }] });
  if (query.warehouseId) {
    and.push({ OR: [{ fromBin: { warehouseId: query.warehouseId } }, { toBin: { warehouseId: query.warehouseId } }] });
  }
  if (query.from || query.to) {
    const end = query.to ? new Date(`${query.to}T00:00:00Z`) : null;
    if (end) end.setUTCDate(end.getUTCDate() + 1);
    and.push({
      createdAt: {
        ...(query.from ? { gte: new Date(`${query.from}T00:00:00Z`) } : {}),
        ...(end ? { lt: end } : {}),
      },
    });
  }
  const where: Prisma.StockMovementWhereInput = {
    ...(query.itemId ? { itemId: query.itemId } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.ticketId ? { ticketId: query.ticketId } : {}),
    ...(query.userId ? { userId: query.userId } : {}),
    ...(query.batchId ? { batchId: query.batchId } : {}),
    ...(and.length ? { AND: and } : {}),
  };
  const [total, rows] = await prisma.$transaction([
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: movementSelect,
    }),
  ]);
  return { items: rows.map(presentMovement), meta: buildPageMeta(query.page, query.limit, total) };
}

/** Stock d'un article : par emplacement / lot / état, totaux et alertes. */
export async function getItemStock(itemId: number) {
  const item = await prisma.stockItem.findUnique({
    where: { id: itemId },
    select: { id: true, unit: true, minQty: true, reorderPoint: true, maxQty: true, isStocked: true },
  });
  if (!item) throw notFound('Article introuvable');
  const [balances, recent] = await Promise.all([
    prisma.stockBalance.findMany({
      where: { itemId, quantity: { gt: 0 } },
      orderBy: [{ bin: { warehouse: { name: 'asc' } } }, { bin: { code: 'asc' } }, { lot: { expiresAt: 'asc' } }],
      select: {
        id: true,
        status: true,
        quantity: true,
        bin: { select: { ...binSelect, isActive: true } },
        lot: { select: lotSelect },
      },
    }),
    prisma.stockMovement.findMany({
      where: { itemId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 10,
      select: movementSelect,
    }),
  ]);

  let available = dec(0);
  let quarantined = dec(0);
  const soon = todayUtc();
  soon.setUTCDate(soon.getUTCDate() + 30);
  let expiredLots = 0;
  let expiringSoonLots = 0;
  const rows = balances.map((balance) => {
    if (balance.status === 'QUARANTINE') quarantined = quarantined.plus(balance.quantity);
    else available = available.plus(balance.quantity);
    const expired = isExpired(balance.lot?.expiresAt);
    const expiringSoon = !expired && !!balance.lot?.expiresAt && balance.lot.expiresAt <= soon;
    if (expired) expiredLots += 1;
    if (expiringSoon) expiringSoonLots += 1;
    return {
      ...balance,
      bin: { ...balance.bin, label: formatBinLabel(balance.bin.warehouse.name, balance.bin) },
      lot: balance.lot ? { ...balance.lot, isExpired: expired, isExpiringSoon: expiringSoon } : null,
    };
  });

  const availableNum = available.toNumber();
  const reservedNum = (await reservedOutstanding(prisma, itemId)).toNumber();
  return {
    itemId,
    unit: item.unit,
    totals: {
      available: availableNum,
      quarantine: quarantined.toNumber(),
      total: available.plus(quarantined).toNumber(),
      reserved: reservedNum,
      free: Math.max(0, availableNum - reservedNum),
    },
    alerts: {
      belowReorderPoint: item.isStocked && item.reorderPoint !== null && availableNum <= Number(item.reorderPoint),
      belowMin: item.isStocked && item.minQty !== null && availableNum < Number(item.minQty),
      aboveMax: item.maxQty !== null && availableNum > Number(item.maxQty),
      expiredLots,
      expiringSoonLots,
    },
    balances: rows,
    recentMovements: recent.map(presentMovement),
  };
}

/** Lots connus d'un article (pour un retour ou un ajustement). */
export async function listItemLots(itemId: number) {
  const lots = await prisma.stockLot.findMany({
    where: { itemId },
    orderBy: [{ expiresAt: 'asc' }, { receivedAt: 'desc' }],
    take: 200,
    select: { ...lotSelect, receivedAt: true, balances: { select: { quantity: true } } },
  });
  return lots.map(({ balances, ...lot }) => ({
    ...lot,
    isExpired: isExpired(lot.expiresAt),
    inStock: balances.reduce((sum, balance) => sum + Number(balance.quantity), 0),
  }));
}

/** Totaux disponible / quarantaine pour une liste d'articles (catalogue). */
export async function stockTotalsFor(itemIds: number[]) {
  const totals = new Map<number, { available: number; quarantine: number }>();
  if (itemIds.length === 0) return totals;
  const groups = await prisma.stockBalance.groupBy({
    by: ['itemId', 'status'],
    where: { itemId: { in: itemIds } },
    _sum: { quantity: true },
  });
  for (const group of groups) {
    const entry = totals.get(group.itemId) ?? { available: 0, quarantine: 0 };
    const value = Number(group._sum.quantity ?? 0);
    if (group.status === 'QUARANTINE') entry.quarantine += value;
    else entry.available += value;
    totals.set(group.itemId, entry);
  }
  return totals;
}

/** Articles stockés dont le disponible est au niveau ou sous le seuil de réapprovisionnement. */
export async function lowStockItemIds(): Promise<number[]> {
  const rows = await prisma.$queryRaw<{ id: number }[]>`
    SELECT i."id"
    FROM "StockItem" i
    LEFT JOIN (
      SELECT "itemId", SUM("quantity") AS qty
      FROM "StockBalance"
      WHERE "status" = 'AVAILABLE'
      GROUP BY "itemId"
    ) b ON b."itemId" = i."id"
    WHERE i."archivedAt" IS NULL
      AND i."isStocked" = true
      AND i."reorderPoint" IS NOT NULL
      AND COALESCE(b.qty, 0) <= i."reorderPoint"`;
  return rows.map((row) => Number(row.id));
}

/** Quantité totale présente (tous états) — pour bloquer archivage / désactivation. */
export async function quantityOnHand(where: Prisma.StockBalanceWhereInput): Promise<number> {
  const result = await prisma.stockBalance.aggregate({ where, _sum: { quantity: true } });
  return Number(result._sum.quantity ?? 0);
}

/* Utilitaires partagés avec le service des ordres de travail (PR 3) */
export {
  binSelect,
  movementSelect,
  presentMovement,
  run,
  loadItem,
  checkQuantity,
  isExpired,
  dec,
  freeQuantity,
  lockItem,
  loadBin,
  resolveLot,
  resolveTicket,
  addToBucket,
  removeFromBucket,
  todayUtc,
  fmt,
  movementsByIds,
};
