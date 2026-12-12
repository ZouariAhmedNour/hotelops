// src/services/stock/stockToolService.ts
// =====================================================================
// Magasin — PR 4 : outillage.
// Prêts d'outils aux techniciens (sortie et retour tracés par des
// mouvements LOAN / LOAN_RETURN), retards, pertes, et contrôles /
// étalonnages périodiques. Un outil non conforme ou dont le contrôle est
// échu ne peut pas être prêté.
// =====================================================================
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { conflict, forbidden, notFound, unprocessable } from '../../utils/appError';
import { buildPageMeta } from '../../types/service.types';
import { TOOL_ITEM_TYPES, formatBinLabel } from '../../types/stock.types';
import { recordAudit } from './stockAuditService';
import {
  addToBucket,
  binSelect,
  checkQuantity,
  dec,
  fmt,
  freeQuantity,
  loadBin,
  loadItem,
  lockItem,
  removeFromBucket,
  resolveLot,
  resolveTicket,
  run,
  todayUtc,
} from './stockMovementService';
import type {
  CreateInspectionInput,
  LendToolInput,
  ListLoansQuery,
  ReturnToolInput,
} from '../../validators/stockValidators';

type Tx = Prisma.TransactionClient;
const DAY = 24 * 60 * 60 * 1000;
const BORROWER_ROLES = ['ADMIN', 'CHEF_MAINT', 'MAINTENANCE_AGENT', 'MAINTENANCE'];
const personSelect = { select: { id: true, firstName: true, lastName: true } } as const;
const lotSelect = { select: { id: true, lotNumber: true, serialNumber: true } } as const;
const parseDate = (value: string) => new Date(`${value}T00:00:00Z`);
const frDate = (value: Date) => value.toLocaleDateString('fr-FR', { timeZone: 'UTC' });

/* ------------------------------ Contrôles ------------------------------ */

type InspectionState = 'OK' | 'DUE_SOON' | 'OVERDUE' | 'FAIL' | 'NONE';
const RANK: Record<InspectionState, number> = { NONE: 0, OK: 1, DUE_SOON: 2, OVERDUE: 3, FAIL: 4 };

function inspectionState(latest: { result: string; nextDueAt: Date | null } | null | undefined): InspectionState {
  if (!latest) return 'NONE';
  if (latest.result === 'FAIL') return 'FAIL';
  if (!latest.nextDueAt) return 'OK';
  const today = todayUtc();
  if (latest.nextDueAt < today) return 'OVERDUE';
  if (latest.nextDueAt.getTime() - today.getTime() <= 30 * DAY) return 'DUE_SOON';
  return 'OK';
}

const inspectionSelect = {
  id: true,
  itemId: true,
  lotId: true,
  type: true,
  result: true,
  performedAt: true,
  nextDueAt: true,
  provider: true,
  certificateRef: true,
  notes: true,
  createdAt: true,
  lot: lotSelect,
  performedBy: personSelect,
} satisfies Prisma.StockToolInspectionSelect;

type InspectionRow = Prisma.StockToolInspectionGetPayload<{ select: typeof inspectionSelect }>;

/** Dernier contrôle de chaque outil / n° de série. */
async function latestInspections(itemIds: number[]) {
  const latest = new Map<string, InspectionRow>();
  if (itemIds.length === 0) return latest;
  const rows = await prisma.stockToolInspection.findMany({
    where: { itemId: { in: itemIds } },
    orderBy: [{ performedAt: 'desc' }, { id: 'desc' }],
    select: inspectionSelect,
  });
  for (const row of rows) {
    const key = `${row.itemId}:${row.lotId ?? 0}`;
    if (!latest.has(key)) latest.set(key, row);
  }
  return latest;
}

/** Bloque le prêt d'un outil non conforme ou dont le contrôle est échu. */
async function assertInspectionOk(tx: Tx, itemId: number, lotId: number | null) {
  const latest = await tx.stockToolInspection.findFirst({
    where: { itemId, lotId },
    orderBy: [{ performedAt: 'desc' }, { id: 'desc' }],
    select: { result: true, nextDueAt: true },
  });
  const state = inspectionState(latest);
  if (state === 'FAIL') {
    throw unprocessable('Dernier contrôle non conforme : cet outil est bloqué jusqu’à un nouveau contrôle conforme');
  }
  if (state === 'OVERDUE' && latest?.nextDueAt) {
    throw unprocessable(`Contrôle échu depuis le ${frDate(latest.nextDueAt)} : faites le contrôle avant de prêter l’outil`);
  }
}

async function loadTool(tx: Tx, itemId: number) {
  const item = await loadItem(tx, itemId);
  const row = await tx.stockItem.findUnique({ where: { id: itemId }, select: { type: true } });
  if (!row || !TOOL_ITEM_TYPES.includes(row.type)) {
    throw unprocessable(`${item.sku} n’est ni un outil ni un équipement réutilisable`);
  }
  return item;
}

/* -------------------------------- Prêts -------------------------------- */

const loanSelect = {
  id: true,
  quantity: true,
  status: true,
  loanedAt: true,
  dueAt: true,
  returnedAt: true,
  returnCondition: true,
  notes: true,
  returnNotes: true,
  item: { select: { id: true, sku: true, name: true, unit: true, type: true } },
  lot: lotSelect,
  fromBin: { select: binSelect },
  returnBin: { select: binSelect },
  borrower: personSelect,
  lentBy: personSelect,
  receivedBy: personSelect,
  ticket: { select: { id: true, ticketNumber: true, title: true } },
} satisfies Prisma.StockToolLoanSelect;

type LoanRow = Prisma.StockToolLoanGetPayload<{ select: typeof loanSelect }>;
type BinRow = LoanRow['fromBin'];
const binLabel = (bin: BinRow | null) => (bin ? formatBinLabel(bin.warehouse.name, bin) : null);

const presentLoan = (loan: LoanRow) => {
  const today = todayUtc();
  const overdue = loan.status === 'OUT' && loan.dueAt < today;
  return {
    ...loan,
    fromBinLabel: binLabel(loan.fromBin),
    returnBinLabel: binLabel(loan.returnBin),
    isOverdue: overdue,
    daysLate: overdue ? Math.floor((today.getTime() - loan.dueAt.getTime()) / DAY) : 0,
  };
};

export async function getLoan(id: number) {
  const loan = await prisma.stockToolLoan.findUnique({ where: { id }, select: loanSelect });
  if (!loan) throw notFound('Prêt introuvable');
  return presentLoan(loan);
}

export async function listLoans(query: ListLoansQuery, userId: number | null) {
  const where: Prisma.StockToolLoanWhereInput = {
    ...(query.status === 'OVERDUE'
      ? { status: 'OUT', dueAt: { lt: todayUtc() } }
      : query.status
        ? { status: query.status }
        : {}),
    ...(query.itemId ? { itemId: query.itemId } : {}),
    ...(query.borrowerId ? { borrowerId: query.borrowerId } : {}),
    ...(query.mine && userId ? { borrowerId: userId } : {}),
  };
  const [total, rows] = await prisma.$transaction([
    prisma.stockToolLoan.count({ where }),
    prisma.stockToolLoan.findMany({
      where,
      orderBy: [{ dueAt: 'asc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: loanSelect,
    }),
  ]);
  return { items: rows.map(presentLoan), meta: buildPageMeta(query.page, query.limit, total) };
}

/** Prêter un outil. Un technicien ne peut emprunter que pour lui-même. */
export async function lend(input: LendToolInput, userId: number | null, canLendToOthers: boolean) {
  if (!canLendToOthers && input.borrowerId !== userId) {
    throw forbidden('Vous ne pouvez emprunter un outil que pour vous-même');
  }
  const dueAt = parseDate(input.dueAt);
  if (dueAt < todayUtc()) throw unprocessable('La date de retour prévue est déjà passée');

  const id = await run(async (tx) => {
    await lockItem(tx, input.itemId);
    const item = await loadTool(tx, input.itemId);
    checkQuantity(item, input.quantity);
    const bin = await loadBin(tx, input.binId, { allowInactive: true });
    const lot = await resolveLot(tx, item, input.lotId);
    const borrower = await tx.user.findUnique({ where: { id: input.borrowerId }, select: { id: true, isActive: true } });
    if (!borrower || !borrower.isActive) throw notFound('Technicien emprunteur introuvable ou inactif');
    await assertInspectionOk(tx, item.id, lot?.id ?? null);

    const quantity = dec(input.quantity);
    const { free } = await freeQuantity(tx, item.id);
    if (quantity.greaterThan(free)) {
      throw conflict(`Outil indisponible : ${fmt(free.isNegative() ? 0 : free)} libre (le reste est prêté ou réservé)`);
    }
    const ticketId = await resolveTicket(tx, input.ticketNumber);
    await removeFromBucket(
      tx,
      { itemId: item.id, binId: bin.id, lotId: lot?.id ?? null, status: 'AVAILABLE' },
      quantity,
      `dans ${bin.label}`,
    );
    const loan = await tx.stockToolLoan.create({
      data: {
        itemId: item.id,
        lotId: lot?.id ?? null,
        quantity,
        fromBinId: bin.id,
        borrowerId: borrower.id,
        lentById: userId,
        ticketId,
        dueAt,
        notes: input.notes ?? null,
      },
      select: { id: true },
    });
    await tx.stockMovement.create({
      data: {
        type: 'LOAN',
        itemId: item.id,
        lotId: lot?.id ?? null,
        quantity,
        fromBinId: bin.id,
        fromStatus: 'AVAILABLE',
        ticketId,
        issuedToId: borrower.id,
        loanId: loan.id,
        notes: input.notes ?? null,
        userId,
      },
    });
    return loan.id;
  });
  return getLoan(id);
}

/** Retour d'un outil : bon état → disponible, abîmé → quarantaine. */
export async function returnLoan(id: number, input: ReturnToolInput, userId: number | null, canManageAll: boolean) {
  await run(async (tx) => {
    const loan = await tx.stockToolLoan.findUnique({ where: { id } });
    if (!loan) throw notFound('Prêt introuvable');
    if (loan.status !== 'OUT') throw unprocessable('Ce prêt est déjà clôturé');
    if (!canManageAll && loan.borrowerId !== userId) throw forbidden('Vous ne pouvez rendre que vos propres emprunts');
    await lockItem(tx, loan.itemId);
    const bin = await loadBin(tx, input.binId);
    const status = input.condition === 'GOOD' ? 'AVAILABLE' : 'QUARANTINE';
    // La condition « status OUT » protège contre deux retours simultanés.
    const updated = await tx.stockToolLoan.updateMany({
      where: { id, status: 'OUT' },
      data: {
        status: 'RETURNED',
        returnedAt: new Date(),
        returnCondition: input.condition,
        returnBinId: bin.id,
        receivedById: userId,
        returnNotes: input.notes ?? null,
      },
    });
    if (updated.count === 0) throw conflict('Ce prêt vient d’être clôturé par quelqu’un d’autre');
    const quantity = dec(loan.quantity);
    await addToBucket(tx, { itemId: loan.itemId, binId: bin.id, lotId: loan.lotId, status }, quantity);
    await tx.stockMovement.create({
      data: {
        type: 'LOAN_RETURN',
        itemId: loan.itemId,
        lotId: loan.lotId,
        quantity,
        toBinId: bin.id,
        toStatus: status,
        reason: input.condition,
        ticketId: loan.ticketId,
        issuedToId: loan.borrowerId,
        loanId: loan.id,
        notes: input.notes ?? null,
        userId,
      },
    });
  });
  return getLoan(id);
}

/** Outil perdu : le prêt est clôturé, le stock ne revient pas (il était déjà sorti). */
export async function declareLost(id: number, notes: string, userId: number | null) {
  await run(async (tx) => {
    const loan = await tx.stockToolLoan.findUnique({ where: { id }, select: { status: true, quantity: true, itemId: true } });
    if (!loan) throw notFound('Prêt introuvable');
    if (loan.status !== 'OUT') throw unprocessable('Ce prêt est déjà clôturé');
    const updated = await tx.stockToolLoan.updateMany({
      where: { id, status: 'OUT' },
      data: { status: 'LOST', returnedAt: new Date(), receivedById: userId, returnNotes: notes },
    });
    if (updated.count === 0) throw conflict('Ce prêt vient d’être clôturé par quelqu’un d’autre');
    await recordAudit(tx, {
      entityType: 'TOOL_LOAN',
      entityId: id,
      action: 'LOST',
      userId,
      changes: { itemId: loan.itemId, quantity: loan.quantity.toString(), notes },
    });
  });
  return getLoan(id);
}

export async function extendLoan(id: number, dueAtText: string, userId: number | null) {
  const dueAt = parseDate(dueAtText);
  if (dueAt < todayUtc()) throw unprocessable('La nouvelle date de retour est déjà passée');
  await prisma.$transaction(async (tx) => {
    const updated = await tx.stockToolLoan.updateMany({ where: { id, status: 'OUT' }, data: { dueAt } });
    if (updated.count === 0) throw unprocessable('Prêt introuvable ou déjà clôturé');
    await recordAudit(tx, { entityType: 'TOOL_LOAN', entityId: id, action: 'EXTENDED', userId, changes: { dueAt: dueAtText } });
  });
  return getLoan(id);
}

/** Techniciens à qui l'on peut prêter un outil. */
export async function listBorrowers() {
  return prisma.user.findMany({
    where: { isActive: true, role: { code: { in: BORROWER_ROLES } } },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    select: { id: true, firstName: true, lastName: true, role: { select: { code: true } } },
  });
}

/* ------------------------------ Vue d'ensemble ------------------------------ */

/** Outils : disponible, en prêt, retards et état du contrôle le plus critique. */
export async function listTools() {
  const items = await prisma.stockItem.findMany({
    where: { archivedAt: null, type: { in: [...TOOL_ITEM_TYPES] } },
    orderBy: { name: 'asc' },
    select: { id: true, sku: true, name: true, unit: true, type: true, isSerialized: true, criticality: true },
  });
  if (items.length === 0) return [];
  const ids = items.map((item) => item.id);
  const [balances, loans, latest] = await Promise.all([
    prisma.stockBalance.groupBy({ by: ['itemId', 'status'], where: { itemId: { in: ids } }, _sum: { quantity: true } }),
    prisma.stockToolLoan.findMany({ where: { itemId: { in: ids }, status: 'OUT' }, select: { itemId: true, quantity: true, dueAt: true } }),
    latestInspections(ids),
  ]);
  const today = todayUtc();
  return items.map((item) => {
    let available = 0;
    let quarantine = 0;
    for (const balance of balances.filter((row) => row.itemId === item.id)) {
      const value = Number(balance._sum.quantity ?? 0);
      if (balance.status === 'QUARANTINE') quarantine += value;
      else available += value;
    }
    const itemLoans = loans.filter((loan) => loan.itemId === item.id);
    let state: InspectionState = 'NONE';
    let nextDueAt: Date | null = null;
    for (const row of latest.values()) {
      if (row.itemId !== item.id) continue;
      const rowState = inspectionState(row);
      if (RANK[rowState] > RANK[state]) state = rowState;
      if (row.nextDueAt && (!nextDueAt || row.nextDueAt < nextDueAt)) nextDueAt = row.nextDueAt;
    }
    return {
      item,
      available,
      quarantine,
      onLoan: itemLoans.reduce((sum, loan) => sum + Number(loan.quantity), 0),
      overdueLoans: itemLoans.filter((loan) => loan.dueAt < today).length,
      inspection: { state, nextDueAt },
    };
  });
}

/** Contrôles échus, bientôt dus (30 jours) ou non conformes. */
export async function dueInspections() {
  const tools = await prisma.stockItem.findMany({
    where: { archivedAt: null, type: { in: [...TOOL_ITEM_TYPES] } },
    select: { id: true, sku: true, name: true },
  });
  const byId = new Map(tools.map((tool) => [tool.id, tool]));
  const latest = await latestInspections(tools.map((tool) => tool.id));
  return [...latest.values()]
    .map((row) => ({ ...row, item: byId.get(row.itemId) ?? null, state: inspectionState(row) }))
    .filter((row) => row.state === 'FAIL' || row.state === 'OVERDUE' || row.state === 'DUE_SOON')
    .sort((a, b) => RANK[b.state] - RANK[a.state] || (a.nextDueAt?.getTime() ?? 0) - (b.nextDueAt?.getTime() ?? 0));
}

/* ------------------------------ Historique des contrôles ------------------------------ */

export async function listInspections(itemId: number) {
  const rows = await prisma.stockToolInspection.findMany({
    where: { itemId },
    orderBy: [{ performedAt: 'desc' }, { id: 'desc' }],
    take: 50,
    select: inspectionSelect,
  });
  return rows.map((row) => ({ ...row, state: inspectionState(row) }));
}

export async function createInspection(itemId: number, input: CreateInspectionInput, userId: number | null) {
  const performedAt = parseDate(input.performedAt);
  const nextDueAt = input.nextDueAt ? parseDate(input.nextDueAt) : null;
  if (performedAt > todayUtc()) throw unprocessable('La date du contrôle ne peut pas être dans le futur');
  if (nextDueAt && nextDueAt <= performedAt) throw unprocessable('La prochaine échéance doit être après la date du contrôle');

  await prisma.$transaction(async (tx) => {
    const item = await tx.stockItem.findUnique({ where: { id: itemId }, select: { id: true, sku: true, type: true, isSerialized: true } });
    if (!item) throw notFound('Article introuvable');
    if (!TOOL_ITEM_TYPES.includes(item.type)) throw unprocessable(`${item.sku} n’est ni un outil ni un équipement réutilisable`);
    if (input.lotId) {
      const lot = await tx.stockLot.findUnique({ where: { id: input.lotId }, select: { itemId: true } });
      if (!lot || lot.itemId !== itemId) throw notFound('N° de série introuvable pour cet outil');
    } else if (item.isSerialized) {
      throw unprocessable('Précisez le numéro de série contrôlé');
    }
    const inspection = await tx.stockToolInspection.create({
      data: {
        itemId,
        lotId: input.lotId ?? null,
        type: input.type,
        performedAt,
        result: input.result,
        nextDueAt,
        provider: input.provider ?? null,
        certificateRef: input.certificateRef ?? null,
        notes: input.notes ?? null,
        performedById: userId,
      },
      select: { id: true },
    });
    await recordAudit(tx, {
      entityType: 'TOOL_INSPECTION',
      entityId: inspection.id,
      action: input.result === 'PASS' ? 'INSPECTION_PASSED' : 'INSPECTION_FAILED',
      userId,
      changes: { itemId, lotId: input.lotId ?? null, type: input.type, nextDueAt: input.nextDueAt ?? null },
    });
  });
  return listInspections(itemId);
}
