import { Router } from 'express';

import * as categoryController
  from '../controllers/categoryController';

import { z } from 'zod';
import { registry } from '../config/swagger';
import { authenticate, requireAdmin } from '../middleware/auth';
import { numericIdParam } from '../middleware/security';

const router = Router();

// Tout :id doit etre un entier positif : rejete avant d'atteindre Prisma.
router.param('id', numericIdParam);

// 🔹 Schemas

const categorySchema = z.object({
  name: z.string(),

  icon: z.string().optional(),

  isActive: z.boolean().optional(),
});

// 🔹 Swagger

registry.registerPath({
  method: 'post',

  path: '/api/categories',

  tags: ['Categories'],

  request: {
    body: {
      content: {
        'application/json': {
          schema: categorySchema,
        },
      },
    },
  },

  responses: {
    201: {
      description: 'Catégorie créée',
    },
  },
});

registry.registerPath({
  method: 'get',

  path: '/api/categories',

  tags: ['Categories'],

  responses: {
    200: {
      description: 'Liste des catégories',
    },
  },
});

registry.registerPath({
  method: 'get',

  path: '/api/categories/{id}',

  tags: ['Categories'],

  responses: {
    200: {
      description: 'Catégorie trouvée',
    },
  },
});

registry.registerPath({
  method: 'put',

  path: '/api/categories/{id}',

  tags: ['Categories'],

  request: {
    body: {
      content: {
        'application/json': {
          schema: categorySchema.partial(),
        },
      },
    },
  },

  responses: {
    200: {
      description: 'Catégorie mise à jour',
    },
  },
});

registry.registerPath({
  method: 'delete',

  path: '/api/categories/{id}',

  tags: ['Categories'],

  responses: {
    200: {
      description: 'Catégorie supprimée',
    },
  },
});

// 🔹 Routes

// Lecture : tout utilisateur connecte (formulaire de ticket mobile).
// Ecriture : ADMIN uniquement. Avant, ces routes etaient totalement publiques.
router.use(authenticate);

router.post('/', requireAdmin, categoryController.create);
router.get('/', categoryController.list);
router.get('/:id', categoryController.getOne);
router.put('/:id', requireAdmin, categoryController.update);
router.delete('/:id', requireAdmin, categoryController.remove);

export default router;