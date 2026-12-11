// src/services/stock/stockSettingsService.ts
// Référentiels du magasin : catégories, fournisseurs, magasins et emplacements.
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { conflict, notFound, unprocessable } from '../../utils/appError';
import { formatBinLabel } from '../../types/stock.types';
import { diffChanges, recordAudit } from './stockAuditService';
import { quantityOnHand } from './stockMovementService';
import type {
  CreateBinInput,
  CreateStockCategoryInput,
  CreateSupplierInput,
  CreateWarehouseInput,
  UpdateBinInput,
  UpdateStockCategoryInput,
  UpdateSupplierInput,
  UpdateWarehouseInput,
} from '../../validators/stockValidators';

/* ============================== Catégories ============================== */

export function listCategories(includeInactive = false) {
  return prisma.stockCategory.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      code: true,
      parentId: true,
      sortOrder: true,
      isActive: true,
      _count: { select: { items: true, children: true } },
    },
  });
}

async function assertParent(parentId: number | null | undefined, selfId?: number) {
  if (parentId == null) return;
  if (parentId === selfId) throw unprocessable('Une catégorie ne peut pas être sa propre parente');
  const parent = await prisma.stockCategory.findUnique({ where: { id: parentId }, select: { id: true, parentId: true } });
  if (!parent) throw unprocessable('Catégorie parente introuvable');
  // Deux niveaux maximum (catégorie / sous-catégorie) : évite les cycles et reste lisible.
  if (parent.parentId !== null) throw unprocessable('Deux niveaux maximum : choisissez une catégorie principale comme parente');
}

export async function createCategory(input: CreateStockCategoryInput, userId: number | null) {
  await assertParent(input.parentId);
  return prisma.$transaction(async (tx) => {
    const category = await tx.stockCategory.create({ data: input });
    await recordAudit(tx, { entityType: 'CATEGORY', entityId: category.id, action: 'CREATED', userId, changes: input });
    return category;
  });
}

export async function updateCategory(id: number, input: UpdateStockCategoryInput, userId: number | null) {
  const before = await prisma.stockCategory.findUnique({ where: { id } });
  if (!before) throw notFound('Catégorie introuvable');
  await assertParent(input.parentId, id);
  if (input.parentId != null) {
    const hasChildren = await prisma.stockCategory.count({ where: { parentId: id } });
    if (hasChildren) throw unprocessable('Cette catégorie a des sous-catégories : elle ne peut pas devenir une sous-catégorie');
  }
  return prisma.$transaction(async (tx) => {
    const category = await tx.stockCategory.update({ where: { id }, data: input });
    await recordAudit(tx, { entityType: 'CATEGORY', entityId: id, action: 'UPDATED', userId, changes: diffChanges(before, input) });
    return category;
  });
}

/* ============================= Fournisseurs ============================= */

const supplierSelect = {
  id: true,
  name: true,
  code: true,
  contactName: true,
  phone: true,
  email: true,
  address: true,
  website: true,
  notes: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { items: true } },
} satisfies Prisma.SupplierSelect;

export function listSuppliers(query: { search?: string; includeInactive?: boolean }) {
  return prisma.supplier.findMany({
    where: {
      ...(query.includeInactive ? {} : { isActive: true }),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { code: { contains: query.search, mode: 'insensitive' } },
              { contactName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    orderBy: { name: 'asc' },
    select: supplierSelect,
  });
}

export async function getSupplier(id: number) {
  const supplier = await prisma.supplier.findUnique({
    where: { id },
    select: {
      ...supplierSelect,
      items: {
        select: {
          id: true,
          supplierRef: true,
          price: true,
          currency: true,
          leadTimeDays: true,
          isPreferred: true,
          item: { select: { id: true, sku: true, name: true, unit: true, archivedAt: true } },
        },
        orderBy: { item: { name: 'asc' } },
      },
    },
  });
  if (!supplier) throw notFound('Fournisseur introuvable');
  return supplier;
}

export async function createSupplier(input: CreateSupplierInput, userId: number | null) {
  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.create({ data: input, select: supplierSelect });
    await recordAudit(tx, { entityType: 'SUPPLIER', entityId: supplier.id, action: 'CREATED', userId, changes: input });
    return supplier;
  });
}

export async function updateSupplier(id: number, input: UpdateSupplierInput, userId: number | null) {
  const before = await prisma.supplier.findUnique({ where: { id } });
  if (!before) throw notFound('Fournisseur introuvable');
  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.update({ where: { id }, data: input, select: supplierSelect });
    const changes = diffChanges(before, input);
    const action = input.isActive === false ? 'DEACTIVATED' : input.isActive === true && !before.isActive ? 'REACTIVATED' : 'UPDATED';
    await recordAudit(tx, { entityType: 'SUPPLIER', entityId: id, action, userId, changes });
    return supplier;
  });
}

/* ========================= Magasins / emplacements ======================== */

const warehouseSelect = {
  id: true,
  name: true,
  code: true,
  type: true,
  description: true,
  isActive: true,
  location: { select: { id: true, name: true, code: true } },
  _count: { select: { bins: true } },
} satisfies Prisma.WarehouseSelect;

export async function listWarehouses(includeInactive = false) {
  const warehouses = await prisma.warehouse.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: { name: 'asc' },
    select: {
      ...warehouseSelect,
      bins: {
        where: includeInactive ? {} : { isActive: true },
        orderBy: { code: 'asc' },
        select: { id: true, code: true, zone: true, rack: true, shelf: true, bin: true, description: true, isActive: true },
      },
    },
  });
  return warehouses.map((warehouse) => ({
    ...warehouse,
    bins: warehouse.bins.map((bin) => ({ ...bin, label: formatBinLabel(warehouse.name, bin) })),
  }));
}

async function assertLocation(locationId: number | null | undefined) {
  if (locationId == null) return;
  const location = await prisma.location.findUnique({ where: { id: locationId }, select: { id: true } });
  if (!location) throw unprocessable('Lieu de l’hôtel introuvable');
}

export async function createWarehouse(input: CreateWarehouseInput, userId: number | null) {
  await assertLocation(input.locationId);
  return prisma.$transaction(async (tx) => {
    const warehouse = await tx.warehouse.create({ data: input, select: warehouseSelect });
    await recordAudit(tx, { entityType: 'WAREHOUSE', entityId: warehouse.id, action: 'CREATED', userId, changes: input });
    return warehouse;
  });
}

export async function updateWarehouse(id: number, input: UpdateWarehouseInput, userId: number | null) {
  const before = await prisma.warehouse.findUnique({ where: { id } });
  if (!before) throw notFound('Magasin introuvable');
  await assertLocation(input.locationId);
    if (input.isActive === false && before.isActive) {
    const onHand = await quantityOnHand({ bin: { warehouseId: id } });
    if (onHand > 0) throw conflict('Ce magasin contient encore du stock : transférez-le avant de le désactiver');
  }
  return prisma.$transaction(async (tx) => {
    const warehouse = await tx.warehouse.update({ where: { id }, data: input, select: warehouseSelect });
    await recordAudit(tx, { entityType: 'WAREHOUSE', entityId: id, action: 'UPDATED', userId, changes: diffChanges(before, input) });
    return warehouse;
  });
}

export async function createBin(warehouseId: number, input: CreateBinInput, userId: number | null) {
  const warehouse = await prisma.warehouse.findUnique({ where: { id: warehouseId }, select: { id: true, name: true, isActive: true } });
  if (!warehouse) throw notFound('Magasin introuvable');
  if (!warehouse.isActive) throw unprocessable('Ce magasin est désactivé');
  return prisma.$transaction(async (tx) => {
    const bin = await tx.stockBin.create({ data: { ...input, warehouseId } });
    await recordAudit(tx, { entityType: 'BIN', entityId: bin.id, action: 'CREATED', userId, changes: { warehouseId, ...input } });
    return { ...bin, label: formatBinLabel(warehouse.name, bin) };
  });
}

export async function updateBin(id: number, input: UpdateBinInput, userId: number | null) {
  const before = await prisma.stockBin.findUnique({ where: { id }, include: { warehouse: { select: { name: true } } } });
  if (!before) throw notFound('Emplacement introuvable');
  if (input.isActive === false) {
        const onHand = await quantityOnHand({ binId: id });
    if (onHand > 0) throw conflict('Cet emplacement contient encore du stock : transférez-le avant de le désactiver');
    const usedAsDefault = await prisma.stockItem.count({ where: { defaultBinId: id, archivedAt: null } });
    if (usedAsDefault > 0) {
      throw conflict(`Emplacement principal de ${usedAsDefault} article(s) : changez d’abord leur emplacement`);
    }
  }
  return prisma.$transaction(async (tx) => {
    const bin = await tx.stockBin.update({ where: { id }, data: input });
    await recordAudit(tx, { entityType: 'BIN', entityId: id, action: 'UPDATED', userId, changes: diffChanges(before, input) });
    return { ...bin, label: formatBinLabel(before.warehouse.name, bin) };
  });
}
