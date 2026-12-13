import dotenv from 'dotenv';
import { SignOptions } from 'jsonwebtoken';

dotenv.config();

export const nodeEnv = process.env.NODE_ENV || 'development';
export const isProduction = nodeEnv === 'production';

export const port = Number(process.env.PORT) || 3000;

/**
 * Secret JWT : jamais de valeur par defaut en production.
 * Un secret connu ('default_secret') permet a n'importe qui de forger un token ADMIN.
 */
const rawJwtSecret = process.env.JWT_SECRET;
if (isProduction && (!rawJwtSecret || rawJwtSecret.length < 32 || rawJwtSecret === 'default_secret')) {
  throw new Error(
    'JWT_SECRET manquant ou trop faible (32 caracteres minimum) : refus de demarrer en production.',
  );
}
if (!rawJwtSecret) {
  console.warn('[env] JWT_SECRET absent : secret de developpement utilise (interdit en production).');
}
export const jwtSecret: string = rawJwtSecret || 'dev_only_secret_change_me_dev_only_secret';

export const jwtExpiresIn: SignOptions['expiresIn'] =
  (process.env.JWT_EXPIRES_IN as SignOptions['expiresIn']) || '7d';

export const uploadDir = process.env.UPLOAD_DIR || 'uploads';

/**
 * Origines autorisees par CORS, separees par des virgules.
 * Ex. CORS_ORIGINS=https://hotelops.vercel.app,http://localhost:5173
 * Vide en developpement => toutes les origines (pratique avec Vite / Expo).
 */
export const corsOrigins: string[] = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

/** Swagger expose toute la surface d'API : desactive en production sauf demande explicite. */
export const swaggerEnabled =
  process.env.SWAGGER_ENABLED !== undefined
    ? process.env.SWAGGER_ENABLED === 'true'
    : !isProduction;

/** Nombre de proxys devant l'app (Render = 1) : indispensable pour que req.ip soit la vraie IP. */
export const trustProxy = Number(process.env.TRUST_PROXY ?? (isProduction ? 1 : 0));

/**
 * Restriction du rôle administrateur au réseau de l'hôtel.
 * ADMIN_ALLOWED_IPS : IP publiques de l'hôtel, séparées par des virgules (IPv4/IPv6, plages CIDR acceptées).
 *   Ex. ADMIN_ALLOWED_IPS=197.12.34.56,2c0f:4280:1234::/48
 * ADMIN_RESTRICTED_ROLES : rôles concernés (défaut : ADMIN). Ex. ADMIN,CHEF_MAINT
 * ADMIN_IP_RESTRICTION=off : porte de secours (désactive la restriction).
 * Liste vide => pas de restriction (développement).
 */
export const adminAllowedNetworks: string[] = (process.env.ADMIN_ALLOWED_IPS || '')
  .split(',')
  .map((entry) => entry.trim())
  .filter(Boolean);

export const adminRestrictedRoles: string[] = (process.env.ADMIN_RESTRICTED_ROLES || 'ADMIN')
  .split(',')
  .map((role) => role.trim().toUpperCase())
  .filter(Boolean);

export const adminIpRestrictionEnabled = process.env.ADMIN_IP_RESTRICTION !== 'off';