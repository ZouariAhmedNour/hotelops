// src/routes/stockRoutes.ts
// Monté sous /api/stock — magasin de maintenance.
// Toutes les routes exigent une connexion, puis une capacité (config/stockPermissions.ts).
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { numericIdParam, heavyReadLimiter } from '../middleware/security';
import { requireStock } from '../config/stockPermissions';
import { upload, verifyUploads } from '../config/multer';
import { registry } from '../config/swagger';
import { ah } from '../utils/asyncHandler';
import * as stock from '../controllers/stockController';
import {
  adjustSchema,
  createItemSchema,
  createSupplierSchema,
  createWarehouseSchema,
  issueSchema,
  quarantineSchema,
  receiptSchema,
  releaseSchema,
  returnSchema,
  reverseSchema,
  scrapSchema,
  transferSchema,
} from '../validators/stockValidators';
const router = Router();

for (const param of ['id', 'supplierId', 'assetId', 'documentId', 'binId', 'equivalentId', 'lineId']) {
  router.param(param, numericIdParam);
}

/* ------------------------------- Swagger ------------------------------ */

const doc = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, description: string, body?: z.ZodTypeAny) =>
  registry.registerPath({
    method,
    path: `/api/stock${path}`,
    tags: ['Magasin de maintenance'],
    security: [{ bearerAuth: [] }],
    ...(body ? { request: { body: { content: { 'application/json': { schema: body } } } } } : {}),
    responses: { 200: { description } },
  });

doc('get', '/meta', 'Capacités de l’utilisateur et listes de valeurs du module.');
doc('get', '/items', 'Catalogue filtrable (recherche, type, catégorie, magasin, fournisseur, équipement…).');
doc('post', '/items', 'Créer un article.', createItemSchema);
doc('get', '/items/{id}', 'Fiche article complète.');
doc('put', '/items/{id}', 'Modifier un article (champ « version » obligatoire : verrou optimiste).');
doc('post', '/items/{id}/archive', 'Archiver un article (historique conservé).');
doc('post', '/items/{id}/restore', 'Restaurer un article archivé.');
doc('get', '/suppliers', 'Carnet des fournisseurs.');
doc('post', '/suppliers', 'Créer un fournisseur.', createSupplierSchema);
doc('get', '/warehouses', 'Magasins et leurs emplacements.');
doc('post', '/warehouses', 'Créer un magasin.', createWarehouseSchema);
doc('get', '/audit', 'Piste d’audit du module.');

/* ------------------------------- Routes ------------------------------- */

router.use(authenticate);

router.get('/meta', requireStock('VIEW'), ah(stock.meta));

// Articles
router.get('/items', requireStock('VIEW'), ah(stock.listItems));
router.post('/items', requireStock('MANAGE_ITEMS'), ah(stock.createItem));
router.get('/items/:id', requireStock('VIEW'), ah(stock.getItem));
router.put('/items/:id', requireStock('MANAGE_ITEMS'), ah(stock.updateItem));
router.post('/items/:id/archive', requireStock('MANAGE_ITEMS'), ah(stock.archiveItem));
router.post('/items/:id/restore', requireStock('MANAGE_ITEMS'), ah(stock.restoreItem));

router.put('/items/:id/suppliers', requireStock('MANAGE_ITEMS'), ah(stock.upsertItemSupplier));
router.delete('/items/:id/suppliers/:supplierId', requireStock('MANAGE_ITEMS'), ah(stock.removeItemSupplier));

router.post('/items/:id/assets', requireStock('MANAGE_ITEMS'), ah(stock.addCompatibleAsset));
router.delete('/items/:id/assets/:assetId', requireStock('MANAGE_ITEMS'), ah(stock.removeCompatibleAsset));

router.post('/items/:id/photos', requireStock('MANAGE_ITEMS'), upload.single('photo'), verifyUploads, ah(stock.addPhoto));
router.delete('/items/:id/photos', requireStock('MANAGE_ITEMS'), ah(stock.removePhoto));

router.post('/items/:id/documents', requireStock('MANAGE_ITEMS'), upload.single('file'), verifyUploads, ah(stock.addDocument));
router.delete('/items/:id/documents/:documentId', requireStock('MANAGE_ITEMS'), ah(stock.removeDocument));

// Catégories
router.get('/categories', requireStock('VIEW'), ah(stock.listCategories));
router.post('/categories', requireStock('MANAGE_SETTINGS'), ah(stock.createCategory));
router.put('/categories/:id', requireStock('MANAGE_SETTINGS'), ah(stock.updateCategory));

// Fournisseurs (lecture réservée à ceux qui gèrent les articles : coordonnées commerciales)
router.get('/suppliers', requireStock('MANAGE_ITEMS'), ah(stock.listSuppliers));
router.get('/suppliers/:id', requireStock('MANAGE_ITEMS'), ah(stock.getSupplier));
router.post('/suppliers', requireStock('MANAGE_SETTINGS'), ah(stock.createSupplier));
router.put('/suppliers/:id', requireStock('MANAGE_SETTINGS'), ah(stock.updateSupplier));

// Magasins et emplacements
router.get('/warehouses', requireStock('VIEW'), ah(stock.listWarehouses));
router.post('/warehouses', requireStock('MANAGE_SETTINGS'), ah(stock.createWarehouse));
router.put('/warehouses/:id', requireStock('MANAGE_SETTINGS'), ah(stock.updateWarehouse));
router.post('/warehouses/:id/bins', requireStock('MANAGE_SETTINGS'), ah(stock.createBin));
router.put('/bins/:binId', requireStock('MANAGE_SETTINGS'), ah(stock.updateBin));

// Audit
router.get('/audit', requireStock('VIEW_AUDIT'), ah(stock.audit));


/* ===================== PR 2 : quantités et mouvements ===================== */

doc('get', '/items/{id}/stock', 'Stock d’un article par emplacement, lot et état, avec alertes.');
doc('get', '/items/{id}/lots', 'Lots et numéros de série connus d’un article.');
doc('get', '/movements', 'Journal des mouvements (filtres : article, magasin, type, ticket, dates…).');
doc('post', '/movements/receipt', 'Réception fournisseur (plusieurs lignes, une transaction).', receiptSchema);
doc('post', '/movements/issue', 'Sortie de stock (ticket obligatoire pour une intervention).', issueSchema);
doc('post', '/movements/return', 'Retour au magasin (bon état ou défectueux → quarantaine).', returnSchema);
doc('post', '/movements/transfer', 'Transfert entre emplacements.', transferSchema);
doc('post', '/movements/adjust', 'Ajustement à partir de la quantité comptée (motif obligatoire).', adjustSchema);
doc('post', '/movements/quarantine', 'Mise en quarantaine.', quarantineSchema);
doc('post', '/movements/release', 'Libération de quarantaine.', releaseSchema);
doc('post', '/movements/scrap', 'Mise au rebut (motif obligatoire).', scrapSchema);
doc('post', '/movements/{id}/reverse', 'Annuler un mouvement par un mouvement inverse.', reverseSchema);

router.get('/items/:id/stock', requireStock('VIEW'), ah(stock.itemStock));
router.get('/items/:id/lots', requireStock('VIEW'), ah(stock.itemLots));
router.get('/movements', requireStock('VIEW'), ah(stock.listMovements));
router.post('/movements/receipt', requireStock('MOVE_STOCK'), ah(stock.receive));
router.post('/movements/issue', requireStock('ISSUE_STOCK'), ah(stock.issue));
router.post('/movements/return', requireStock('ISSUE_STOCK'), ah(stock.returnToStock));
router.post('/movements/transfer', requireStock('MOVE_STOCK'), ah(stock.transfer));
router.post('/movements/quarantine', requireStock('MOVE_STOCK'), ah(stock.quarantine));
router.post('/movements/release', requireStock('MOVE_STOCK'), ah(stock.release));
router.post('/movements/adjust', requireStock('ADJUST_STOCK'), ah(stock.adjust));
router.post('/movements/scrap', requireStock('ADJUST_STOCK'), ah(stock.scrap));
router.post('/movements/:id/reverse', requireStock('ADJUST_STOCK'), ah(stock.reverseMovement));
router.get('/movements/:id', requireStock('VIEW'), ah(stock.getMovement));
/* ===================== PR 3 : pièces des ordres de travail ===================== */

doc('get', '/tickets/lookup', 'Retrouver un ticket par son numéro (?number=TKT-000001).');
doc('get', '/tickets/{id}/parts', 'Pièces d’un ticket : réservations, mouvements, consommation, coût.');
doc('post', '/tickets/{id}/parts/close', 'Clôturer les pièces d’un ticket (libère les réservations non remises).');
doc('get', '/reservations', 'Réservations (filtre ACTIVE = à préparer).');
doc('post', '/reservations', 'Réserver des pièces pour un ticket.');
doc('post', '/reservations/{id}/cancel', 'Annuler une réservation (motif obligatoire).');
doc('get', '/items/{id}/equivalents', 'Articles équivalents validés, avec leur stock libre.');
doc('post', '/items/{id}/equivalents', 'Déclarer un article équivalent.');
doc('delete', '/items/{id}/equivalents/{equivalentId}', 'Retirer une équivalence.');
doc('get', '/reports/asset-costs', 'Coût des pièces par équipement sur une période.');

router.get('/tickets/lookup', requireStock('VIEW'), ah(stock.lookupTicket));
router.get('/tickets/:id/parts', requireStock('VIEW'), ah(stock.ticketParts));
router.post('/tickets/:id/parts/close', requireStock('ISSUE_STOCK'), ah(stock.closeTicketParts));
router.get('/reservations', requireStock('VIEW'), ah(stock.listReservations));
router.post('/reservations', requireStock('RESERVE_STOCK'), ah(stock.createReservation));
router.post('/reservations/:id/cancel', requireStock('RESERVE_STOCK'), ah(stock.cancelReservation));
router.get('/items/:id/equivalents', requireStock('VIEW'), ah(stock.listEquivalents));
router.post('/items/:id/equivalents', requireStock('MANAGE_ITEMS'), ah(stock.addEquivalent));
router.delete('/items/:id/equivalents/:equivalentId', requireStock('MANAGE_ITEMS'), ah(stock.removeEquivalent));
router.get('/reports/asset-costs', heavyReadLimiter, requireStock('VIEW_COSTS'), ah(stock.assetCosts));

/* ===================== PR 4 : outillage ===================== */

doc('get', '/tools', 'Outils : disponible, en prêt, retards, état du contrôle.');
doc('get', '/tools/inspections/due', 'Contrôles échus, bientôt dus ou non conformes.');
doc('get', '/tools/borrowers', 'Techniciens à qui l’on peut prêter un outil.');
doc('get', '/tool-loans', 'Prêts d’outils (filtres : OUT, OVERDUE, RETURNED, LOST, mine).');
doc('post', '/tool-loans', 'Prêter un outil (un technicien n’emprunte que pour lui-même).');
doc('post', '/tool-loans/{id}/return', 'Rendre un outil (abîmé → quarantaine).');
doc('post', '/tool-loans/{id}/lost', 'Déclarer un outil perdu (motif obligatoire).');
doc('post', '/tool-loans/{id}/extend', 'Prolonger un prêt.');
doc('get', '/items/{id}/inspections', 'Historique des contrôles d’un outil.');
doc('post', '/items/{id}/inspections', 'Enregistrer un contrôle ou un étalonnage.');

router.get('/tools', requireStock('VIEW'), ah(stock.listTools));
router.get('/tools/inspections/due', requireStock('VIEW'), ah(stock.dueInspections));
router.get('/tools/borrowers', requireStock('ISSUE_STOCK'), ah(stock.listBorrowers));
router.get('/tool-loans', requireStock('VIEW'), ah(stock.listLoans));
router.post('/tool-loans', requireStock('ISSUE_STOCK'), ah(stock.lendTool));
router.post('/tool-loans/:id/return', requireStock('ISSUE_STOCK'), ah(stock.returnTool));
router.post('/tool-loans/:id/lost', requireStock('ADJUST_STOCK'), ah(stock.declareToolLost));
router.post('/tool-loans/:id/extend', requireStock('MOVE_STOCK'), ah(stock.extendLoan));
router.get('/items/:id/inspections', requireStock('VIEW'), ah(stock.listInspections));
router.post('/items/:id/inspections', requireStock('MANAGE_ITEMS'), ah(stock.createInspection));

/* ===================== PR 5 : réapprovisionnement et achats ===================== */

doc('get', '/purchasing/suggestions', 'Articles à réapprovisionner (stock libre + en commande + demandé ≤ seuil).');
doc('get', '/purchase-requests', 'Demandes d’achat (filtres : statut, article, mes demandes).');
doc('post', '/purchase-requests', 'Créer une demande d’achat.');
doc('post', '/purchase-requests/from-suggestions', 'Créer des demandes à partir des suggestions.');
doc('post', '/purchase-requests/{id}/decide', 'Valider ou refuser une demande (motif obligatoire pour un refus).');
doc('post', '/purchase-requests/{id}/cancel', 'Annuler une demande (la sienne, ou toutes pour un responsable).');
doc('get', '/purchase-orders', 'Bons de commande.');
doc('post', '/purchase-orders', 'Créer un bon de commande brouillon.');
doc('post', '/purchase-orders/from-requests', 'Créer un bon brouillon à partir de demandes validées.');
doc('get', '/purchase-orders/{id}', 'Détail d’un bon : lignes, reste à recevoir, réceptions.');
doc('put', '/purchase-orders/{id}', 'Modifier un brouillon (champ « version » obligatoire).');
doc('post', '/purchase-orders/{id}/approve', 'Valider un brouillon (étape humaine obligatoire).');
doc('post', '/purchase-orders/{id}/send', 'Déclarer le bon envoyé au fournisseur (après validation).');
doc('post', '/purchase-orders/{id}/cancel', 'Annuler un bon sans réception.');
doc('post', '/purchase-orders/{id}/close', 'Solder un bon reçu en partie.');
doc('post', '/purchase-orders/{id}/receive', 'Réceptionner tout ou partie du bon.');

router.get('/purchasing/suggestions', requireStock('MANAGE_PURCHASES'), ah(stock.purchaseSuggestions));
router.get('/purchase-requests', requireStock('VIEW'), ah(stock.listPurchaseRequests));
router.post('/purchase-requests', requireStock('REQUEST_PURCHASES'), ah(stock.createPurchaseRequest));
router.post('/purchase-requests/from-suggestions', requireStock('MANAGE_PURCHASES'), ah(stock.requestsFromSuggestions));
router.post('/purchase-requests/:id/decide', requireStock('MANAGE_PURCHASES'), ah(stock.decidePurchaseRequest));
router.post('/purchase-requests/:id/cancel', requireStock('REQUEST_PURCHASES'), ah(stock.cancelPurchaseRequest));
router.get('/purchase-orders', requireStock('MANAGE_PURCHASES'), ah(stock.listPurchaseOrders));
router.post('/purchase-orders', requireStock('MANAGE_PURCHASES'), ah(stock.createPurchaseOrder));
router.post('/purchase-orders/from-requests', requireStock('MANAGE_PURCHASES'), ah(stock.orderFromRequests));
router.get('/purchase-orders/:id', requireStock('MANAGE_PURCHASES'), ah(stock.getPurchaseOrder));
router.put('/purchase-orders/:id', requireStock('MANAGE_PURCHASES'), ah(stock.updatePurchaseOrder));
router.post('/purchase-orders/:id/approve', requireStock('APPROVE_PURCHASES'), ah(stock.approvePurchaseOrder));
router.post('/purchase-orders/:id/send', requireStock('MANAGE_PURCHASES'), ah(stock.markPurchaseOrderSent));
router.post('/purchase-orders/:id/cancel', requireStock('MANAGE_PURCHASES'), ah(stock.cancelPurchaseOrder));
router.post('/purchase-orders/:id/close', requireStock('MANAGE_PURCHASES'), ah(stock.closePurchaseOrder));
router.post('/purchase-orders/:id/receive', requireStock('MANAGE_PURCHASES'), ah(stock.receivePurchaseOrder));

/* ===================== PR 6 : inventaires ===================== */

doc('get', '/counts', 'Inventaires (filtres : statut, magasin) avec leur avancement. Un agent ne voit que ceux qui lui sont confiés.');
doc('get', '/counts/assignees', 'Agents de maintenance à qui confier un inventaire.');
doc('post', '/counts/{id}/assign', 'Confier ou réattribuer un inventaire en cours à un agent.');
doc('post', '/counts', 'Lancer un inventaire (magasin, emplacement, catégorie, criticité, inventaire tournant).');
doc('get', '/counts/{id}', 'Détail d’un inventaire : avancement, écarts, emplacements.');
doc('get', '/counts/{id}/lines', 'Lignes à compter (filtres : emplacement, recherche/code-barres, non comptées).');
doc('put', '/counts/{id}/lines/{lineId}', 'Saisir la quantité comptée d’une ligne.');
doc('post', '/counts/{id}/lines', 'Ajouter un article trouvé sur place (ligne déjà comptée).');
doc('post', '/counts/{id}/submit', 'Terminer le comptage (toutes les lignes comptées) : responsable ou agent à qui l’inventaire est confié.');
doc('post', '/counts/{id}/reopen', 'Renvoyer en comptage.');
doc('post', '/counts/{id}/post', 'Valider : chaque écart devient un ajustement de stock.');
doc('post', '/counts/{id}/cancel', 'Annuler un inventaire non validé.');

router.get('/counts', requireStock('COUNT_STOCK'), ah(stock.listCounts));
router.post('/counts', requireStock('MANAGE_COUNTS'), ah(stock.createCount));
router.get('/counts/assignees', requireStock('MANAGE_COUNTS'), ah(stock.listCountAssignees));
router.get('/counts/:id', requireStock('COUNT_STOCK'), ah(stock.getCount));
router.get('/counts/:id/lines', requireStock('COUNT_STOCK'), ah(stock.listCountLines));
router.put('/counts/:id/lines/:lineId', requireStock('COUNT_STOCK'), ah(stock.enterCount));
router.post('/counts/:id/lines', requireStock('COUNT_STOCK'), ah(stock.addCountLine));
router.post('/counts/:id/assign', requireStock('MANAGE_COUNTS'), ah(stock.assignCount));
router.post('/counts/:id/submit', requireStock('COUNT_STOCK'), ah(stock.submitCount));
router.post('/counts/:id/reopen', requireStock('MANAGE_COUNTS'), ah(stock.reopenCount));
router.post('/counts/:id/post', requireStock('MANAGE_COUNTS'), ah(stock.postCount));
router.post('/counts/:id/cancel', requireStock('MANAGE_COUNTS'), ah(stock.cancelCount));

/* ===================== PR 7 : tableau de bord et rapports ===================== */

doc('get', '/dashboard', 'Indicateurs du magasin : alertes, achats, inventaires, activité des 30 derniers jours.');
doc('get', '/reports/{type}', 'Rapport : valuation (coûts requis), consumption, dormant, variances. Filtres : from, to, warehouseId, categoryId, days.');

router.get('/dashboard', heavyReadLimiter, requireStock('VIEW_REPORTS'), ah(stock.stockDashboard));
router.get('/reports/:type', heavyReadLimiter, requireStock('VIEW_REPORTS'), ah(stock.stockReport));

export default router;
