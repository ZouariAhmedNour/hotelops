import express from 'express';
import cors, { CorsOptions } from 'cors';
import path from 'path';
import { prisma } from './config/prisma';

import { setupSwagger } from './config/swagger';
import { errorHandler } from './middleware/errorHandler';
import {
  globalLimiter,
  noStoreApi,
  sanitizeInput,
  securityHeaders,
  uploadGuard,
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

/**
 * Délai maximum par requête : au-delà de 30 s, le client reçoit 503 au lieu
 * d'attendre indéfiniment, et la connexion est libérée. Le flux temps réel
 * du tableau de bord des services (/stream) reste ouvert par nature.
 */
const REQUEST_TIMEOUT_MS = 30_000;
app.use((req, res, next) => {
  if (req.path.endsWith('/stream')) {
    next();
    return;
  }
  const timer = setTimeout(() => {
    if (!res.headersSent) {
      res.status(503).json({ success: false, message: 'Le serveur met trop de temps à répondre, réessaie' });
    }
  }, REQUEST_TIMEOUT_MS);
  res.on('finish', () => clearTimeout(timer));
  res.on('close', () => clearTimeout(timer));
  next();
});

app.use(globalLimiter);

// Envois de fichiers : taille, simultanéité et fréquence contrôlées AVANT la lecture du corps.
app.use(uploadGuard);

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

/** Le processus répond (utilisé par Render : ne dépend pas de la base). */
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

/** Le service est réellement utilisable : la base répond en moins de 3 s (pour la surveillance). */
app.get('/health/ready', async (_req, res) => {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), 3_000);
      }),
    ]);
    res.json({ status: 'ok', database: 'ok' });
  } catch {
    res.status(503).json({ status: 'degraded', database: 'injoignable' });
  } finally {
    clearTimeout(timer);
  }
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
