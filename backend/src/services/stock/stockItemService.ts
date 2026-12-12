// src/services/stock/stockItemService.ts
// Catalogue du magasin : fiches articles, références fournisseurs,
// compatibilité équipements, documents. Rien n'est supprimé : archivage.
import fs from 'fs';
import path from 'path';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { uploadDir } from '../../config/env';
import { conflict, notFound, unprocessable } from '../../utils/appError';
import { buildPageMeta } from '../../types/service.types';
import { DEFAULT_CURRENCY, formatBinLabel } from '../../types/stock.types';
import { diffChanges, recordAudit } from './stockAuditService';
import { lowStockItemIds, quantityOnHand, stockTotalsFor } from './stockMovementService';
import type {
  AddCompatibleAssetInput,
  CreateItemInput,
  ListItemsQuery,
  UpdateItemInput,
  UpsertItemSupplierInput,
} from '../../validators/stockValidators';

const MAX_PHOTOS = 10;

const binSelect = {
  id: true,
  code: true,
  zone: true,
  rack: true,
  shelf: true,
  bin: true,
  warehouse: { select: { id: true, name: true, code: true } },
} satisfies Prisma.StockBinSelect;

const listSelect = {
  id: true,
  sku: true,
  name: true,
  type: true,
  unit: true,
  brand: true,
  manufacturerRef: true,
  criticality: true,
  status: true,
  isStocked: true,
  isLotTracked: true,
  isSerialized: true,
  photos: true,
  unitCost: true,
  currency: true,
  archivedAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true, parent: { select: { id: true, name: true } } } },
  defaultBin: { select: binSelect },
  _count: { select: { suppliers: true, compatibleAssets: true } },
} satisfies Prisma.StockItemSelect;

const detailSelect = {
  ...listSelect,
  description: true,
  categoryId: true,
  defaultBinId: true,
  manufacturer: true,
  barcode: true,
  criticalityReason: true,
  minQty: true,
  maxQty: true,
  reorderPoint: true,
  safetyQty: true,
  leadTimeDays: true,
  notes: true,
  version: true,
  createdAt: true,
  createdBy: { select: { id: true, firstName: true, lastName: true } },
  updatedBy: { select: { id: true, firstName: true, lastName: true } },
  suppliers: {
    orderBy: [{ isPreferred: 'desc' }, { supplier: { name: 'asc' } }],
    select: {
      id: true,
      supplierRef: true,
      price: true,
      currency: true,
      minOrderQty: true,
      leadTimeDays: true,
      isPreferred: true,
      lastPurchasedAt: true,
      notes: true,
      supplier: { select: { id: true, name: true, phone: true, email: true, isActive: true } },
    },
  },
  compatibleAssets: {
    orderBy: { asset: { name: 'asc' } },
    select: {
      id: true,
      notes: true,
      createdAt: true,
      asset: { select: { id: true, name: true, code: true, category: true, icon: true } },
      verifiedBy: { select: { id: true, firstName: true, lastName: true } },
    },
  },
  documents: {
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      type: true,
      fileName: true,
      filePath: true,
      mimeType: true,
      fileSize: true,
      createdAt: true,
      uploadedBy: { select: { id: true, firstName: true, lastName: true } },
    },
  },
} satisfies Prisma.StockItemSelect;

type WithBin = { defaultBin: { code: string; zone: string | null; rack: string | null; shelf: string | null; bin: string | null; warehouse: { name: string } } | null };
const withBinLabel = <T extends WithBin>(item: T) => ({
  ...item,
  defaultBinLabel: item.defaultBin ? formatBinLabel(item.defaultBin.warehouse.name, item.defaultBin) : null,
});

/* ------------------------------ Lecture ------------------------------ */

export async function listItems(query: ListItemsQuery) {
  const lowStockIds = query.lowStock ? await lowStockItemIds() : null;
  const where: Prisma.StockItemWhereInput = {
    ...(lowStockIds ? { id: { in: lowStockIds } } : {}),
    ...(query.includeArchived ? {} : { archivedAt: null }),
    ...(query.type ? { type: query.type } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.criticality ? { criticality: query.criticality } : {}),
    // Une catégorie principale inclut ses sous-catégories.
    ...(query.categoryId
      ? { OR: [{ categoryId: query.categoryId }, { category: { parentId: query.categoryId } }] }
      : {}),
    ...(query.supplierId ? { suppliers: { some: { supplierId: query.supplierId } } } : {}),
    ...(query.assetId ? { compatibleAssets: { some: { assetId: query.assetId } } } : {}),
    ...(query.search
      ? {
          AND: [
            {
              OR: [
                { name: { contains: query.search, mode: 'insensitive' } },
                { sku: { contains: query.search, mode: 'insensitive' } },
                { barcode: { equals: query.search } },
                { manufacturerRef: { contains: query.search, mode: 'insensitive' } },
                { brand: { contains: query.search, mode: 'insensitive' } },
                { suppliers: { some: { supplierRef: { contains: query.search, mode: 'insensitive' } } } },
              ],
            },
          ],
        }
      : {}),
  };

   // Magasin : article rangé par défaut dans ce magasin OU y ayant du stock.
  if (query.warehouseId) {
    const existing = where.AND ? (Array.isArray(where.AND) ? where.AND : [where.AND]) : [];
    where.AND = [
      ...existing,
      {
        OR: [
          { defaultBin: { warehouseId: query.warehouseId } },
          { balances: { some: { quantity: { gt: 0 }, bin: { warehouseId: query.warehouseId } } } },
        ],
      },
    ];
  }

  // « Critique » d'abord quand on trie par criticité (ordre métier, pas alphabétique).
  const orderBy: Prisma.StockItemOrderByWithRelationInput[] =
    query.sortBy === 'criticality'
      ? [{ criticality: query.sortOrder === 'asc' ? 'asc' : 'desc' }, { name: 'asc' }]
      : [{ [query.sortBy]: query.sortOrder }];

  const [total, items] = await prisma.$transaction([
    prisma.stockItem.count({ where }),
    prisma.stockItem.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: listSelect,
    }),
  ]);
 const totals = await stockTotalsFor(items.map((item) => item.id));
  return {
    items: items.map((item) => ({
      ...withBinLabel(item),
      stock: totals.get(item.id) ?? { available: 0, quarantine: 0 },
    })),
    meta: buildPageMeta(query.page, query.limit, total),
  };
}

export async function getItem(id: number) {
  const item = await prisma.stockItem.findUnique({ where: { id }, select: detailSelect });
  if (!item) throw notFound('Article introuvable');
  return withBinLabel(item);
}

/* ---------------------------- Validations ---------------------------- */

async function assertReferences(input: { categoryId?: number | null; defaultBinId?: number | null }) {
  if (input.categoryId != null) {
    const category = await prisma.stockCategory.findUnique({ where: { id: input.categoryId }, select: { isActive: true } });
    if (!category) throw unprocessable('Catégorie introuvable');
    if (!category.isActive) throw unprocessable('Cette catégorie est désactivée');
  }
  if (input.defaultBinId != null) {
    const bin = await prisma.stockBin.findUnique({
      where: { id: input.defaultBinId },
      select: { isActive: true, warehouse: { select: { isActive: true } } },
    });
    if (!bin) throw unprocessable('Emplacement introuvable');
    if (!bin.isActive || !bin.warehouse.isActive) throw unprocessable('Cet emplacement ou son magasin est désactivé');
  }
}

/** Règles métier selon le type d'article (les champs ne s'appliquent pas à tous). */
function normalizeByType<T extends { type?: string; isStocked?: boolean; isSerialized?: boolean; isLotTracked?: boolean }>(input: T): T {
  const result = { ...input };
  // Un article sérialisé (outil suivi à l'unité) ne se gère pas par lot.
  if (result.isSerialized && result.isLotTracked) {
    throw unprocessable('Un article suivi par numéro de série ne peut pas être géré par lot');
  }
  return result;
}

/* ----------------------------- Écriture ------------------------------ */

export async function createItem(input: CreateItemInput, userId: number | null) {
  const data = normalizeByType(input);
  await assertReferences(data);
  return prisma.$transaction(async (tx) => {
    const item = await tx.stockItem.create({
      data: {
        ...data,
        currency: data.currency ?? DEFAULT_CURRENCY,
        createdById: userId,
        updatedById: userId,
      },
      select: { id: true },
    });
    await recordAudit(tx, { entityType: 'ITEM', entityId: item.id, action: 'CREATED', userId, changes: { ...data } });
    return item;
  }).then((item) => getItem(item.id));
}

export async function updateItem(id: number, input: UpdateItemInput, userId: number | null) {
  const before = await prisma.stockItem.findUnique({ where: { id } });
  if (!before) throw notFound('Article introuvable');
  if (before.archivedAt) throw unprocessable('Article archivé : restaurez-le avant de le modifier');

  const { version, ...patch } = input;
  const data = normalizeByType({
    ...patch,
    type: patch.type ?? before.type,
    isSerialized: patch.isSerialized ?? before.isSerialized,
    isLotTracked: patch.isLotTracked ?? before.isLotTracked,
  });
  await assertReferences(patch);

  await prisma.$transaction(async (tx) => {
    // Verrou optimiste : si quelqu'un a modifié la fiche entre-temps, on refuse
    // au lieu d'écraser silencieusement sa modification.
    const updated = await tx.stockItem.updateMany({
      where: { id, version },
      data: { ...data, updatedById: userId, version: { increment: 1 } },
    });
    if (updated.count === 0) {
      throw conflict('Cette fiche vient d’être modifiée par quelqu’un d’autre : rechargez-la avant d’enregistrer');
    }
    await recordAudit(tx, { entityType: 'ITEM', entityId: id, action: 'UPDATED', userId, changes: diffChanges(before, patch) });
  });
  return getItem(id);
}

export async function archiveItem(id: number, userId: number | null) {
  const item = await prisma.stockItem.findUnique({ where: { id }, select: { archivedAt: true } });
  if (!item) throw notFound('Article introuvable');
  if (item.archivedAt) throw unprocessable('Article déjà archivé');
   const onHand = await quantityOnHand({ itemId: id });
  if (onHand > 0) {
    throw conflict(`Il reste ${onHand.toLocaleString('fr-FR')} en stock : sortez, transférez ou rebutez ce stock avant d’archiver`);
  }
  const loansOut = await prisma.stockToolLoan.count({ where: { itemId: id, status: 'OUT' } });
  if (loansOut > 0) throw conflict(`${loansOut} prêt(s) d’outil en cours : récupérez l’outil avant d’archiver`);
  await prisma.$transaction(async (tx) => {
    await tx.stockItem.update({
      where: { id },
      data: { archivedAt: new Date(), status: 'INACTIVE', updatedById: userId, version: { increment: 1 } },
    });
    await recordAudit(tx, { entityType: 'ITEM', entityId: id, action: 'ARCHIVED', userId });
  });
  return getItem(id);
}

export async function restoreItem(id: number, userId: number | null) {
  const item = await prisma.stockItem.findUnique({ where: { id }, select: { archivedAt: true } });
  if (!item) throw notFound('Article introuvable');
  if (!item.archivedAt) throw unprocessable('Cet article n’est pas archivé');
  await prisma.$transaction(async (tx) => {
    await tx.stockItem.update({
      where: { id },
      data: { archivedAt: null, status: 'ACTIVE', updatedById: userId, version: { increment: 1 } },
    });
    await recordAudit(tx, { entityType: 'ITEM', entityId: id, action: 'RESTORED', userId });
  });
  return getItem(id);
}

/* ---------------------- Références fournisseurs ---------------------- */

export async function upsertItemSupplier(itemId: number, input: UpsertItemSupplierInput, userId: number | null) {
  const [item, supplier] = await Promise.all([
    prisma.stockItem.findUnique({ where: { id: itemId }, select: { id: true } }),
    prisma.supplier.findUnique({ where: { id: input.supplierId }, select: { id: true, isActive: true, name: true } }),
  ]);
  if (!item) throw notFound('Article introuvable');
  if (!supplier) throw unprocessable('Fournisseur introuvable');
  if (!supplier.isActive) throw unprocessable('Ce fournisseur est désactivé');

  await prisma.$transaction(async (tx) => {
    // Un seul fournisseur principal par article.
    if (input.isPreferred) {
      await tx.stockItemSupplier.updateMany({ where: { itemId, NOT: { supplierId: input.supplierId } }, data: { isPreferred: false } });
    }
    await tx.stockItemSupplier.upsert({
      where: { itemId_supplierId: { itemId, supplierId: input.supplierId } },
      create: { ...input, itemId, currency: input.currency ?? DEFAULT_CURRENCY },
      update: { ...input },
    });
    await recordAudit(tx, {
      entityType: 'ITEM',
      entityId: itemId,
      action: 'SUPPLIER_LINKED',
      userId,
      changes: { supplier: supplier.name, ...input },
    });
  });
  return getItem(itemId);
}

export async function removeItemSupplier(itemId: number, supplierId: number, userId: number | null) {
  const link = await prisma.stockItemSupplier.findUnique({
    where: { itemId_supplierId: { itemId, supplierId } },
    select: { id: true, supplier: { select: { name: true } } },
  });
  if (!link) throw notFound('Ce fournisseur n’est pas lié à l’article');
  await prisma.$transaction(async (tx) => {
    await tx.stockItemSupplier.delete({ where: { id: link.id } });
    await recordAudit(tx, { entityType: 'ITEM', entityId: itemId, action: 'SUPPLIER_UNLINKED', userId, changes: { supplier: link.supplier.name } });
  });
  return getItem(itemId);
}

/* --------------------- Compatibilité équipements --------------------- */

export async function addCompatibleAsset(itemId: number, input: AddCompatibleAssetInput, userId: number | null) {
  const [item, asset] = await Promise.all([
    prisma.stockItem.findUnique({ where: { id: itemId }, select: { id: true } }),
    prisma.maintenanceAsset.findUnique({ where: { id: input.assetId }, select: { id: true, name: true } }),
  ]);
  if (!item) throw notFound('Article introuvable');
  if (!asset) throw unprocessable('Équipement introuvable');
  const exists = await prisma.stockItemAsset.findUnique({ where: { itemId_assetId: { itemId, assetId: input.assetId } } });
  if (exists) throw conflict('Cette compatibilité est déjà enregistrée');

  await prisma.$transaction(async (tx) => {
    // La personne qui enregistre la compatibilité en est le vérificateur (traçabilité).
    await tx.stockItemAsset.create({ data: { itemId, assetId: input.assetId, notes: input.notes, verifiedById: userId } });
    await recordAudit(tx, { entityType: 'ITEM', entityId: itemId, action: 'ASSET_LINKED', userId, changes: { asset: asset.name, notes: input.notes } });
  });
  return getItem(itemId);
}

export async function removeCompatibleAsset(itemId: number, assetId: number, userId: number | null) {
  const link = await prisma.stockItemAsset.findUnique({
    where: { itemId_assetId: { itemId, assetId } },
    select: { id: true, asset: { select: { name: true } } },
  });
  if (!link) throw notFound('Compatibilité introuvable');
  await prisma.$transaction(async (tx) => {
    await tx.stockItemAsset.delete({ where: { id: link.id } });
    await recordAudit(tx, { entityType: 'ITEM', entityId: itemId, action: 'ASSET_UNLINKED', userId, changes: { asset: link.asset.name } });
  });
  return getItem(itemId);
}

/* ------------------------ Photos et documents ------------------------ */

const removeUploadedFile = (filePath: string) => {
  const fileName = path.basename(filePath);
  fs.promises.unlink(path.join(__dirname, '../../../', uploadDir, fileName)).catch(() => undefined);
};

export async function addPhoto(itemId: number, url: string, userId: number | null) {
  const item = await prisma.stockItem.findUnique({ where: { id: itemId }, select: { photos: true } });
  if (!item) throw notFound('Article introuvable');
  if (item.photos.length >= MAX_PHOTOS) throw unprocessable(`${MAX_PHOTOS} photos maximum par article`);
  await prisma.$transaction(async (tx) => {
    await tx.stockItem.update({ where: { id: itemId }, data: { photos: { push: url }, updatedById: userId, version: { increment: 1 } } });
    await recordAudit(tx, { entityType: 'ITEM', entityId: itemId, action: 'PHOTO_ADDED', userId });
  });
  return getItem(itemId);
}

export async function removePhoto(itemId: number, url: string, userId: number | null) {
  const item = await prisma.stockItem.findUnique({ where: { id: itemId }, select: { photos: true } });
  if (!item) throw notFound('Article introuvable');
  if (!item.photos.includes(url)) throw notFound('Photo introuvable');
  await prisma.$transaction(async (tx) => {
    await tx.stockItem.update({
      where: { id: itemId },
      data: { photos: item.photos.filter((photo) => photo !== url), updatedById: userId, version: { increment: 1 } },
    });
    await recordAudit(tx, { entityType: 'ITEM', entityId: itemId, action: 'PHOTO_REMOVED', userId });
  });
  removeUploadedFile(url);
  return getItem(itemId);
}

export async function addDocument(
  itemId: number,
  file: { filename: string; originalname: string; mimetype: string; size: number },
  type: string,
  userId: number | null,
) {
  const item = await prisma.stockItem.findUnique({ where: { id: itemId }, select: { id: true } });
  if (!item) throw notFound('Article introuvable');
  await prisma.$transaction(async (tx) => {
    await tx.stockItemDocument.create({
      data: {
        itemId,
        type,
        fileName: file.originalname.slice(0, 200),
        filePath: `/${uploadDir}/${file.filename}`,
        mimeType: file.mimetype,
        fileSize: file.size,
        uploadedById: userId,
      },
    });
    await recordAudit(tx, { entityType: 'ITEM', entityId: itemId, action: 'DOCUMENT_ADDED', userId, changes: { type, fileName: file.originalname } });
  });
  return getItem(itemId);
}

export async function removeDocument(itemId: number, documentId: number, userId: number | null) {
  const document = await prisma.stockItemDocument.findFirst({ where: { id: documentId, itemId } });
  if (!document) throw notFound('Document introuvable');
  await prisma.$transaction(async (tx) => {
    await tx.stockItemDocument.delete({ where: { id: documentId } });
    await recordAudit(tx, { entityType: 'ITEM', entityId: itemId, action: 'DOCUMENT_REMOVED', userId, changes: { type: document.type, fileName: document.fileName } });
  });
  removeUploadedFile(document.filePath);
  return getItem(itemId);
}
