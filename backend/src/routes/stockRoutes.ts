// src/routes/stockRoutes.ts
// Monté sous /api/stock — magasin de maintenance.
// Toutes les routes exigent une connexion, puis une capacité (config/stockPermissions.ts).
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { numericIdParam } from '../middleware/security';
import { requireStock } from '../config/stockPermissions';
import { upload, verifyUploads } from '../config/multer';
import { registry } from '../config/swagger';
import { ah } from '../utils/asyncHandler';
import * as stock from '../controllers/stockController';
import { createItemSchema, createSupplierSchema, createWarehouseSchema } from '../validators/stockValidators';

const router = Router();

for (const param of ['id', 'supplierId', 'assetId', 'documentId', 'binId']) {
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

export default router;
