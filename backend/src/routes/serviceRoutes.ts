// src/routes/serviceRoutes.ts
// Point d'entrée unique du module : app.use('/api/services', serviceRoutes)
import { Router } from 'express';
import serviceCategoryRoutes from './serviceCategoryRoutes';
import serviceItemRoutes from './serviceItemRoutes';
import roomServiceRoutes from './roomServiceRoutes';
import restaurantRoutes from './restaurantRoutes';
import spaRoutes from './spaRoutes';
import serviceBookingRoutes from './serviceBookingRoutes';
import serviceDashboardRoutes from './serviceDashboardRoutes';

import { publishServiceEvent } from '../services/serviceEventBus';

const router = Router();

/**
 * Toute ecriture reussie sur le catalogue (categories, articles, options,
 * creneaux, salles, tables, therapeutes, soins) notifie le dashboard en direct.
 */
router.use(
  ['/categories', '/items', '/restaurant/rooms', '/restaurant/tables', '/spa/therapists', '/spa/treatments'],
  (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      res.on('finish', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          publishServiceEvent({ type: 'catalog.changed' });
        }
      });
    }
    next();
  },
);

router.use('/categories', serviceCategoryRoutes);
router.use('/items', serviceItemRoutes);
router.use('/room-service', roomServiceRoutes);
router.use('/restaurant', restaurantRoutes);
router.use('/spa', spaRoutes);
router.use('/bookings', serviceBookingRoutes);
router.use('/dashboard', serviceDashboardRoutes);

export default router;