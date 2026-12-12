// src/services/stock/stockAuditService.ts
// Piste d'audit du magasin : qui a fait quoi, quand, et ce qui a changé.
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { buildPageMeta } from '../../types/service.types';

export type StockAuditEntity = 'ITEM' | 'SUPPLIER' | 'WAREHOUSE' | 'BIN' | 'CATEGORY' | 'RESERVATION' | 'TICKET_PARTS' | 'TOOL_LOAN' | 'TOOL_INSPECTION' | 'PURCHASE_REQUEST' | 'PURCHASE_ORDER' | 'COUNT';

type Db = Prisma.TransactionClient | typeof prisma;

const normalizeValue = (value: unknown): unknown => {
  if (value instanceof Prisma.Decimal) return value.toString();
  if (value instanceof Date) return value.toISOString();
  return value ?? null;
};

/** Différences champ par champ entre l'état avant et la modification demandée. */
export function diffChanges(
  before: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, { from: unknown; to: unknown }> {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const [key, next] of Object.entries(patch)) {
    if (next === undefined || key === 'version') continue;
    const from = normalizeValue(before[key]);
    const to = normalizeValue(next);
    if (JSON.stringify(from) !== JSON.stringify(to)) changes[key] = { from, to };
  }
  return changes;
}

export function recordAudit(
  db: Db,
  event: {
    entityType: StockAuditEntity;
    entityId: number;
    action: string;
    userId: number | null;
    changes?: Record<string, unknown> | null;
  },
) {
  return db.stockAuditEvent.create({
    data: {
      entityType: event.entityType,
      entityId: event.entityId,
      action: event.action,
      userId: event.userId,
      changes: event.changes ? (event.changes as Prisma.InputJsonValue) : Prisma.JsonNull,
    },
  });
}

export async function listAudit(query: {
  page: number;
  limit: number;
  entityType?: StockAuditEntity;
  entityId?: number;
}) {
  const where: Prisma.StockAuditEventWhereInput = {
    ...(query.entityType ? { entityType: query.entityType } : {}),
    ...(query.entityId ? { entityId: query.entityId } : {}),
  };
  const [total, items] = await prisma.$transaction([
    prisma.stockAuditEvent.count({ where }),
    prisma.stockAuditEvent.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: {
        id: true,
        entityType: true,
        entityId: true,
        action: true,
        changes: true,
        createdAt: true,
        user: { select: { id: true, firstName: true, lastName: true } },
      },
    }),
  ]);
  return { items, meta: buildPageMeta(query.page, query.limit, total) };
}
