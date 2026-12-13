import { Router } from 'express';
import * as authController from '../controllers/authController';
import { authenticate, requireAdmin } from '../middleware/auth';
import { registry } from '../config/swagger';
import { authLimiter, numericIdParam } from '../middleware/security';
import { loginSchema, registerSchema } from '../validators/authValidators';

const router = Router();

router.param('id', numericIdParam);

// 🔹 Swagger
registry.registerPath({
  method: 'post',
  path: '/api/auth/register',
  tags: ['Auth'],
  request: {
    body: {
      content: {
        'application/json': {
          schema: registerSchema,
        },
      },
    },
  },
  responses: {
    201: { description: 'Compte créé' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/auth/login',
  tags: ['Auth'],
  request: {
    body: {
      content: {
        'application/json': {
          schema: loginSchema,
        },
      },
    },
  },
  responses: {
    200: { description: 'Connexion réussie' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/auth/me',
  tags: ['Auth'],
  responses: {
    200: { description: 'Utilisateur connecté' },
  },
});

// 🔹 Routes
// authLimiter : anti brute-force / credential stuffing (par IP).
router.post('/register', authLimiter, authController.register);
router.post('/login', authLimiter, authController.login);
router.get('/me', authenticate, authController.getMe);
router.get('/my-ip', authController.myIp);

// Déconnexion à distance (PR sécurité 3)
router.post('/logout-all', authenticate, authController.logoutAll);
router.post('/admin/users/:id/revoke-sessions', authenticate, requireAdmin, authController.revokeUser);
router.post('/admin/users/:id/unlock', authenticate, requireAdmin, authController.unlockUser);
router.post('/admin/revoke-all', authenticate, requireAdmin, authController.revokeAll);

export default router;