import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { jwtSecret } from "../config/env";
import { error } from "../utils/response";
import { prisma } from "../config/prisma";
import { isBlockedOutsideHotel, normalizeIp, OUTSIDE_HOTEL_MESSAGE } from "../utils/networkPolicy";

export interface AuthUser {
  userId: number;
  id: number;
  email: string;
  roleCode: string;
  roleId: number;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

interface JwtPayload {
  userId: number;
  email: string;
  roleCode: string;
  /** Version des jetons au moment de la connexion (absente sur les anciens jetons = 0). */
  tv?: number;
}

export const authenticate = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return error(res, "Token d'authentification manquant", 401);
  }

  const token = authHeader.slice(7).trim();

  // Un JWT HS256 fait rarement plus de 1 Ko : on coupe court aux en-tetes geants.
  if (!token || token.length > 2048) {
    return error(res, "Token invalide ou expiré", 401);
  }

  try {
    // algorithms fige l'algorithme attendu : bloque les attaques « alg: none » / confusion d'algo.
    const payload = jwt.verify(token, jwtSecret, { algorithms: ["HS256"] }) as JwtPayload;

    if (!Number.isInteger(payload?.userId)) {
      return error(res, "Token invalide ou expiré", 401);
    }

    // Lecture minimale : cette requete tourne a CHAQUE appel authentifie.
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        email: true,
        isActive: true,
        tokenVersion: true,
        roleId: true,
        role: { select: { code: true } },
      },
    });

    if (!user || !user.isActive) {
      return error(res, "Utilisateur inactif ou introuvable", 401);
    }

    // Déconnexion à distance : un jeton émis avant la dernière révocation est refusé.
    if ((payload.tv ?? 0) !== user.tokenVersion) {
      return error(res, "Session expirée, reconnecte-toi", 401);
    }

        // Rôle administrateur : utilisable uniquement depuis le réseau de l'hôtel.
    if (isBlockedOutsideHotel(user.role.code, req.ip)) {
      console.warn(`[securite] Accès ${user.role.code} refusé hors de l'hôtel : compte ${user.id}, IP ${normalizeIp(req.ip)}`);
      return error(res, OUTSIDE_HOTEL_MESSAGE, 403);
    }

    req.user = {
      userId: user.id,
      id: user.id,
      email: user.email,
      roleCode: user.role.code,
      roleId: user.roleId,
    };

    next();
  } catch {
    return error(res, "Token invalide ou expiré", 401);
  }
};

export const authorize = (...roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return error(res, "Non authentifié", 401);
    }

    if (!roles.includes(req.user.roleCode)) {
      return error(res, "Accès interdit : rôle insuffisant", 403);
    }

    next();
  };
};

export const requireAdmin = authorize("ADMIN");

export const requireManager = authorize(
  "ADMIN",
  "CHEF_MAINT",
  "RECEPTION"
);

/** Tout le personnel de l'hotel (exclut les comptes CLIENT crees depuis l'app mobile). */
export const STAFF_ROLE_CODES = [
  "ADMIN",
  "CHEF_MAINT",
  "RECEPTION",
  "MAINTENANCE_AGENT",
  "MAINTENANCE",
] as const;

export const requireStaff = authorize(...STAFF_ROLE_CODES);

export const requireMaintenance = authorize(
  "ADMIN",
  "CHEF_MAINT",
  "MAINTENANCE_AGENT"
);