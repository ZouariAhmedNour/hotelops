// src/services/stock/stockReportService.ts
// =====================================================================
// Magasin — PR 7 : tableau de bord et rapports.
// Lecture seule. Les mouvements annulés (et leurs annulations) sont exclus
// des consommations pour ne pas compter deux fois une erreur de saisie.
// Les montants ne sont calculés que si l'utilisateur voit les coûts.
// =====================================================================
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { unprocessable } from '../../utils/appError';
import { COUNT_FREQUENCY_DAYS, formatBinLabel } from '../../types/stock.types';
import { lowStockItemIds, todayUtc } from './stockMovementService';
import { dueInspections } from './stockToolService';
import { dueItemsCount } from './stockCountService';
import type { ReportQuery } from '../../validators/stockValidators';

type Dec = Prisma.Decimal;
const num = (value: Dec | number | bigint | null | undefined) => (value === null || value === undefined ? 0 : Number(value));
const round2 = (value: number) => Math.round(value * 100) / 100;
const DAY = 86_400_000;

/** Mouvement « valable » : ni une annulation, ni un mouvement annulé. */
const NOT_REVERSED = Prisma.sql`m."type" <> 'REVERSAL' AND NOT EXISTS (SELECT 1 FROM "StockMovement" r WHERE r."reversalOfId" = m."id")`;

/** Période [from, to] en jours UTC ; 30 derniers jours par défaut, 366 jours au maximum. */
function period(query: Pick<ReportQuery, 'from' | 'to'>) {
  const to = query.to ? new Date(`${query.to}T00:00:00Z`) : todayUtc();
  const from = query.from ? new Date(`${query.from}T00:00:00Z`) : new Date(to.getTime() - 29 * DAY);
  if (from > to) throw unprocessable('La date de début doit précéder la date de fin');
  if (to.getTime() - from.getTime() > 366 * DAY) throw unprocessable('Période limitée à un an');
  const end = new Date(to.getTime() + DAY); // borne exclusive
  return { from, to, end };
}
const dayText = (date: Date) => date.toISOString().slice(0, 10);

/* ============================== Tableau de bord ============================== */

export async function dashboard(showCosts: boolean) {
  const today = todayUtc();
  const in30 = new Date(today.getTime() + 30 * DAY);
  const since30 = new Date(today.getTime() - 29 * DAY);

  const [
    activeItems,
    lowStockIds,
    criticalRows,
    lots,
    quarantineLines,
    openReservations,
    overdueLoans,
    inspections,
    pendingRequests,
    draftOrders,
    lateOrders,
    activeCounts,
    dueCount,
    valueRows,
    activityRows,
    topRows,
  ] = await Promise.all([
    prisma.stockItem.count({ where: { archivedAt: null } }),
    lowStockItemIds(),
    // Articles critiques en rupture ou sous le minimum (stock disponible non périmé).
    prisma.$queryRaw<{ id: number; sku: string; name: string; unit: string; minQty: Dec | null; available: Dec }[]>`
      SELECT i."id", i."sku", i."name", i."unit", i."minQty", COALESCE(b.qty, 0) AS available
      FROM "StockItem" i
      LEFT JOIN (
        SELECT sb."itemId", SUM(sb."quantity") AS qty
        FROM "StockBalance" sb
        LEFT JOIN "StockLot" l ON l."id" = sb."lotId"
        WHERE sb."status" = 'AVAILABLE' AND (l."expiresAt" IS NULL OR l."expiresAt" >= ${today})
        GROUP BY sb."itemId"
      ) b ON b."itemId" = i."id"
      WHERE i."archivedAt" IS NULL AND i."isStocked" = true AND i."criticality" = 'CRITICAL'
        AND (COALESCE(b.qty, 0) = 0 OR (i."minQty" IS NOT NULL AND COALESCE(b.qty, 0) < i."minQty"))
      ORDER BY COALESCE(b.qty, 0) ASC, i."name" ASC
      LIMIT 50`,
    prisma.$queryRaw<{ expired: bigint; expiringSoon: bigint }[]>`
      SELECT COUNT(DISTINCT l."id") FILTER (WHERE l."expiresAt" < ${today}) AS expired,
             COUNT(DISTINCT l."id") FILTER (WHERE l."expiresAt" >= ${today} AND l."expiresAt" <= ${in30}) AS "expiringSoon"
      FROM "StockLot" l
      JOIN "StockBalance" b ON b."lotId" = l."id" AND b."quantity" > 0`,
    prisma.stockBalance.count({ where: { status: 'QUARANTINE', quantity: { gt: 0 } } }),
    prisma.stockReservation.count({ where: { status: { in: ['OPEN', 'PARTIAL'] } } }),
    prisma.stockToolLoan.count({ where: { status: 'OUT', dueAt: { lt: today } } }),
    dueInspections(),
    prisma.stockPurchaseRequest.count({ where: { status: 'PENDING' } }),
    prisma.stockPurchaseOrder.count({ where: { status: 'DRAFT' } }),
    prisma.stockPurchaseOrder.count({ where: { status: { in: ['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'] }, expectedAt: { lt: today } } }),
    prisma.stockCount.count({ where: { status: { in: ['OPEN', 'SUBMITTED'] } } }),
    dueItemsCount(),
    showCosts
      ? prisma.$queryRaw<{ value: Dec | null; missing: bigint }[]>`
          SELECT SUM(b."quantity" * COALESCE(l."unitCost", i."unitCost", 0)) AS value,
                 COUNT(DISTINCT b."itemId") FILTER (WHERE COALESCE(l."unitCost", i."unitCost") IS NULL) AS missing
          FROM "StockBalance" b
          JOIN "StockItem" i ON i."id" = b."itemId"
          LEFT JOIN "StockLot" l ON l."id" = b."lotId"
          WHERE b."quantity" > 0`
      : Promise.resolve(null),
    prisma.$queryRaw<{ day: Date; type: string; movements: bigint; value: Dec | null }[]>`
      SELECT date_trunc('day', m."createdAt") AS day, m."type", COUNT(*) AS movements,
             SUM(m."quantity" * COALESCE(m."unitCost", 0)) AS value
      FROM "StockMovement" m
      WHERE m."createdAt" >= ${since30} AND m."type" IN ('ISSUE', 'RECEIPT', 'RETURN') AND ${NOT_REVERSED}
      GROUP BY 1, 2`,
    prisma.$queryRaw<{ itemId: number; sku: string; name: string; unit: string; qty: Dec; value: Dec | null }[]>`
      SELECT i."id" AS "itemId", i."sku", i."name", i."unit",
             SUM(CASE WHEN m."type" = 'ISSUE' THEN m."quantity" ELSE -m."quantity" END) AS qty,
             SUM(CASE WHEN m."type" = 'ISSUE' THEN 1 ELSE -1 END * m."quantity" * COALESCE(m."unitCost", 0)) AS value
      FROM "StockMovement" m
      JOIN "StockItem" i ON i."id" = m."itemId"
      WHERE m."createdAt" >= ${since30} AND m."type" IN ('ISSUE', 'RETURN') AND ${NOT_REVERSED}
      GROUP BY i."id"
      HAVING SUM(CASE WHEN m."type" = 'ISSUE' THEN m."quantity" ELSE -m."quantity" END) > 0
      ORDER BY 6 DESC NULLS LAST, 5 DESC
      LIMIT 5`,
  ]);

  // Activité des 30 derniers jours, jour par jour (jours sans mouvement compris).
  const activity = Array.from({ length: 30 }, (_, index) => {
    const day = dayText(new Date(since30.getTime() + index * DAY));
    return { day, issues: 0, receipts: 0, returns: 0, issueValue: 0 };
  });
  for (const row of activityRows) {
    const entry = activity.find((candidate) => candidate.day === dayText(new Date(row.day)));
    if (!entry) continue;
    if (row.type === 'ISSUE') {
      entry.issues = num(row.movements);
      entry.issueValue = showCosts ? round2(num(row.value)) : 0;
    } else if (row.type === 'RECEIPT') entry.receipts = num(row.movements);
    else entry.returns = num(row.movements);
  }

  return {
    generatedAt: new Date(),
    kpis: {
      activeItems,
      lowStock: lowStockIds.length,
      criticalAlerts: criticalRows.length,
      expiredLots: num(lots[0]?.expired),
      expiringSoonLots: num(lots[0]?.expiringSoon),
      quarantineLines,
      openReservations,
      overdueLoans,
      inspectionsDue: inspections.length,
      pendingRequests,
      ordersToApprove: draftOrders,
      lateOrders,
      activeCounts,
      itemsDueForCount: dueCount,
      stockValue: valueRows ? round2(num(valueRows[0]?.value)) : null,
      itemsWithoutCost: valueRows ? num(valueRows[0]?.missing) : null,
    },
    criticalItems: criticalRows.slice(0, 10).map((row) => ({
      id: Number(row.id),
      sku: row.sku,
      name: row.name,
      unit: row.unit,
      available: num(row.available),
      minQty: row.minQty === null ? null : num(row.minQty),
    })),
    activity,
    topConsumed: topRows.map((row) => ({
      itemId: Number(row.itemId),
      sku: row.sku,
      name: row.name,
      unit: row.unit,
      quantity: num(row.qty),
      value: showCosts ? round2(num(row.value)) : null,
    })),
    countFrequencyDays: COUNT_FREQUENCY_DAYS,
  };
}

/* ============================== Rapports ============================== */

const filters = (query: ReportQuery, alias = 'i') => {
  const parts: Prisma.Sql[] = [];
  if (query.categoryId) {
    parts.push(
      Prisma.sql`${Prisma.raw(`${alias}."categoryId"`)} IN (SELECT "id" FROM "StockCategory" WHERE "id" = ${query.categoryId} OR "parentId" = ${query.categoryId})`,
    );
  }
  return parts;
};
const andAll = (parts: Prisma.Sql[]) => (parts.length ? Prisma.sql`AND ${Prisma.join(parts, ' AND ')}` : Prisma.empty);

/** Valorisation du stock : quantité × coût (coût du lot, sinon coût de l'article). */
export async function valuation(query: ReportQuery) {
  const parts = filters(query);
  if (query.warehouseId) parts.push(Prisma.sql`w."id" = ${query.warehouseId}`);
  const rows = await prisma.$queryRaw<
    { itemId: number; sku: string; name: string; unit: string; category: string | null; warehouse: string; available: Dec; quarantine: Dec; value: Dec | null; missingCost: boolean }[]
  >`
    SELECT i."id" AS "itemId", i."sku", i."name", i."unit", c."name" AS category, w."name" AS warehouse,
           SUM(b."quantity") FILTER (WHERE b."status" = 'AVAILABLE') AS available,
           SUM(b."quantity") FILTER (WHERE b."status" = 'QUARANTINE') AS quarantine,
           SUM(b."quantity" * COALESCE(l."unitCost", i."unitCost", 0)) AS value,
           BOOL_OR(COALESCE(l."unitCost", i."unitCost") IS NULL) AS "missingCost"
    FROM "StockBalance" b
    JOIN "StockItem" i ON i."id" = b."itemId"
    JOIN "StockBin" sb ON sb."id" = b."binId"
    JOIN "Warehouse" w ON w."id" = sb."warehouseId"
    LEFT JOIN "StockCategory" c ON c."id" = i."categoryId"
    LEFT JOIN "StockLot" l ON l."id" = b."lotId"
    WHERE b."quantity" > 0 ${andAll(parts)}
    GROUP BY i."id", c."name", w."id"
    ORDER BY 9 DESC NULLS LAST, i."name"`;
  const lines = rows.map((row) => ({
    itemId: Number(row.itemId),
    sku: row.sku,
    name: row.name,
    unit: row.unit,
    category: row.category,
    warehouse: row.warehouse,
    available: num(row.available),
    quarantine: num(row.quarantine),
    value: round2(num(row.value)),
    missingCost: row.missingCost,
  }));
  const byWarehouse = new Map<string, number>();
  for (const line of lines) byWarehouse.set(line.warehouse, round2((byWarehouse.get(line.warehouse) ?? 0) + line.value));
  return {
    lines,
    totals: {
      value: round2(lines.reduce((sum, line) => sum + line.value, 0)),
      byWarehouse: [...byWarehouse.entries()].map(([warehouse, value]) => ({ warehouse, value })),
      missingCost: lines.filter((line) => line.missingCost).length,
    },
  };
}

/** Consommation par article sur une période : sorties − retours, rebuts, nombre de tickets. */
export async function consumption(query: ReportQuery, showCosts: boolean) {
  const { from, to, end } = period(query);
  const parts = filters(query);
  if (query.warehouseId) {
    parts.push(
      Prisma.sql`COALESCE(m."fromBinId", m."toBinId") IN (SELECT "id" FROM "StockBin" WHERE "warehouseId" = ${query.warehouseId})`,
    );
  }
  const rows = await prisma.$queryRaw<
    { itemId: number; sku: string; name: string; unit: string; category: string | null; issued: Dec | null; returned: Dec | null; scrapped: Dec | null; value: Dec | null; tickets: bigint }[]
  >`
    SELECT i."id" AS "itemId", i."sku", i."name", i."unit", c."name" AS category,
           SUM(m."quantity") FILTER (WHERE m."type" = 'ISSUE') AS issued,
           SUM(m."quantity") FILTER (WHERE m."type" = 'RETURN') AS returned,
           SUM(m."quantity") FILTER (WHERE m."type" = 'SCRAP') AS scrapped,
           SUM(CASE m."type" WHEN 'ISSUE' THEN 1 WHEN 'RETURN' THEN -1 ELSE 0 END * m."quantity" * COALESCE(m."unitCost", 0)) AS value,
           COUNT(DISTINCT m."ticketId") AS tickets
    FROM "StockMovement" m
    JOIN "StockItem" i ON i."id" = m."itemId"
    LEFT JOIN "StockCategory" c ON c."id" = i."categoryId"
    WHERE m."createdAt" >= ${from} AND m."createdAt" < ${end}
      AND m."type" IN ('ISSUE', 'RETURN', 'SCRAP') AND ${NOT_REVERSED} ${andAll(parts)}
    GROUP BY i."id", c."name"
    ORDER BY 9 DESC NULLS LAST, i."name"`;
  const lines = rows.map((row) => {
    const issued = num(row.issued);
    const returned = num(row.returned);
    return {
      itemId: Number(row.itemId),
      sku: row.sku,
      name: row.name,
      unit: row.unit,
      category: row.category,
      issued,
      returned,
      net: Math.round((issued - returned) * 1000) / 1000,
      scrapped: num(row.scrapped),
      tickets: num(row.tickets),
      value: showCosts ? round2(num(row.value)) : null,
    };
  });
  return {
    from: dayText(from),
    to: dayText(to),
    lines,
    totals: { value: showCosts ? round2(lines.reduce((sum, line) => sum + (line.value ?? 0), 0)) : null, items: lines.length },
  };
}

/** Stock dormant : présent en magasin mais sans sortie depuis N jours (180 par défaut). */
export async function dormant(query: ReportQuery, showCosts: boolean) {
  const days = query.days ?? 180;
  const since = new Date(todayUtc().getTime() - days * DAY);
  const parts = filters(query);
  if (query.warehouseId) parts.push(Prisma.sql`b."binId" IN (SELECT "id" FROM "StockBin" WHERE "warehouseId" = ${query.warehouseId})`);
  const rows = await prisma.$queryRaw<
    { itemId: number; sku: string; name: string; unit: string; category: string | null; criticality: string; onHand: Dec; value: Dec | null; lastIssueAt: Date | null; createdAt: Date }[]
  >`
    SELECT i."id" AS "itemId", i."sku", i."name", i."unit", c."name" AS category, i."criticality",
           SUM(b."quantity") AS "onHand",
           SUM(b."quantity" * COALESCE(l."unitCost", i."unitCost", 0)) AS value,
           (SELECT MAX(m."createdAt") FROM "StockMovement" m WHERE m."itemId" = i."id" AND m."type" IN ('ISSUE', 'LOAN') AND ${NOT_REVERSED}) AS "lastIssueAt",
           i."createdAt"
    FROM "StockBalance" b
    JOIN "StockItem" i ON i."id" = b."itemId"
    LEFT JOIN "StockCategory" c ON c."id" = i."categoryId"
    LEFT JOIN "StockLot" l ON l."id" = b."lotId"
    WHERE b."quantity" > 0 AND i."archivedAt" IS NULL AND i."createdAt" < ${since} ${andAll(parts)}
    GROUP BY i."id", c."name"
    HAVING NOT EXISTS (
      SELECT 1 FROM "StockMovement" m
      WHERE m."itemId" = i."id" AND m."type" IN ('ISSUE', 'LOAN') AND m."createdAt" >= ${since} AND ${NOT_REVERSED}
    )
    ORDER BY 8 DESC NULLS LAST, i."name"`;
  const lines = rows.map((row) => ({
    itemId: Number(row.itemId),
    sku: row.sku,
    name: row.name,
    unit: row.unit,
    category: row.category,
    criticality: row.criticality,
    onHand: num(row.onHand),
    value: showCosts ? round2(num(row.value)) : null,
    lastIssueAt: row.lastIssueAt,
  }));
  return {
    days,
    lines,
    totals: { items: lines.length, value: showCosts ? round2(lines.reduce((sum, line) => sum + (line.value ?? 0), 0)) : null },
  };
}

/** Écarts d'inventaire validés sur la période. */
export async function variances(query: ReportQuery, showCosts: boolean) {
  const { from, to, end } = period(query);
  const parts = filters(query);
  if (query.warehouseId) parts.push(Prisma.sql`sc."warehouseId" = ${query.warehouseId}`);
  const rows = await prisma.$queryRaw<
    {
      countId: number;
      countNumber: string;
      postedAt: Date;
      itemId: number;
      sku: string;
      name: string;
      unit: string;
      code: string;
      zone: string | null;
      rack: string | null;
      shelf: string | null;
      bin: string | null;
      warehouse: string;
      lotNumber: string | null;
      serialNumber: string | null;
      expectedQty: Dec;
      countedQty: Dec;
      delta: Dec;
      value: Dec | null;
    }[]
  >`
    SELECT sc."id" AS "countId", sc."number" AS "countNumber", sc."postedAt",
           i."id" AS "itemId", i."sku", i."name", i."unit",
           sb."code", sb."zone", sb."rack", sb."shelf", sb."bin", w."name" AS warehouse,
           lot."lotNumber", lot."serialNumber",
           cl."expectedQty", cl."countedQty", cl."postedDelta" AS delta,
           cl."postedDelta" * COALESCE(lot."unitCost", i."unitCost", 0) AS value
    FROM "StockCountLine" cl
    JOIN "StockCount" sc ON sc."id" = cl."countId"
    JOIN "StockItem" i ON i."id" = cl."itemId"
    JOIN "StockBin" sb ON sb."id" = cl."binId"
    JOIN "Warehouse" w ON w."id" = sb."warehouseId"
    LEFT JOIN "StockLot" lot ON lot."id" = cl."lotId"
    WHERE sc."status" = 'POSTED' AND sc."postedAt" >= ${from} AND sc."postedAt" < ${end}
      AND cl."postedDelta" IS NOT NULL AND cl."postedDelta" <> 0 ${andAll(parts)}
    ORDER BY ABS(cl."postedDelta" * COALESCE(lot."unitCost", i."unitCost", 0)) DESC, sc."postedAt" DESC
    LIMIT 2000`;
  const lines = rows.map((row) => ({
    countId: Number(row.countId),
    countNumber: row.countNumber,
    postedAt: row.postedAt,
    itemId: Number(row.itemId),
    sku: row.sku,
    name: row.name,
    unit: row.unit,
    bin: formatBinLabel(row.warehouse, row),
    lot: row.serialNumber ?? row.lotNumber,
    expected: num(row.expectedQty),
    counted: num(row.countedQty),
    delta: num(row.delta),
    value: showCosts ? round2(num(row.value)) : null,
  }));
  const gains = lines.filter((line) => line.delta > 0);
  const losses = lines.filter((line) => line.delta < 0);
  return {
    from: dayText(from),
    to: dayText(to),
    lines,
    totals: {
      lines: lines.length,
      gainValue: showCosts ? round2(gains.reduce((sum, line) => sum + (line.value ?? 0), 0)) : null,
      lossValue: showCosts ? round2(losses.reduce((sum, line) => sum + (line.value ?? 0), 0)) : null,
    },
  };
}
