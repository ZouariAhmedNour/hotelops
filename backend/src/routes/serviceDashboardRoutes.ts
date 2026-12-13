// src/routes/serviceDashboardRoutes.ts
// Monte sous /api/services/dashboard — reserve au personnel qui pilote les services.
import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import { STAFF_ROLES } from '../types/service.types';
import { ah } from '../utils/asyncHandler';
import * as dashboardController from '../controllers/serviceDashboardController';
import { registry } from '../config/swagger';
import { heavyReadLimiter, streamGuard } from '../middleware/security';

const router = Router();

registry.registerPath({
  method: 'get',
  path: '/api/services/dashboard/kpis',
  tags: ['Services Dashboard'],
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'KPI du module services (jour, 7 derniers jours, catalogue).' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/services/dashboard/live',
  tags: ['Services Dashboard'],
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Commandes en cours et réservations des 7 prochains jours.' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/services/dashboard/stream',
  tags: ['Services Dashboard'],
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Flux Server-Sent Events (text/event-stream).' } },
});

router.use(authenticate, authorize(...STAFF_ROLES));

router.get('/kpis', heavyReadLimiter, ah(dashboardController.kpis));
router.get('/live', heavyReadLimiter, ah(dashboardController.live));
router.get('/stream', streamGuard, dashboardController.stream);

export default router;
