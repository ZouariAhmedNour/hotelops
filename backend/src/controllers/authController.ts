import { NextFunction, Request, Response } from "express";
import * as authService from "../services/authService";
import { success } from "../utils/response";
import { parseBody, parseId } from "../utils/validate";
import { unauthorized } from "../utils/appError";
import type { AuthRequest } from "../middleware/auth";
import { loginSchema, registerSchema } from "../validators/authValidators";
import { isBlockedOutsideHotel, normalizeIp, OUTSIDE_HOTEL_MESSAGE } from "../utils/networkPolicy";
import { AppError } from "../utils/appError";

// ================= REGISTER =================
export const register = async (req: Request, res: Response, next: NextFunction) => {
  try {
    // Ne JAMAIS logger req.body ici : il contient le mot de passe en clair.
    const data = parseBody(registerSchema, req.body);
    const user = await authService.register(data);

    return success(res, user, "Compte créé avec succès", 201);
  } catch (err) {
    next(err);
  }
};

// ================= LOGIN =================
export const login = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = parseBody(loginSchema, req.body);
        const result = await authService.login(data);

    // Mot de passe correct, mais compte administrateur hors de l'hôtel : pas de jeton.
    if (isBlockedOutsideHotel(result.user.role.code, req.ip)) {
      console.warn(`[securite] Connexion ${result.user.role.code} refusée hors de l'hôtel : compte ${result.user.id}, IP ${normalizeIp(req.ip)}`);
      throw new AppError(OUTSIDE_HOTEL_MESSAGE, 403);
    }

    return success(res, result, "Connexion réussie");
  } catch (err) {
    next(err);
  }
};

// ================= GET ME =================
export const getMe = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) throw unauthorized("Non authentifié");

    const user = await authService.getMe(req.user.userId);

    return success(res, user);
  } catch (err) {
    next(err);
  }
};

// ================= DÉCONNEXION À DISTANCE =================

/** Déconnecte tous MES appareils (le jeton utilisé ici devient invalide aussi). */
export const logoutAll = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) throw unauthorized("Non authentifié");
    await authService.revokeUserSessions(req.user.userId);
    return success(res, null, "Tous tes appareils ont été déconnectés");
  } catch (err) {
    next(err);
  }
};

/** Admin : déconnecte un utilisateur précis (compte compromis, départ d'un employé…). */
export const revokeUser = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await authService.revokeUserSessions(parseId(req.params.id));
    return success(res, null, "Utilisateur déconnecté de tous ses appareils");
  } catch (err) {
    next(err);
  }
};

/** Admin : URGENCE, tout le monde est déconnecté (lui compris). */
export const revokeAll = async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const count = await authService.revokeAllSessions();
    return success(res, { count }, "Tous les utilisateurs ont été déconnectés");
  } catch (err) {
    next(err);
  }
};

/** Admin : lève le verrouillage d'un compte. */
export const unlockUser = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await authService.unlockUser(parseId(req.params.id));
    return success(res, null, "Compte déverrouillé");
  } catch (err) {
    next(err);
  }
};

// ================= MON ADRESSE IP =================
/** Renvoie l'IP de l'appelant telle que le serveur la voit (pour configurer ADMIN_ALLOWED_IPS). */
export const myIp = (req: Request, res: Response) => {
  return success(res, {
    ip: normalizeIp(req.ip),
    // DIAGNOSTIC TEMPORAIRE (à retirer) : chaîne des relais vue par le serveur
    forwardedFor: req.headers['x-forwarded-for'] ?? null,
    trueClientIp: req.headers['true-client-ip'] ?? null,
    cfConnectingIp: req.headers['cf-connecting-ip'] ?? null,
    realIp: req.headers['x-real-ip'] ?? null,
    socket: req.socket.remoteAddress ?? null,
    trustProxy: req.app.get('trust proxy'),
  });
};