// src/services/stock/stockCountService.ts
// =====================================================================
// Magasin — PR 6 : inventaires.
//   1. Lancement : la liste des lignes à compter (article × emplacement ×
//      lot × état) est figée avec la quantité théorique du moment.
//   2. Comptage : chaque saisie mémorise aussi le stock système À CET
//      INSTANT ; l'écart est calculé par rapport à lui, ce qui reste juste
//      même si des pièces sortent pendant l'inventaire.
//   3. Validation par un responsable : chaque écart devient un ajustement
//      (mouvement ADJUSTMENT lié à l'inventaire), tout ou rien.
// =====================================================================
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { conflict, notFound, unprocessable } from '../../utils/appError';
import { buildPageMeta } from '../../types/service.types';
import { COUNTABLE_UNITS, COUNT_FREQUENCY_DAYS, formatBinLabel } from '../../types/stock.types';
import { recordAudit } from './stockAuditService';
import { addToBucket, dec, fmt, lockItem, removeFromBucket } from './stockMovementService';
import type {
  AddCountLineInput,
  CountLinesQuery,
  CreateCountInput,
  EnterCountInput,
  ListCountsQuery,
} from '../../validators/stockValidators';

type Tx = Prisma.TransactionClient;
type Dec = Prisma.Decimal;
const MAX_LINES = 5000;
const POST_TX = { timeout: 120_000, maxWait: 10_000 };
const personSelect = { select: { id: true, firstName: true, lastName: true } } as const;
const keyOf = (itemId: number, binId: number, lotId: number | null, status: string) => `${itemId}:${binId}:${lotId ?? 0}:${status}`;
const formatNumber = (id: number) => `INV-${new Date().getUTCFullYear()}-${String(id).padStart(5, '0')}`;
const round2 = (value: number) => Math.round(value * 100) / 100;

/** Rôles auxquels un inventaire peut être confié : les agents de maintenance (espace mobile). */
export const COUNT_ASSIGNEE_ROLES = ['MAINTENANCE_AGENT', 'MAINTENANCE'] as const;

/** Qui consulte : un responsable voit tout, un agent seulement les inventaires qui lui sont confiés. */
export interface CountViewer {
  userId: number | null;
  canManage: boolean;
}

async function assertAssignee(db: Tx | typeof prisma, userId: number) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, isActive: true, firstName: true, lastName: true, role: { select: { code: true } } },
  });
  if (!user || !user.isActive) throw notFound('Agent introuvable ou désactivé');
  if (!(COUNT_ASSIGNEE_ROLES as readonly string[]).includes(user.role.code)) {
    throw unprocessable('Un inventaire ne peut être confié qu’à un agent de maintenance');
  }
  return user;
}

/** Agents à qui confier un inventaire (liste déroulante du dashboard). */
export async function listAssignees() {
  return prisma.user.findMany({
    where: { isActive: true, role: { code: { in: [...COUNT_ASSIGNEE_ROLES] } } },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    select: { id: true, firstName: true, lastName: true },
  });
}

/**
 * Un agent ne peut ouvrir, compter ou terminer que les inventaires qui lui sont confiés.
 * Réponse « introuvable » (et non « interdit ») pour ne pas révéler les autres inventaires.
 */
export async function assertCountAccess(id: number, viewer: CountViewer) {
  if (viewer.canManage) return;
  const count = await prisma.stockCount.findUnique({ where: { id }, select: { assignedToId: true } });
  if (!count || viewer.userId === null || count.assignedToId !== viewer.userId) throw notFound('Inventaire introuvable');
}

const binSelect = {
  id: true,
  code: true,
  zone: true,
  rack: true,
  shelf: true,
  bin: true,
  warehouse: { select: { name: true } },
} satisfies Prisma.StockBinSelect;
type BinRow = Prisma.StockBinGetPayload<{ select: typeof binSelect }>;
const binLabel = (bin: BinRow) => formatBinLabel(bin.warehouse.name, bin);

async function currentQty(db: Tx | typeof prisma, key: string): Promise<Dec> {
  const row = await db.stockBalance.findUnique({ where: { key }, select: { quantity: true } });
  return dec(row?.quantity ?? 0);
}

/* ============================== Lancement ============================== */

/** Articles concernés par le périmètre (catégorie, criticité, inventaire tournant). */
function itemScope(input: Pick<CreateCountInput, 'categoryId' | 'criticality' | 'onlyDue'>): Prisma.StockItemWhereInput {
  const now = Date.now();
  const dueFilter: Prisma.StockItemWhereInput[] = Object.entries(COUNT_FREQUENCY_DAYS).map(([criticality, days]) => ({
    criticality,
    OR: [{ lastCountedAt: null }, { lastCountedAt: { lt: new Date(now - days * 86_400_000) } }],
  }));
  return {
    archivedAt: null,
    ...(input.categoryId ? { OR: [{ categoryId: input.categoryId }, { category: { parentId: input.categoryId } }] } : {}),
    ...(input.criticality ? { criticality: input.criticality } : {}),
    ...(input.onlyDue ? { AND: [{ OR: dueFilter }] } : {}),
  };
}

export async function createCount(input: CreateCountInput, userId: number | null) {
  const warehouse = await prisma.warehouse.findUnique({ where: { id: input.warehouseId }, select: { id: true, isActive: true, name: true } });
  if (!warehouse) throw notFound('Magasin introuvable');
  if (!warehouse.isActive) throw unprocessable('Magasin désactivé');
  if (input.binId) {
    const bin = await prisma.stockBin.findUnique({ where: { id: input.binId }, select: { warehouseId: true } });
    if (!bin || bin.warehouseId !== warehouse.id) throw unprocessable('Cet emplacement n’appartient pas au magasin choisi');
  }
  if (input.categoryId) {
    const category = await prisma.stockCategory.findUnique({ where: { id: input.categoryId }, select: { id: true } });
    if (!category) throw notFound('Catégorie introuvable');
  }
  await assertAssignee(prisma, input.assignedToId);

  // Deux inventaires en cours sur les mêmes emplacements donneraient des écarts comptés deux fois.
  const overlapping = await prisma.stockCount.findFirst({
    where: {
      warehouseId: warehouse.id,
      status: { in: ['OPEN', 'SUBMITTED'] },
      ...(input.binId ? { OR: [{ binId: null }, { binId: input.binId }] } : {}),
    },
    select: { number: true },
  });
  if (overlapping) throw conflict(`L’inventaire ${overlapping.number} est déjà en cours sur ces emplacements`);

  const binWhere: Prisma.StockBinWhereInput = input.binId ? { id: input.binId } : { warehouseId: warehouse.id };
  const items = itemScope(input);
  const [balances, defaults] = await Promise.all([
    prisma.stockBalance.findMany({
      where: { quantity: { gt: 0 }, bin: binWhere, item: items },
      select: { itemId: true, binId: true, lotId: true, status: true, quantity: true },
    }),
    // Emplacement habituel sans stock : on le compte quand même (pièces rangées sans entrée).
    prisma.stockItem.findMany({
      where: { ...items, isLotTracked: false, isSerialized: false, defaultBin: binWhere },
      select: { id: true, defaultBinId: true },
    }),
  ]);

  const lines = new Map<string, { itemId: number; binId: number; lotId: number | null; status: string; expectedQty: Dec }>();
  for (const balance of balances) {
    const key = keyOf(balance.itemId, balance.binId, balance.lotId, balance.status);
    lines.set(key, { itemId: balance.itemId, binId: balance.binId, lotId: balance.lotId, status: balance.status, expectedQty: dec(balance.quantity) });
  }
  for (const item of defaults) {
    if (!item.defaultBinId) continue;
    const key = keyOf(item.id, item.defaultBinId, null, 'AVAILABLE');
    if (!lines.has(key)) lines.set(key, { itemId: item.id, binId: item.defaultBinId, lotId: null, status: 'AVAILABLE', expectedQty: dec(0) });
  }
  if (lines.size === 0) throw unprocessable('Aucun article à compter avec ces critères');
  if (lines.size > MAX_LINES) throw unprocessable(`${lines.size} lignes : découpez l’inventaire (par emplacement ou catégorie), ${MAX_LINES} au maximum`);

  const id = await prisma.$transaction(async (tx) => {
    const count = await tx.stockCount.create({
      data: {
        number: `TMP-${randomUUID()}`,
        title: input.title,
        warehouseId: warehouse.id,
        binId: input.binId ?? null,
        categoryId: input.categoryId ?? null,
        criticality: input.criticality ?? null,
        onlyDue: input.onlyDue,
        isBlind: input.isBlind,
        notes: input.notes ?? null,
        assignedToId: input.assignedToId,
        createdById: userId,
      },
      select: { id: true },
    });
    await tx.stockCount.update({ where: { id: count.id }, data: { number: formatNumber(count.id) } });
    await tx.stockCountLine.createMany({
      data: [...lines.entries()].map(([key, line]) => ({ countId: count.id, key, ...line })),
    });
    await recordAudit(tx, {
      entityType: 'COUNT',
      entityId: count.id,
      action: 'CREATED',
      userId,
      changes: { warehouseId: warehouse.id, binId: input.binId ?? null, lines: lines.size, isBlind: input.isBlind, assignedToId: input.assignedToId },
    });
    return count.id;
  }, POST_TX);
  return getCount(id, { revealExpected: true, showCosts: false });
}

/* ============================== Consultation ============================== */

const countSelect = {
  id: true,
  number: true,
  title: true,
  status: true,
  onlyDue: true,
  isBlind: true,
  criticality: true,
  notes: true,
  version: true,
  createdAt: true,
  submittedAt: true,
  postedAt: true,
  cancelledAt: true,
  cancelReason: true,
  warehouse: { select: { id: true, name: true, code: true } },
  bin: { select: binSelect },
  category: { select: { id: true, name: true } },
  assignedTo: personSelect,
  createdBy: personSelect,
  submittedBy: personSelect,
  postedBy: personSelect,
  cancelledBy: personSelect,
} satisfies Prisma.StockCountSelect;
type CountRow = Prisma.StockCountGetPayload<{ select: typeof countSelect }>;
const presentCount = (count: CountRow) => ({ ...count, bin: count.bin ? { id: count.bin.id, label: binLabel(count.bin) } : null });

/** Avancement et écarts d'un ou plusieurs inventaires. */
async function progressFor(countIds: number[]) {
  const progress = new Map<number, { lines: number; counted: number; withVariance: number }>();
  if (countIds.length === 0) return progress;
  const rows = await prisma.$queryRaw<{ countId: number; lines: bigint; counted: bigint; withVariance: bigint }[]>`
    SELECT "countId",
           COUNT(*) AS lines,
           COUNT("countedQty") AS counted,
           COUNT(*) FILTER (WHERE "countedQty" IS NOT NULL AND "countedQty" <> "systemQtyAtCount") AS "withVariance"
    FROM "StockCountLine"
    WHERE "countId" IN (${Prisma.join(countIds)})
    GROUP BY "countId"`;
  for (const row of rows) {
    progress.set(Number(row.countId), { lines: Number(row.lines), counted: Number(row.counted), withVariance: Number(row.withVariance) });
  }
  return progress;
}

export async function listCounts(query: ListCountsQuery) {
  const where: Prisma.StockCountWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
    ...(query.assignedToId ? { assignedToId: query.assignedToId } : {}),
  };
  const [total, rows] = await prisma.$transaction([
    prisma.stockCount.count({ where }),
    prisma.stockCount.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: countSelect,
    }),
  ]);
  const progress = await progressFor(rows.map((row) => row.id));
  return {
    items: rows.map((row) => ({ ...presentCount(row), progress: progress.get(row.id) ?? { lines: 0, counted: 0, withVariance: 0 } })),
    meta: buildPageMeta(query.page, query.limit, total),
  };
}

interface ViewOptions {
  /** Afficher la quantité attendue (responsable, ou inventaire non aveugle) */
  revealExpected: boolean;
  showCosts: boolean;
}

export async function getCount(id: number, options: ViewOptions) {
  const count = await prisma.stockCount.findUnique({ where: { id }, select: countSelect });
  if (!count) throw notFound('Inventaire introuvable');
  const progress = (await progressFor([id])).get(id) ?? { lines: 0, counted: 0, withVariance: 0 };
  const bins = await prisma.stockBin.findMany({
    where: { countLines: { some: { countId: id } } },
    orderBy: [{ code: 'asc' }],
    select: binSelect,
  });
  let varianceValue: number | null = null;
  if (options.showCosts) {
    const rows = await prisma.$queryRaw<{ value: Dec | null }[]>`
      SELECT SUM(
        COALESCE(l."postedDelta", l."countedQty" - l."systemQtyAtCount") * COALESCE(lot."unitCost", i."unitCost", 0)
      ) AS value
      FROM "StockCountLine" l
      JOIN "StockItem" i ON i."id" = l."itemId"
      LEFT JOIN "StockLot" lot ON lot."id" = l."lotId"
      WHERE l."countId" = ${id} AND l."countedQty" IS NOT NULL`;
    varianceValue = round2(Number(rows[0]?.value ?? 0));
  }
  const hideExpected = !options.revealExpected && count.isBlind && count.status === 'OPEN';
  return {
    ...presentCount(count),
    progress,
    varianceValue,
    expectedHidden: hideExpected,
    bins: bins.map((bin) => ({ id: bin.id, label: binLabel(bin) })),
  };
}

export async function listCountLines(id: number, query: CountLinesQuery, options: ViewOptions) {
  const count = await prisma.stockCount.findUnique({ where: { id }, select: { isBlind: true, status: true } });
  if (!count) throw notFound('Inventaire introuvable');
  const hideExpected = !options.revealExpected && count.isBlind && count.status === 'OPEN';
  const search = query.search?.trim();
  const lines = await prisma.stockCountLine.findMany({
    where: {
      countId: id,
      ...(query.binId ? { binId: query.binId } : {}),
      ...(query.pending ? { countedQty: null } : {}),
      ...(search
        ? {
            item: {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { sku: { contains: search, mode: 'insensitive' } },
                { barcode: { equals: search } },
                { manufacturerRef: { contains: search, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    },
    orderBy: [{ bin: { code: 'asc' } }, { item: { name: 'asc' } }, { id: 'asc' }],
    take: 1000,
    select: {
      id: true,
      status: true,
      expectedQty: true,
      countedQty: true,
      systemQtyAtCount: true,
      countedAt: true,
      isExtra: true,
      notes: true,
      postedDelta: true,
      countedBy: personSelect,
      item: { select: { id: true, sku: true, name: true, unit: true, barcode: true, isSerialized: true, unitCost: true } },
      bin: { select: binSelect },
      lot: { select: { id: true, lotNumber: true, serialNumber: true, expiresAt: true, unitCost: true } },
    },
  });
  return lines.map(({ item, lot, ...line }) => {
    const delta =
      line.postedDelta !== null
        ? Number(line.postedDelta)
        : line.countedQty !== null && line.systemQtyAtCount !== null
          ? Number(line.countedQty) - Number(line.systemQtyAtCount)
          : null;
    const cost = lot?.unitCost ?? item.unitCost;
    return {
      ...line,
      expectedQty: hideExpected ? null : line.expectedQty,
      systemQtyAtCount: hideExpected ? null : line.systemQtyAtCount,
      delta: hideExpected ? null : delta,
      deltaValue: options.showCosts && !hideExpected && delta !== null && cost !== null ? round2(delta * Number(cost)) : null,
      item: { id: item.id, sku: item.sku, name: item.name, unit: item.unit, barcode: item.barcode, isSerialized: item.isSerialized },
      lot: lot ? { id: lot.id, lotNumber: lot.lotNumber, serialNumber: lot.serialNumber, expiresAt: lot.expiresAt } : null,
      bin: { id: line.bin.id, label: binLabel(line.bin) },
    };
  });
}

/* ============================== Comptage ============================== */

async function assertOpen(tx: Tx, countId: number) {
  const count = await tx.stockCount.findUnique({ where: { id: countId }, select: { status: true, warehouseId: true, binId: true } });
  if (!count) throw notFound('Inventaire introuvable');
  if (count.status !== 'OPEN') throw unprocessable('Le comptage de cet inventaire est terminé');
  return count;
}

function checkCounted(item: { sku: string; unit: string; isSerialized: boolean }, quantity: number) {
  if (COUNTABLE_UNITS.includes(item.unit) && !Number.isInteger(quantity)) throw unprocessable(`Quantité entière attendue pour ${item.sku}`);
  if (item.isSerialized && quantity > 1) throw unprocessable(`${item.sku} est suivi par n° de série : comptez 0 ou 1 par ligne`);
}

/** Saisie (ou correction) d'une quantité comptée. */
export async function enterCount(countId: number, lineId: number, input: EnterCountInput, userId: number | null) {
  return prisma.$transaction(async (tx) => {
    await assertOpen(tx, countId);
    const line = await tx.stockCountLine.findUnique({
      where: { id: lineId },
      select: { countId: true, key: true, item: { select: { sku: true, unit: true, isSerialized: true } } },
    });
    if (!line || line.countId !== countId) throw notFound('Ligne d’inventaire introuvable');
    checkCounted(line.item, input.countedQty);
    const system = await currentQty(tx, line.key);
    await tx.stockCountLine.update({
      where: { id: lineId },
      data: {
        countedQty: dec(input.countedQty),
        systemQtyAtCount: system,
        countedById: userId,
        countedAt: new Date(),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });
    return { lineId, countedQty: input.countedQty };
  });
}

/** Article trouvé sur place mais absent de la liste : nouvelle ligne déjà comptée. */
export async function addLine(countId: number, input: AddCountLineInput, userId: number | null) {
  const lineId = await prisma.$transaction(async (tx) => {
    const count = await assertOpen(tx, countId);
    const bin = await tx.stockBin.findUnique({ where: { id: input.binId }, select: { warehouseId: true } });
    if (!bin || bin.warehouseId !== count.warehouseId || (count.binId && count.binId !== input.binId)) {
      throw unprocessable('Cet emplacement ne fait pas partie de l’inventaire');
    }
    const item = await tx.stockItem.findUnique({
      where: { id: input.itemId },
      select: { id: true, sku: true, unit: true, isLotTracked: true, isSerialized: true, archivedAt: true },
    });
    if (!item) throw notFound('Article introuvable');
    if (item.archivedAt) throw unprocessable(`${item.sku} est archivé`);
    let lotId: number | null = null;
    if (item.isLotTracked || item.isSerialized) {
      if (!input.lotId) throw unprocessable(`Précisez le ${item.isSerialized ? 'numéro de série' : 'lot'} de ${item.sku}`);
      const lot = await tx.stockLot.findUnique({ where: { id: input.lotId }, select: { itemId: true } });
      if (!lot || lot.itemId !== item.id) throw notFound('Lot introuvable pour cet article');
      lotId = input.lotId;
    }
    checkCounted(item, input.countedQty);
    const key = keyOf(item.id, input.binId, lotId, 'AVAILABLE');
    const existing = await tx.stockCountLine.findUnique({ where: { countId_key: { countId, key } }, select: { id: true } });
    if (existing) throw conflict('Cet article est déjà dans la liste pour cet emplacement : saisissez sur la ligne existante');
    const system = await currentQty(tx, key);
    const line = await tx.stockCountLine.create({
      data: {
        countId,
        key,
        itemId: item.id,
        binId: input.binId,
        lotId,
        status: 'AVAILABLE',
        expectedQty: system,
        countedQty: dec(input.countedQty),
        systemQtyAtCount: system,
        countedById: userId,
        countedAt: new Date(),
        isExtra: true,
        notes: input.notes ?? null,
      },
      select: { id: true },
    });
    return line.id;
  });
  return { lineId };
}

/* ============================== Changements d'état ============================== */

async function transition(
  tx: Tx,
  id: number,
  version: number,
  from: string[],
  data: Prisma.StockCountUncheckedUpdateManyInput,
  wrongState: string,
) {
  const updated = await tx.stockCount.updateMany({
    where: { id, version, status: { in: from } },
    data: { ...data, version: { increment: 1 } },
  });
  if (updated.count === 0) {
    const count = await tx.stockCount.findUnique({ where: { id }, select: { status: true, version: true } });
    if (!count) throw notFound('Inventaire introuvable');
    if (!from.includes(count.status)) throw unprocessable(wrongState);
    throw conflict('Cet inventaire a été modifié entre-temps : rechargez la page');
  }
}

/** Fin du comptage : toutes les lignes doivent être comptées (0 compris). */
export async function submitCount(id: number, version: number, userId: number | null) {
  await prisma.$transaction(async (tx) => {
    const pending = await tx.stockCountLine.count({ where: { countId: id, countedQty: null } });
    if (pending > 0) throw unprocessable(`${pending} ligne(s) pas encore comptée(s) : saisissez 0 si l’article est absent`);
    await transition(tx, id, version, ['OPEN'], { status: 'SUBMITTED', submittedById: userId, submittedAt: new Date() }, 'Le comptage n’est pas en cours');
    await recordAudit(tx, { entityType: 'COUNT', entityId: id, action: 'SUBMITTED', userId });
  });
}

/** Confier (ou réattribuer) un inventaire en cours de comptage à un autre agent. */
export async function assignCount(id: number, version: number, assignedToId: number, userId: number | null) {
  await prisma.$transaction(async (tx) => {
    await assertAssignee(tx, assignedToId);
    await transition(tx, id, version, ['OPEN'], { assignedToId }, 'Seul un inventaire en cours de comptage peut être réattribué');
    await recordAudit(tx, { entityType: 'COUNT', entityId: id, action: 'ASSIGNED', userId, changes: { assignedToId } });
  });
}

/** Renvoyer en comptage (recompter certaines lignes avant validation). */
export async function reopenCount(id: number, version: number, userId: number | null) {
  await prisma.$transaction(async (tx) => {
    await transition(tx, id, version, ['SUBMITTED'], { status: 'OPEN', submittedById: null, submittedAt: null }, 'Seul un inventaire en attente de validation peut être renvoyé en comptage');
    await recordAudit(tx, { entityType: 'COUNT', entityId: id, action: 'REOPENED', userId });
  });
}

export async function cancelCount(id: number, version: number, reason: string, userId: number | null) {
  await prisma.$transaction(async (tx) => {
    await transition(
      tx,
      id,
      version,
      ['OPEN', 'SUBMITTED'],
      { status: 'CANCELLED', cancelledById: userId, cancelledAt: new Date(), cancelReason: reason },
      'Un inventaire validé ne peut plus être annulé (annulez les ajustements un par un si besoin)',
    );
    await recordAudit(tx, { entityType: 'COUNT', entityId: id, action: 'CANCELLED', userId, changes: { reason } });
  });
}

/**
 * Validation : chaque écart (compté − stock système au moment du comptage) est
 * appliqué au stock actuel par un mouvement ADJUSTMENT. Tout ou rien.
 */
export async function postCount(id: number, version: number, userId: number | null) {
  const result = await prisma.$transaction(async (tx) => {
    await transition(tx, id, version, ['SUBMITTED'], { status: 'POSTED', postedById: userId, postedAt: new Date() }, 'Terminez le comptage avant de valider les écarts');
    const count = await tx.stockCount.findUniqueOrThrow({ where: { id }, select: { number: true } });
    const lines = await tx.stockCountLine.findMany({
      where: { countId: id },
      orderBy: { itemId: 'asc' },
      select: {
        id: true,
        key: true,
        itemId: true,
        binId: true,
        lotId: true,
        status: true,
        countedQty: true,
        systemQtyAtCount: true,
        item: { select: { sku: true, name: true, unitCost: true } },
        lot: { select: { unitCost: true } },
        bin: { select: binSelect },
      },
    });
    let adjustments = 0;
    let lockedItem = 0;
    for (const line of lines) {
      if (line.countedQty === null || line.systemQtyAtCount === null) throw unprocessable('Ligne non comptée : renvoyez l’inventaire en comptage');
      const delta = dec(line.countedQty).minus(line.systemQtyAtCount);
      await tx.stockCountLine.update({ where: { id: line.id }, data: { postedDelta: delta } });
      if (delta.isZero()) continue;
      if (lockedItem !== line.itemId) {
        await lockItem(tx, line.itemId);
        lockedItem = line.itemId;
      }
      const bucket = { itemId: line.itemId, binId: line.binId, lotId: line.lotId, status: line.status };
      const quantity = delta.abs();
      const where = `pour ${line.item.sku} dans ${binLabel(line.bin)} (des pièces sont sorties depuis le comptage ?)`;
      if (delta.isPositive()) await addToBucket(tx, bucket, quantity);
      else await removeFromBucket(tx, bucket, quantity, where);
      await tx.stockMovement.create({
        data: {
          type: 'ADJUSTMENT',
          itemId: line.itemId,
          lotId: line.lotId,
          quantity,
          ...(delta.isPositive() ? { toBinId: line.binId, toStatus: line.status } : { fromBinId: line.binId, fromStatus: line.status }),
          unitCost: line.lot?.unitCost ?? line.item.unitCost,
          reason: 'COUNT_CORRECTION',
          reference: `Inventaire ${count.number}`,
          notes: `Compté ${fmt(line.countedQty)} / système ${fmt(line.systemQtyAtCount)}`,
          countId: id,
          userId,
        },
      });
      adjustments += 1;
    }
    const itemIds = [...new Set(lines.map((line) => line.itemId))];
    await tx.stockItem.updateMany({ where: { id: { in: itemIds } }, data: { lastCountedAt: new Date() } });
    await recordAudit(tx, { entityType: 'COUNT', entityId: id, action: 'POSTED', userId, changes: { lines: lines.length, adjustments } });
    return { adjustments, lines: lines.length };
  }, POST_TX);
  return result;
}

/** Nombre d'articles « à compter » (inventaire tournant), pour le tableau de bord. */
export async function dueItemsCount() {
  return prisma.stockItem.count({ where: { ...itemScope({ onlyDue: true, categoryId: null, criticality: null }), isStocked: true } });
}
