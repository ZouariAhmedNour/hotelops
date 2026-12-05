import express from 'express';
import cors, { CorsOptions } from 'cors';
import path from 'path';

import { setupSwagger } from './config/swagger';
import { errorHandler } from './middleware/errorHandler';
import {
  globalLimiter,
  noStoreApi,
  sanitizeInput,
  securityHeaders,
} from './middleware/security';
import { corsOrigins, isProduction, swaggerEnabled, trustProxy, uploadDir } from './config/env';

// Routes
import authRoutes from './routes/authRoutes';
import ticketRoutes from './routes/ticketRoutes';
import priorityRoutes from './routes/priorityRoutes';
import locationRoutes from './routes/locationRoutes';
import categoryRoutes from './routes/categoryRoutes';

import maintenanceTeamRoutes from './routes/maintenanceTeamRoutes';
import maintenanceSkillRoutes from './routes/maintenanceSkillRoutes';
import agentRoutes from './routes/agentRoutes';
import agentMobileRoutes from './routes/agentMobileRoutes';
import publicTicketRoutes from './routes/publicTicketRoutes';
import locationQrCodeRoutes from './routes/locationQrCodeRoutes';
import safetyRuleRoutes from './routes/safetyRuleRoutes';
import certificationRoutes from './routes/certificationRoutes';
import assetRoutes from './routes/assetRoutes';
import serviceRoutes from './routes/serviceRoutes';
import stockRoutes from './routes/stockRoutes';

const app = express();

// Render / Vercel sont derriere un proxy : sans ca, req.ip = IP du proxy et le
// rate limiting bloquerait tout le monde d'un coup.
app.set('trust proxy', trustProxy);
app.disable('x-powered-by');

/* ---------------------------- Securite ---------------------------- */

app.use(securityHeaders);

/**
 * CORS : liste blanche via CORS_ORIGINS. Les requetes sans en-tete Origin
 * (app mobile React Native, curl, health checks) ne sont pas concernees par CORS.
 */
const corsOptions: CorsOptions = {
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (corsOrigins.length === 0) {
      // Aucun domaine configure : ouvert en dev, ferme en production.
      return callback(null, !isProduction);
    }
    return callback(null, corsOrigins.includes(origin));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600,
};
app.use(cors(corsOptions));

app.use(globalLimiter);

// Bornes de taille : un body JSON de plusieurs Mo est une attaque, pas un usage.
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb', parameterLimit: 100 }));
app.use(sanitizeInput);

/* ------------------------ Fichiers statiques ------------------------ */

app.use(
  `/${uploadDir}`,
  express.static(path.join(__dirname, '../', uploadDir), {
    dotfiles: 'deny',
    index: false,
    redirect: false,
    fallthrough: false,
    setHeaders(res) {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      // Un fichier uploade ne doit jamais s'executer comme une page.
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Cache-Control', 'private, max-age=3600');
    },
  }),
);

/* ------------------------------ Routes ------------------------------ */

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api', noStoreApi);

app.use('/api/auth', authRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/locations', locationRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/priorities', priorityRoutes);
app.use('/api/categories', categoryRoutes);

app.use('/api/maintenance-teams', maintenanceTeamRoutes);
app.use('/api/maintenance-skills', maintenanceSkillRoutes);

app.use('/api/agents', agentRoutes);
app.use('/api/agent', agentMobileRoutes);

app.use('/api/location-qr-codes', locationQrCodeRoutes);
app.use('/api/public', publicTicketRoutes);

app.use('/api/certifications', certificationRoutes);
app.use('/api/safety-rules', safetyRuleRoutes);

app.use('/api/services', serviceRoutes);
app.use('/api/stock', stockRoutes);

// Swagger : desactive en production (SWAGGER_ENABLED=true pour le forcer).
if (swaggerEnabled) {
  setupSwagger(app);
}

// 404 JSON propre pour toute route /api inconnue (pas de page HTML d'Express).
app.use('/api', (_req, res) => {
  res.status(404).json({ success: false, message: 'Route introuvable' });
});

// Error handler (toujours en dernier)
app.use(errorHandler);

export default app;
