import { NextFunction, Request, Response } from "express";
import * as authService from "../services/authService";
import { success } from "../utils/response";
import { parseBody } from "../utils/validate";
import { unauthorized } from "../utils/appError";
import type { AuthRequest } from "../middleware/auth";
import { loginSchema, registerSchema } from "../validators/authValidators";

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
