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
import * as movementService from '../services/stock/stockMovementService';
import * as workOrderService from '../services/stock/stockWorkOrderService';
import * as toolService from '../services/stock/stockToolService';
import * as purchaseService from '../services/stock/stockPurchaseService';
import * as countService from '../services/stock/stockCountService';
import * as reportService from '../services/stock/stockReportService';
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
  adjustSchema,
  issueSchema,
  listMovementsQuerySchema,
  quarantineSchema,
  receiptSchema,
  releaseSchema,
  returnSchema,
  reverseSchema,
  scrapSchema,
  transferSchema,
  addEquivalentSchema,
  assetCostsQuerySchema,
  cancelReservationSchema,
  createReservationSchema,
  listReservationsQuerySchema,
  ticketLookupQuerySchema,
  createInspectionSchema,
  extendLoanSchema,
  lendToolSchema,
  listLoansQuerySchema,
  lostToolSchema,
  returnToolSchema,
  approveOrderSchema,
  cancelRequestSchema,
  closeOrderSchema,
  createPurchaseOrderSchema,
  createPurchaseRequestSchema,
  decideRequestSchema,
  listPurchaseOrdersQuerySchema,
  listPurchaseRequestsQuerySchema,
  markSentSchema,
  orderFromRequestsSchema,
  receiveOrderSchema,
  requestsFromSuggestionsSchema,
  updatePurchaseOrderSchema,
  addCountLineSchema,
  assignCountSchema,
  cancelCountSchema,
  countLinesQuerySchema,
  countVersionSchema,
  createCountSchema,
  enterCountSchema,
  listCountsQuerySchema,
  reportQuerySchema,
} from '../validators/stockValidators';
import {
  DEFAULT_CURRENCY,
  STOCK_CRITICALITIES,
  STOCK_DOCUMENT_TYPES,
  STOCK_ITEM_STATUSES,
  STOCK_ITEM_TYPES,
  STOCK_UNITS,
  WAREHOUSE_TYPES,
  ADJUSTMENT_REASONS,
  ISSUE_REASONS,
  QUARANTINE_REASONS,
  SCRAP_REASONS,
  STOCK_MOVEMENT_TYPES,
  STOCK_REPORT_TYPES,
} from '../types/stock.types';
import { parseBody, parseId, parseQuery } from '../utils/validate';
import { currentUserId } from '../utils/requestUser';
import { unprocessable } from '../utils/appError';
import { success } from '../utils/response';
import { removeStoredFile, storedFilePath } from '../utils/storedFiles';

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
    userId: currentUserId(req),
    currency: DEFAULT_CURRENCY,
    itemTypes: STOCK_ITEM_TYPES,
    units: STOCK_UNITS,
    criticalities: STOCK_CRITICALITIES,
    statuses: STOCK_ITEM_STATUSES,
    warehouseTypes: WAREHOUSE_TYPES,
    documentTypes: STOCK_DOCUMENT_TYPES,
     movementTypes: STOCK_MOVEMENT_TYPES,
    issueReasons: ISSUE_REASONS,
    adjustmentReasons: ADJUSTMENT_REASONS,
    scrapReasons: SCRAP_REASONS,
    quarantineReasons: QUARANTINE_REASONS,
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
    await removeStoredFile(req.file.path);
    throw unprocessable('Seules les images (JPEG, PNG, WebP, HEIC) sont acceptées');
  }
  const item = await itemService.addPhoto(parseId(req.params.id), storedFilePath(req.file), currentUserId(req));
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



/* ===================== PR 2 : quantités et mouvements ===================== */

export async function itemStock(req: AuthRequest, res: Response): Promise<void> {
  const stock = await movementService.getItemStock(parseId(req.params.id));
  success(res, { ...stock, recentMovements: stripCosts(req, { items: stock.recentMovements }).items });
}

export async function itemLots(req: AuthRequest, res: Response): Promise<void> {
  success(res, await movementService.listItemLots(parseId(req.params.id)));
}

export async function listMovements(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(listMovementsQuerySchema, req.query);
  success(res, stripCosts(req, await movementService.listMovements(query)));
}

export async function getMovement(req: AuthRequest, res: Response): Promise<void> {
  success(res, stripCosts(req, await movementService.getMovement(parseId(req.params.id))));
}

export async function receive(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(receiptSchema, req.body);
  const result = await movementService.receive(data, currentUserId(req));
  success(res, { ...result, movements: stripCosts(req, { items: result.movements }).items }, 'Réception enregistrée', 201);
}

export async function issue(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(issueSchema, req.body);
  success(res, stripCosts(req, await movementService.issue(data, currentUserId(req))), 'Sortie enregistrée', 201);
}

export async function returnToStock(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(returnSchema, req.body);
  success(res, stripCosts(req, await movementService.returnToStock(data, currentUserId(req))), 'Retour enregistré', 201);
}

export async function transfer(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(transferSchema, req.body);
  success(res, stripCosts(req, await movementService.transfer(data, currentUserId(req))), 'Transfert enregistré', 201);
}

export async function adjust(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(adjustSchema, req.body);
  success(res, stripCosts(req, await movementService.adjust(data, currentUserId(req))), 'Ajustement enregistré', 201);
}

export async function quarantine(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(quarantineSchema, req.body);
  success(res, stripCosts(req, await movementService.quarantine(data, currentUserId(req))), 'Mis en quarantaine', 201);
}

export async function release(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(releaseSchema, req.body);
  success(res, stripCosts(req, await movementService.release(data, currentUserId(req))), 'Libéré de la quarantaine', 201);
}

export async function scrap(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(scrapSchema, req.body);
  success(res, stripCosts(req, await movementService.scrap(data, currentUserId(req))), 'Mise au rebut enregistrée', 201);
}

export async function reverseMovement(req: AuthRequest, res: Response): Promise<void> {
  const { notes } = parseBody(reverseSchema, req.body);
  success(res, stripCosts(req, await movementService.reverse(parseId(req.params.id), notes, currentUserId(req))), 'Mouvement annulé', 201);
}

/* ===================== PR 3 : pièces des ordres de travail ===================== */

const canSeeCosts = (req: AuthRequest) => hasStockCapability(req.user?.roleCode, 'VIEW_COSTS');

export async function lookupTicket(req: AuthRequest, res: Response): Promise<void> {
  const { number } = parseQuery(ticketLookupQuerySchema, req.query);
  success(res, await workOrderService.lookupTicket(number));
}

export async function ticketParts(req: AuthRequest, res: Response): Promise<void> {
  success(res, await workOrderService.getTicketParts(parseId(req.params.id), canSeeCosts(req)));
}

export async function closeTicketParts(req: AuthRequest, res: Response): Promise<void> {
  const ticketId = parseId(req.params.id);
  const released = await workOrderService.closeTicketParts(ticketId, currentUserId(req));
  success(res, { released, parts: await workOrderService.getTicketParts(ticketId, canSeeCosts(req)) }, 'Pièces du ticket clôturées');
}

export async function listReservations(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(listReservationsQuerySchema, req.query);
  success(res, await workOrderService.listReservations(query));
}

export async function createReservation(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(createReservationSchema, req.body);
  success(res, await workOrderService.reserve(data, currentUserId(req)), 'Pièce réservée', 201);
}

export async function cancelReservation(req: AuthRequest, res: Response): Promise<void> {
  const { reason } = parseBody(cancelReservationSchema, req.body);
  const canManageOthers = hasStockCapability(req.user?.roleCode, 'MOVE_STOCK');
  success(res, await workOrderService.cancelReservation(parseId(req.params.id), reason, currentUserId(req), canManageOthers), 'Réservation annulée');
}

export async function listEquivalents(req: AuthRequest, res: Response): Promise<void> {
  success(res, await workOrderService.listEquivalents(parseId(req.params.id)));
}

export async function addEquivalent(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(addEquivalentSchema, req.body);
  success(res, await workOrderService.addEquivalent(parseId(req.params.id), data, currentUserId(req)), 'Équivalence enregistrée', 201);
}

export async function removeEquivalent(req: AuthRequest, res: Response): Promise<void> {
  success(
    res,
    await workOrderService.removeEquivalent(parseId(req.params.id), parseId(req.params.equivalentId), currentUserId(req)),
    'Équivalence retirée',
  );
}

export async function assetCosts(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(assetCostsQuerySchema, req.query);
  success(res, await workOrderService.assetCosts(query));
}

/* ===================== PR 4 : outillage ===================== */

/** Les responsables gèrent les prêts de tout le monde ; un technicien, les siens. */
const managesAllLoans = (req: AuthRequest) => hasStockCapability(req.user?.roleCode, 'MOVE_STOCK');

export async function listTools(_req: AuthRequest, res: Response): Promise<void> {
  success(res, await toolService.listTools());
}

export async function dueInspections(_req: AuthRequest, res: Response): Promise<void> {
  success(res, await toolService.dueInspections());
}

export async function listBorrowers(_req: AuthRequest, res: Response): Promise<void> {
  success(res, await toolService.listBorrowers());
}

export async function listLoans(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(listLoansQuerySchema, req.query);
  success(res, await toolService.listLoans(query, currentUserId(req)));
}

export async function lendTool(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(lendToolSchema, req.body);
  success(res, await toolService.lend(data, currentUserId(req), managesAllLoans(req)), 'Outil prêté', 201);
}

export async function returnTool(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(returnToolSchema, req.body);
  success(res, await toolService.returnLoan(parseId(req.params.id), data, currentUserId(req), managesAllLoans(req)), 'Outil rendu');
}

export async function declareToolLost(req: AuthRequest, res: Response): Promise<void> {
  const { notes } = parseBody(lostToolSchema, req.body);
  success(res, await toolService.declareLost(parseId(req.params.id), notes, currentUserId(req)), 'Outil déclaré perdu');
}

export async function extendLoan(req: AuthRequest, res: Response): Promise<void> {
  const { dueAt } = parseBody(extendLoanSchema, req.body);
  success(res, await toolService.extendLoan(parseId(req.params.id), dueAt, currentUserId(req)), 'Prêt prolongé');
}

export async function listInspections(req: AuthRequest, res: Response): Promise<void> {
  success(res, await toolService.listInspections(parseId(req.params.id)));
}

export async function createInspection(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(createInspectionSchema, req.body);
  success(res, await toolService.createInspection(parseId(req.params.id), data, currentUserId(req)), 'Contrôle enregistré', 201);
}

/* ===================== PR 5 : réapprovisionnement et achats ===================== */

export async function purchaseSuggestions(_req: AuthRequest, res: Response): Promise<void> {
  success(res, await purchaseService.listSuggestions());
}

export async function listPurchaseRequests(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(listPurchaseRequestsQuerySchema, req.query);
  success(res, await purchaseService.listRequests(query, currentUserId(req)));
}

export async function createPurchaseRequest(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(createPurchaseRequestSchema, req.body);
  success(res, await purchaseService.createRequest(data, currentUserId(req)), 'Demande d’achat créée', 201);
}

export async function requestsFromSuggestions(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(requestsFromSuggestionsSchema, req.body);
  success(res, await purchaseService.createRequestsFromSuggestions(data, currentUserId(req)), 'Demandes d’achat créées', 201);
}

export async function decidePurchaseRequest(req: AuthRequest, res: Response): Promise<void> {
  const { decision, note } = parseBody(decideRequestSchema, req.body);
  success(res, await purchaseService.decideRequest(parseId(req.params.id), decision, note, currentUserId(req)), 'Décision enregistrée');
}

export async function cancelPurchaseRequest(req: AuthRequest, res: Response): Promise<void> {
  const { note } = parseBody(cancelRequestSchema, req.body);
  const canManageAll = hasStockCapability(req.user?.roleCode, 'MANAGE_PURCHASES');
  success(res, await purchaseService.cancelRequest(parseId(req.params.id), note, currentUserId(req), canManageAll), 'Demande annulée');
}

export async function listPurchaseOrders(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(listPurchaseOrdersQuerySchema, req.query);
  success(res, await purchaseService.listOrders(query));
}

export async function getPurchaseOrder(req: AuthRequest, res: Response): Promise<void> {
  success(res, await purchaseService.getOrder(parseId(req.params.id)));
}

export async function createPurchaseOrder(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(createPurchaseOrderSchema, req.body);
  success(res, await purchaseService.createOrder(data, currentUserId(req)), 'Bon de commande créé', 201);
}

export async function updatePurchaseOrder(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(updatePurchaseOrderSchema, req.body);
  success(res, await purchaseService.updateOrder(parseId(req.params.id), data, currentUserId(req)), 'Bon de commande modifié');
}

export async function orderFromRequests(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(orderFromRequestsSchema, req.body);
  success(res, await purchaseService.orderFromRequests(data, currentUserId(req)), 'Bon de commande créé', 201);
}

export async function approvePurchaseOrder(req: AuthRequest, res: Response): Promise<void> {
  const { version } = parseBody(approveOrderSchema, req.body);
  success(res, await purchaseService.approveOrder(parseId(req.params.id), version, currentUserId(req)), 'Bon de commande validé');
}

export async function markPurchaseOrderSent(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(markSentSchema, req.body ?? {});
  success(res, await purchaseService.markSent(parseId(req.params.id), data, currentUserId(req)), 'Bon de commande marqué comme envoyé');
}

export async function cancelPurchaseOrder(req: AuthRequest, res: Response): Promise<void> {
  const { reason } = parseBody(closeOrderSchema, req.body);
  success(res, await purchaseService.cancelOrder(parseId(req.params.id), reason, currentUserId(req)), 'Bon de commande annulé');
}

export async function closePurchaseOrder(req: AuthRequest, res: Response): Promise<void> {
  const { reason } = parseBody(closeOrderSchema, req.body);
  success(res, await purchaseService.closeOrder(parseId(req.params.id), reason, currentUserId(req)), 'Bon de commande soldé');
}

export async function receivePurchaseOrder(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(receiveOrderSchema, req.body);
  success(res, await purchaseService.receiveOrder(parseId(req.params.id), data, currentUserId(req)), 'Réception enregistrée', 201);
}

/* ===================== PR 6 : inventaires ===================== */

/** Les responsables voient toujours la quantité attendue ; les compteurs seulement si l'inventaire n'est pas « à l'aveugle ». */
const countView = (req: AuthRequest) => ({
  revealExpected: hasStockCapability(req.user?.roleCode, 'MANAGE_COUNTS'),
  showCosts: hasStockCapability(req.user?.roleCode, 'VIEW_COSTS'),
});

/** Un responsable voit tous les inventaires ; un agent seulement ceux qui lui sont confiés. */
const countViewer = (req: AuthRequest): countService.CountViewer => ({
  userId: currentUserId(req),
  canManage: hasStockCapability(req.user?.roleCode, 'MANAGE_COUNTS'),
});

export async function listCounts(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(listCountsQuerySchema, req.query);
  const viewer = countViewer(req);
  if (!viewer.canManage) {
    // Filtre imposé par le serveur : impossible de lister les inventaires des autres agents.
    if (viewer.userId === null) throw unprocessable('Utilisateur inconnu');
    query.assignedToId = viewer.userId;
  }
  success(res, await countService.listCounts(query));
}

export async function listCountAssignees(_req: AuthRequest, res: Response): Promise<void> {
  success(res, await countService.listAssignees());
}

export async function assignCount(req: AuthRequest, res: Response): Promise<void> {
  const { version, assignedToId } = parseBody(assignCountSchema, req.body);
  const id = parseId(req.params.id);
  await countService.assignCount(id, version, assignedToId, currentUserId(req));
  success(res, await countService.getCount(id, countView(req)), 'Inventaire confié à l’agent');
}

export async function createCount(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(createCountSchema, req.body);
  success(res, await countService.createCount(data, currentUserId(req)), 'Inventaire lancé', 201);
}

export async function getCount(req: AuthRequest, res: Response): Promise<void> {
  const id = parseId(req.params.id);
  await countService.assertCountAccess(id, countViewer(req));
  success(res, await countService.getCount(id, countView(req)));
}

export async function listCountLines(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(countLinesQuerySchema, req.query);
  const id = parseId(req.params.id);
  await countService.assertCountAccess(id, countViewer(req));
  success(res, await countService.listCountLines(id, query, countView(req)));
}

export async function enterCount(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(enterCountSchema, req.body);
  const id = parseId(req.params.id);
  await countService.assertCountAccess(id, countViewer(req));
  success(res, await countService.enterCount(id, parseId(req.params.lineId), data, currentUserId(req)), 'Quantité enregistrée');
}

export async function addCountLine(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(addCountLineSchema, req.body);
  const id = parseId(req.params.id);
  await countService.assertCountAccess(id, countViewer(req));
  success(res, await countService.addLine(id, data, currentUserId(req)), 'Ligne ajoutée', 201);
}

export async function submitCount(req: AuthRequest, res: Response): Promise<void> {
  const { version } = parseBody(countVersionSchema, req.body);
  const id = parseId(req.params.id);
  // L'agent à qui l'inventaire est confié termine lui-même son comptage depuis le mobile.
  await countService.assertCountAccess(id, countViewer(req));
  await countService.submitCount(id, version, currentUserId(req));
  success(res, await countService.getCount(id, countView(req)), 'Comptage terminé : écarts à valider');
}

export async function reopenCount(req: AuthRequest, res: Response): Promise<void> {
  const { version } = parseBody(countVersionSchema, req.body);
  const id = parseId(req.params.id);
  await countService.reopenCount(id, version, currentUserId(req));
  success(res, await countService.getCount(id, countView(req)), 'Inventaire renvoyé en comptage');
}

export async function postCount(req: AuthRequest, res: Response): Promise<void> {
  const { version } = parseBody(countVersionSchema, req.body);
  const id = parseId(req.params.id);
  const result = await countService.postCount(id, version, currentUserId(req));
  success(res, { ...result, count: await countService.getCount(id, countView(req)) }, 'Inventaire validé : stock corrigé');
}

export async function cancelCount(req: AuthRequest, res: Response): Promise<void> {
  const { version, reason } = parseBody(cancelCountSchema, req.body);
  const id = parseId(req.params.id);
  await countService.cancelCount(id, version, reason, currentUserId(req));
  success(res, await countService.getCount(id, countView(req)), 'Inventaire annulé');
}

/* ===================== PR 7 : tableau de bord et rapports ===================== */

export async function stockDashboard(req: AuthRequest, res: Response): Promise<void> {
  success(res, await reportService.dashboard(hasStockCapability(req.user?.roleCode, 'VIEW_COSTS')));
}

export async function stockReport(req: AuthRequest, res: Response): Promise<void> {
  const type = z.enum(STOCK_REPORT_TYPES).safeParse(req.params.type);
  if (!type.success) throw unprocessable('Rapport inconnu');
  const query = parseQuery(reportQuerySchema, req.query);
  const showCosts = hasStockCapability(req.user?.roleCode, 'VIEW_COSTS');
  switch (type.data) {
    case 'valuation':
      if (!showCosts) throw unprocessable('La valorisation est réservée aux rôles qui voient les coûts');
      success(res, await reportService.valuation(query));
      return;
    case 'consumption':
      success(res, await reportService.consumption(query, showCosts));
      return;
    case 'dormant':
      success(res, await reportService.dormant(query, showCosts));
      return;
    case 'variances':
      success(res, await reportService.variances(query, showCosts));
      return;
  }
}
