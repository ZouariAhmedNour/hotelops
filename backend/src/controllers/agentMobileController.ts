import { NextFunction, Request, Response } from "express";
import { z } from "zod";

import { success } from "../utils/response";
import { agentMobileService } from "../services/agentMobileService";
import { safeText } from "../validators/common";
import { parseBody, parseId, parseQuery } from "../utils/validate";

/* ------------------------------------------------------------------ *
 *  Validation de TOUTES les entrees de l'app agent (avant : plusieurs
 *  champs passaient bruts au service : req.body.reason, progress, ...).
 * ------------------------------------------------------------------ */

const AVAILABILITY_STATUSES = [
  "AVAILABLE",
  "BUSY",
  "BREAK",
  "OFF_DUTY",
  "OFFLINE",
  "ON_LEAVE",
  "ON_CALL",
] as const;

const tasksQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  statusCode: z.string().trim().max(40).regex(/^[A-Za-z_]+$/).optional(),
});

const reasonSchema = z.object({ reason: safeText(1, 1000).optional() });

const progressSchema = z.object({
  progress: z.coerce.number().int().min(0).max(100),
  note: safeText(1, 1000).optional(),
});

const noteSchema = z.object({
  comment: safeText(1, 2000),
  isInternal: z
    .union([z.boolean(), z.enum(["true", "false"]).transform((value) => value === "true")])
    .optional(),
});

const photoMetaSchema = z.object({
  photoType: z.enum(["BEFORE", "DURING", "AFTER", "PROOF"]).optional(),
  caption: safeText(1, 300).optional(),
});

const availabilitySchema = z.object({
  availabilityStatus: z.enum(AVAILABILITY_STATUSES),
});

const materialSchema = z.object({
  name: safeText(1, 150),
  quantity: z.coerce.number().int().min(1).max(10_000),
  unit: safeText(1, 30).optional(),
});

type AuthRequest = Request & {
  user?: {
    userId: number;
    email: string;
    roleCode: string;
  };
};

const getUserId = (req: AuthRequest) => {
  if (!req.user?.userId) {
    const err = new Error("Non authentifié") as Error & {
      statusCode?: number;
    };

    err.statusCode = 401;
    throw err;
  }

  return req.user.userId;
};

const resolveSchema = z.object({
  resolutionNote: safeText(1, 5000),
  timeSpentMinutes: z.coerce.number().int().nonnegative().max(100_000).optional(),
  materialsUsed: z.array(materialSchema).max(50).optional(),
});

const partialResolveSchema = z.object({
  temporaryFixNote: safeText(3, 5000),
  followUpTitle: safeText(3, 200).optional(),
  followUpDescription: safeText(5, 5000),

  followUpPriorityId: z.coerce.number().int().positive().optional(),
  followUpCategoryId: z.coerce.number().int().positive().optional(),

  requiresExpertIntervention: z.boolean().optional(),

  expertReason: safeText(3, 2000),

  recommendedSpecialty: safeText(1, 150).optional(),

  timeSpentMinutes: z.coerce.number().int().nonnegative().max(100_000).optional(),

  materialsUsed: z.array(materialSchema).max(50).optional(),
});

export const agentMobileController = {
  getMe: async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const data = await agentMobileService.getMe(getUserId(req));
      return success(res, data);
    } catch (err) {
      next(err);
    }
  },

  getTodayStats: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const data = await agentMobileService.getTodayStats(
        getUserId(req)
      );

      return success(res, data);
    } catch (err) {
      next(err);
    }
  },

  getTasks: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const data = await agentMobileService.getTasks(
        getUserId(req),
        parseQuery(tasksQuerySchema, req.query)
      );

      return success(res, data);
    } catch (err) {
      next(err);
    }
  },

  getTaskById: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const data = await agentMobileService.getTaskById(
        getUserId(req),
        parseId(req.params.id)
      );

      return success(res, data);
    } catch (err) {
      next(err);
    }
  },

  acceptTask: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const data = await agentMobileService.acceptTask(
        getUserId(req),
        parseId(req.params.id)
      );

      return success(res, data, "Intervention acceptée");
    } catch (err) {
      next(err);
    }
  },

  startTask: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const data = await agentMobileService.startTask(
        getUserId(req),
        parseId(req.params.id)
      );

      return success(res, data, "Intervention démarrée");
    } catch (err) {
      next(err);
    }
  },

  pauseTask: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const data = await agentMobileService.pauseTask(
        getUserId(req),
        parseId(req.params.id),
        parseBody(reasonSchema, req.body ?? {}).reason
      );

      return success(res, data, "Intervention mise en pause");
    } catch (err) {
      next(err);
    }
  },

  pendingParts: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const data = await agentMobileService.pendingParts(
        getUserId(req),
        parseId(req.params.id),
        parseBody(reasonSchema, req.body ?? {}).reason
      );

      return success(res, data, "Ticket mis en attente de pièces");
    } catch (err) {
      next(err);
    }
  },

  needHelp: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const data = await agentMobileService.needHelp(
        getUserId(req),
        parseId(req.params.id),
        parseBody(reasonSchema, req.body ?? {}).reason
      );

      return success(res, data, "Demande d’aide envoyée");
    } catch (err) {
      next(err);
    }
  },

  updateProgress: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const body = parseBody(progressSchema, req.body);

      const data = await agentMobileService.updateProgress(
        getUserId(req),
        parseId(req.params.id),
        body.progress,
        body.note
      );

      return success(res, data, "Progression mise à jour");
    } catch (err) {
      next(err);
    }
  },

  resolveTask: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const body = resolveSchema.parse(req.body);

      const data = await agentMobileService.resolveTask(
        getUserId(req),
        parseId(req.params.id),
        body
      );

      return success(res, data, "Ticket résolu");
    } catch (err) {
      next(err);
    }
  },

  partialResolveTask: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const body = partialResolveSchema.parse(req.body);

      const data = await agentMobileService.partialResolveTask(
        getUserId(req),
        parseId(req.params.id),
        body
      );

      return success(
        res,
        data,
        "Ticket partiellement résolu et ticket de suivi créé."
      );
    } catch (err) {
      next(err);
    }
  },

  addNote: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const data = await agentMobileService.addNote(
        getUserId(req),
        parseId(req.params.id),
        parseBody(noteSchema, req.body)
      );

      return success(res, data, "Note ajoutée", 201);
    } catch (err) {
      next(err);
    }
  },

  addPhoto: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      if (!req.file) {
        const err = new Error("Fichier obligatoire") as Error & {
          statusCode?: number;
        };

        err.statusCode = 400;
        throw err;
      }

      const data = await agentMobileService.addPhoto(
        getUserId(req),
        parseId(req.params.id),
        req.file,
        parseBody(photoMetaSchema, req.body ?? {})
      );

      return success(res, data, "Photo ajoutée", 201);
    } catch (err) {
      next(err);
    }
  },

  updateAvailability: async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const { availabilityStatus } = parseBody(availabilitySchema, req.body);

      const data = await agentMobileService.updateAvailability(
        getUserId(req),
        availabilityStatus
      );

      return success(res, data, "Disponibilité mise à jour");
    } catch (err) {
      next(err);
    }
  },
};