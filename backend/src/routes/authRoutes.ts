import { Router } from 'express';
import * as authController from '../controllers/authController';
import { authenticate } from '../middleware/auth';
import { registry } from '../config/swagger';
import { authLimiter } from '../middleware/security';
import { loginSchema, registerSchema } from '../validators/authValidators';

const router = Router();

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

export default router;