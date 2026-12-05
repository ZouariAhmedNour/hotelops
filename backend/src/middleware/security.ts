// src/middleware/security.ts
// Durcissement HTTP sans dependance externe (equivalent cible de helmet +
// express-rate-limit + hpp). Si tu installes plus tard `helmet` et
// `express-rate-limit`, tu peux remplacer ces briques une par une.
import { NextFunction, Request, RequestHandler, Response } from 'express';
import { error } from '../utils/response';

/* ------------------------------------------------------------------ *
 *  1. En-tetes de securite
 * ------------------------------------------------------------------ */

/**
 * API JSON uniquement : la CSP la plus stricte possible est sans risque.
 * Swagger UI (/api-docs) a besoin de scripts/styles inline : on assouplit
 * uniquement sur ce prefixe, et Swagger est coupe en production par defaut.
 */
export const securityHeaders: RequestHandler = (req, res, next) => {
  res.removeHeader('X-Powered-By');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'); // images lues par le dashboard / l'app
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');

  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  if (req.path.startsWith('/api-docs')) {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
    );
  } else {
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; img-src 'self'");
  }
  next();
};

/** Les reponses d'API contiennent des donnees personnelles : jamais en cache partage. */
export const noStoreApi: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

/* ------------------------------------------------------------------ *
 *  2. Nettoyage des entrees (pollution de prototype, parametres dupliques)
 * ------------------------------------------------------------------ */

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_DEPTH = 8;

function stripDangerousKeys(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return undefined;
  if (Array.isArray(value)) return value.map((entry) => stripDangerousKeys(entry, depth + 1));
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      clean[key] = stripDangerousKeys(entry, depth + 1);
    }
    return clean;
  }
  return value;
}

/**
 * - retire __proto__ / constructor / prototype du body (pollution de prototype) ;
 * - query : ?status=A&status=B donne un tableau qui fait planter les filtres
 *   (HTTP Parameter Pollution) => on garde la derniere valeur, sauf pour les
 *   cles explicitement multi-valeurs.
 */
const MULTI_VALUE_QUERY_KEYS = new Set(['ids', 'statuses', 'domains']);

/* ------------------------------------------------------------------ *
 *  Pare-feu applicatif : s'applique a TOUTES les entrees (JSON, query,
 *  formulaires multipart), quels que soient l'ecran ou l'app d'origine.
 *  Les schemas Zod de chaque route valident ensuite les types et formats.
 * ------------------------------------------------------------------ */

const MAX_STRING_LENGTH = 10_000;
const MAX_ARRAY_LENGTH = 200;
const MAX_OBJECT_KEYS = 100;

/** Balises / attributs executables : aucune saisie legitime de l'app n'en contient. */
const DANGEROUS_MARKUP =
  /<\s*\/?\s*(script|iframe|object|embed|svg|math|style|link|meta|base|form)\b|\bon(?:error|load|unload|click|dblclick|mouse\w*|pointer\w*|touch\w*|focus\w*|blur|key\w*|submit|reset|change|input|select|toggle|wheel|scroll|drag\w*|drop|copy|cut|paste|animation\w*|transition\w*|begin|end|repeat|message|hashchange|popstate|resize|show|pageshow|beforeunload)\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/i;

/** Champs exemptes du filtre HTML : un mot de passe peut contenir n'importe quel caractere. */
const isSecretKey = (key: string) => /password/i.test(key);

export interface InputViolation {
  field: string;
  message: string;
}

/** Inspecte recursivement une valeur ; renvoie la premiere violation trouvee. */
export function findInputViolation(value: unknown, path = '', depth = 0): InputViolation | null {
  const field = path || '(racine)';
  if (depth > MAX_DEPTH) return { field, message: 'Structure trop profonde' };

  if (typeof value === 'string') {
    if (value.length > MAX_STRING_LENGTH) return { field, message: 'Texte trop long' };
    // PostgreSQL refuse \u0000 dans un texte : sans ce filtre => erreur 500.
    if (value.includes('\u0000')) return { field, message: 'Caractère nul interdit' };
    const key = path.split('.').pop() ?? '';
    if (!isSecretKey(key) && DANGEROUS_MARKUP.test(value)) {
      return { field, message: 'Contenu HTML / script interdit' };
    }
    return null;
  }

  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY_LENGTH) return { field, message: 'Liste trop longue' };
    for (let index = 0; index < value.length; index += 1) {
      const violation = findInputViolation(value[index], `${path}[${index}]`, depth + 1);
      if (violation) return violation;
    }
    return null;
  }

  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length > MAX_OBJECT_KEYS) return { field, message: 'Trop de champs' };
    for (const [key, entry] of entries) {
      const violation = findInputViolation(entry, path ? `${path}.${key}` : key, depth + 1);
      if (violation) return violation;
    }
  }
  return null;
}

export const sanitizeInput: RequestHandler = (req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = stripDangerousKeys(req.body);
  }

  const query = req.query as Record<string, unknown>;
  const cleanQuery: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(query)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    // Injection d'opérateurs (?search[$ne]=x, ?id[$gt]=0) : aucun paramètre de
    // l'API ne contient [ ] ou $. On refuse explicitement plutôt que d'ignorer.
    // « ids[] » (tableau envoyé par axios) reste autorisé.
    if (/\$|\[[^\]]+\]/.test(key)) {
      error(res, 'Paramètre de requête invalide', 400, [{ field: `query.${key.slice(0, 50)}`, message: 'Opérateur interdit dans le nom du paramètre' }]);
      return;
    }
    if (Array.isArray(value) && !MULTI_VALUE_QUERY_KEYS.has(key)) {
      cleanQuery[key] = value[value.length - 1];
    } else {
      cleanQuery[key] = value;
    }
  }
  // Express 5 : req.query est un getter, on le redefinit sur la requete.
  Object.defineProperty(req, 'query', { value: cleanQuery, writable: true, configurable: true });

  const violation =
    findInputViolation(req.body, 'body') ??
    findInputViolation(cleanQuery, 'query') ??
    findInputViolation(req.params, 'params');
  if (violation) {
    error(res, 'Données invalides', 422, [violation]);
    return;
  }
  next();
};

/** Refuse les ids de route non numeriques (/:id) avant d'atteindre Prisma. */
export const numericIdParam = (req: Request, res: Response, next: NextFunction, value: string) => {
  if (!/^[1-9][0-9]{0,9}$/.test(value)) {
    error(res, 'Paramètre "id" invalide', 400);
    return;
  }
  next();
};

/* ------------------------------------------------------------------ *
 *  3. Limitation de debit (memoire, fenetre glissante simple)
 * ------------------------------------------------------------------ */

interface RateLimitOptions {
  windowMs: number;
  max: number;
  message: string;
  /** Cle de comptage : IP par defaut. */
  keyGenerator?: (req: Request) => string;
  /** Ne compter que les echecs (ex. login rate). */
  skipSuccessfulRequests?: boolean;
}

/**
 * Stockage en memoire : suffisant pour UNE instance (Render free). Avec
 * plusieurs instances, il faudra un store partage (Redis).
 */
export function rateLimit(options: RateLimitOptions): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();

  // Menage periodique pour que la Map ne grossisse pas indefiniment.
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }, Math.max(options.windowMs, 60_000));
  cleanup.unref();

  return (req, res, next) => {
    const key = options.keyGenerator ? options.keyGenerator(req) : req.ip || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + options.windowMs };
      hits.set(key, entry);
    }

    if (entry.count >= options.max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      res.setHeader('RateLimit-Limit', String(options.max));
      res.setHeader('RateLimit-Remaining', '0');
      error(res, options.message, 429);
      return;
    }

    entry.count += 1;
    res.setHeader('RateLimit-Limit', String(options.max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, options.max - entry.count)));

    if (options.skipSuccessfulRequests) {
      const current = entry;
      res.on('finish', () => {
        if (res.statusCode < 400 && current.count > 0) current.count -= 1;
      });
    }
    next();
  };
}

/**
 * Toute l'API : 600 requetes / minute / IP par defaut (RATE_LIMIT_PER_MIN).
 * Attention : tout le personnel et les clients sur le Wi-Fi de l'hotel
 * partagent souvent la MEME IP publique — ne pas descendre trop bas.
 */
export const globalLimiter = rateLimit({
  windowMs: 60_000,
  max: Number(process.env.RATE_LIMIT_PER_MIN) || 600,
  message: 'Trop de requêtes, réessaie dans un instant',
});

/** Login / inscription : 20 echecs / 15 min / IP (les connexions reussies ne comptent pas). */
export const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 20,
  skipSuccessfulRequests: true,
  message: 'Trop de tentatives de connexion, réessaie dans 15 minutes',
});

/** Routes publiques sans compte (QR) : 20 creations de ticket / 10 min / IP. */
export const publicWriteLimiter = rateLimit({
  windowMs: 10 * 60_000,
  max: 20,
  message: 'Trop de signalements envoyés, réessaie plus tard',
});
