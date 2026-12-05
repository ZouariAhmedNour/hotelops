// src/controllers/stockController.ts
// Magasin de maintenance — PR 1 : catalogue et référentiels.
import fs from 'fs';
import { Response } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middleware/auth';
import { hasStockCapability, stockCapabilitiesFor } from '../config/stockPermissions';
import { uploadDir } from '../config/env';
import * as itemService from '../services/stock/stockItemService';
import * as settingsService from '../services/stock/stockSettingsService';
import { listAudit } from '../services/stock/stockAuditService';
import {
  addCompatibleAssetSchema,
  auditQuerySchema,
  createBinSchema,
  createCategorySchema,
  createItemSchema,
  createSupplierSchema,
  createWarehouseSchema,
  documentMetaSchema,
  listItemsQuerySchema,
  listSuppliersQuerySchema,
  updateBinSchema,
  updateCategorySchema,
  updateItemSchema,
  updateSupplierSchema,
  updateWarehouseSchema,
  upsertItemSupplierSchema,
} from '../validators/stockValidators';
import {
  DEFAULT_CURRENCY,
  STOCK_CRITICALITIES,
  STOCK_DOCUMENT_TYPES,
  STOCK_ITEM_STATUSES,
  STOCK_ITEM_TYPES,
  STOCK_UNITS,
  WAREHOUSE_TYPES,
} from '../types/stock.types';
import { parseBody, parseId, parseQuery } from '../utils/validate';
import { currentUserId } from '../utils/requestUser';
import { unprocessable } from '../utils/appError';
import { success } from '../utils/response';

const includeInactiveQuery = z.object({ includeInactive: z.enum(['true', 'false']).optional() });

/**
 * Les prix d'achat ne sont visibles que des rôles ayant VIEW_COSTS :
 * on les retire de la réponse côté serveur (pas seulement masqués à l'écran).
 */
function stripCosts<T>(req: AuthRequest, payload: T): T {
  if (hasStockCapability(req.user?.roleCode, 'VIEW_COSTS')) return payload;
  const clean = (item: Record<string, unknown>) => {
    const copy: Record<string, unknown> = { ...item, unitCost: null };
    if (Array.isArray(copy.suppliers)) {
      copy.suppliers = (copy.suppliers as Record<string, unknown>[]).map((link) => ({ ...link, price: null }));
    }
    return copy;
  };
  if (payload && typeof payload === 'object' && 'items' in (payload as object)) {
    const page = payload as unknown as { items: Record<string, unknown>[] };
    return { ...page, items: page.items.map(clean) } as unknown as T;
  }
  return clean(payload as unknown as Record<string, unknown>) as unknown as T;
}

/* ------------------------- Méta / permissions ------------------------ */

export async function meta(req: AuthRequest, res: Response): Promise<void> {
  success(res, {
    capabilities: stockCapabilitiesFor(req.user?.roleCode),
    currency: DEFAULT_CURRENCY,
    itemTypes: STOCK_ITEM_TYPES,
    units: STOCK_UNITS,
    criticalities: STOCK_CRITICALITIES,
    statuses: STOCK_ITEM_STATUSES,
    warehouseTypes: WAREHOUSE_TYPES,
    documentTypes: STOCK_DOCUMENT_TYPES,
  });
}

/* ------------------------------ Articles ----------------------------- */

export async function listItems(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(listItemsQuerySchema, req.query);
  success(res, stripCosts(req, await itemService.listItems(query)));
}

export async function getItem(req: AuthRequest, res: Response): Promise<void> {
  success(res, stripCosts(req, await itemService.getItem(parseId(req.params.id))));
}

export async function createItem(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(createItemSchema, req.body);
  success(res, await itemService.createItem(data, currentUserId(req)), 'Article créé', 201);
}

export async function updateItem(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(updateItemSchema, req.body);
  success(res, await itemService.updateItem(parseId(req.params.id), data, currentUserId(req)), 'Article mis à jour');
}

export async function archiveItem(req: AuthRequest, res: Response): Promise<void> {
  success(res, await itemService.archiveItem(parseId(req.params.id), currentUserId(req)), 'Article archivé');
}

export async function restoreItem(req: AuthRequest, res: Response): Promise<void> {
  success(res, await itemService.restoreItem(parseId(req.params.id), currentUserId(req)), 'Article restauré');
}

export async function upsertItemSupplier(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(upsertItemSupplierSchema, req.body);
  success(res, await itemService.upsertItemSupplier(parseId(req.params.id), data, currentUserId(req)), 'Fournisseur enregistré');
}

export async function removeItemSupplier(req: AuthRequest, res: Response): Promise<void> {
  const item = await itemService.removeItemSupplier(
    parseId(req.params.id),
    parseId(req.params.supplierId, 'supplierId'),
    currentUserId(req),
  );
  success(res, item, 'Fournisseur retiré');
}

export async function addCompatibleAsset(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(addCompatibleAssetSchema, req.body);
  success(res, await itemService.addCompatibleAsset(parseId(req.params.id), data, currentUserId(req)), 'Compatibilité ajoutée');
}

export async function removeCompatibleAsset(req: AuthRequest, res: Response): Promise<void> {
  const item = await itemService.removeCompatibleAsset(
    parseId(req.params.id),
    parseId(req.params.assetId, 'assetId'),
    currentUserId(req),
  );
  success(res, item, 'Compatibilité retirée');
}

export async function addPhoto(req: AuthRequest, res: Response): Promise<void> {
  if (!req.file) throw unprocessable('Aucune image reçue');
  if (!req.file.mimetype.startsWith('image/')) {
    await fs.promises.unlink(req.file.path).catch(() => undefined);
    throw unprocessable('Seules les images (JPEG, PNG, WebP, HEIC) sont acceptées');
  }
  const item = await itemService.addPhoto(parseId(req.params.id), `/${uploadDir}/${req.file.filename}`, currentUserId(req));
  success(res, item, 'Photo ajoutée', 201);
}

export async function removePhoto(req: AuthRequest, res: Response): Promise<void> {
  const { url } = parseBody(z.object({ url: z.string().trim().min(1).max(500) }), req.body);
  success(res, await itemService.removePhoto(parseId(req.params.id), url, currentUserId(req)), 'Photo supprimée');
}

export async function addDocument(req: AuthRequest, res: Response): Promise<void> {
  if (!req.file) throw unprocessable('Aucun fichier reçu');
  const { type } = parseBody(documentMetaSchema, req.body ?? {});
  const item = await itemService.addDocument(parseId(req.params.id), req.file, type, currentUserId(req));
  success(res, item, 'Document ajouté', 201);
}

export async function removeDocument(req: AuthRequest, res: Response): Promise<void> {
  const item = await itemService.removeDocument(
    parseId(req.params.id),
    parseId(req.params.documentId, 'documentId'),
    currentUserId(req),
  );
  success(res, item, 'Document supprimé');
}

/* ----------------------------- Catégories ---------------------------- */

export async function listCategories(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(includeInactiveQuery, req.query);
  success(res, await settingsService.listCategories(query.includeInactive === 'true'));
}

export async function createCategory(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(createCategorySchema, req.body);
  success(res, await settingsService.createCategory(data, currentUserId(req)), 'Catégorie créée', 201);
}

export async function updateCategory(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(updateCategorySchema, req.body);
  success(res, await settingsService.updateCategory(parseId(req.params.id), data, currentUserId(req)), 'Catégorie mise à jour');
}

/* ----------------------------- Fournisseurs -------------------------- */

export async function listSuppliers(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(listSuppliersQuerySchema, req.query);
  success(res, await settingsService.listSuppliers(query));
}

export async function getSupplier(req: AuthRequest, res: Response): Promise<void> {
  const supplier = await settingsService.getSupplier(parseId(req.params.id));
  const canSeeCosts = hasStockCapability(req.user?.roleCode, 'VIEW_COSTS');
  success(res, canSeeCosts ? supplier : { ...supplier, items: supplier.items.map((link) => ({ ...link, price: null })) });
}

export async function createSupplier(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(createSupplierSchema, req.body);
  success(res, await settingsService.createSupplier(data, currentUserId(req)), 'Fournisseur créé', 201);
}

export async function updateSupplier(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(updateSupplierSchema, req.body);
  success(res, await settingsService.updateSupplier(parseId(req.params.id), data, currentUserId(req)), 'Fournisseur mis à jour');
}

/* ------------------------- Magasins / emplacements ------------------- */

export async function listWarehouses(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(includeInactiveQuery, req.query);
  success(res, await settingsService.listWarehouses(query.includeInactive === 'true'));
}

export async function createWarehouse(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(createWarehouseSchema, req.body);
  success(res, await settingsService.createWarehouse(data, currentUserId(req)), 'Magasin créé', 201);
}

export async function updateWarehouse(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(updateWarehouseSchema, req.body);
  success(res, await settingsService.updateWarehouse(parseId(req.params.id), data, currentUserId(req)), 'Magasin mis à jour');
}

export async function createBin(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(createBinSchema, req.body);
  success(res, await settingsService.createBin(parseId(req.params.id), data, currentUserId(req)), 'Emplacement créé', 201);
}

export async function updateBin(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(updateBinSchema, req.body);
  success(res, await settingsService.updateBin(parseId(req.params.binId, 'binId'), data, currentUserId(req)), 'Emplacement mis à jour');
}

/* -------------------------------- Audit ------------------------------ */

export async function audit(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(auditQuerySchema, req.query);
  success(res, await listAudit(query));
}
