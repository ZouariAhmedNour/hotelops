import { NextFunction, Request, Response } from "express";
import { z } from "zod";

import * as ticketService from "../services/ticketService";
import { success } from "../utils/response";
import { STAFF_ROLE_CODES, type AuthRequest } from "../middleware/auth";
import { prisma } from "../config/prisma";
import { notFound } from "../utils/appError";
import { parseId, parseQuery } from "../utils/validate";
import { safeText } from "../validators/common";

/* ------------------------------------------------------------------ *
 *  Controle d'acces fin : un CLIENT ne voit que les tickets qu'il a
 *  lui-meme signales, et jamais les commentaires internes.
 * ------------------------------------------------------------------ */

const isStaff = (req: AuthRequest): boolean =>
  !!req.user && (STAFF_ROLE_CODES as readonly string[]).includes(req.user.roleCode);

async function assertTicketAccess(req: AuthRequest, ticketId: number): Promise<void> {
  if (isStaff(req)) return;
  const ticket = await prisma.maintenanceTicket.findUnique({
    where: { id: ticketId },
    select: { reportedByUserId: true },
  });
  // 404 plutot que 403 : on ne confirme pas l'existence d'un ticket d'autrui.
  if (!ticket || ticket.reportedByUserId !== req.user?.userId) {
    throw notFound("Ticket introuvable");
  }
}

/** Query de liste : whitelist des tris + pagination plafonnee (anti-DoS). */
const SORTABLE_FIELDS = [
  "createdAt",
  "updatedAt",
  "dueAt",
  "ticketNumber",
  "title",
  "progress",
  "urgencyLevel",
  "resolvedAt",
] as const;

const optionalId = z.coerce.number().int().positive().max(2_147_483_647).optional();
const boolString = z.enum(["true", "false"]).optional();
const isoDate = z
  .string()
  .max(40)
  .refine((value) => !Number.isNaN(Date.parse(value)), "Date invalide")
  .optional();

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  statusId: optionalId,
  priorityId: optionalId,
  assignedToUserId: optionalId,
  locationId: optionalId,
  categoryId: optionalId,
  statusCode: z.string().trim().max(40).regex(/^[A-Za-z_]*$/).optional(),
  priorityCode: z.string().trim().max(40).regex(/^[A-Za-z_]*$/).optional(),
  search: z.string().trim().max(100).optional(),
  unassignedOnly: boolString,
  overdueOnly: boolString,
  reportedFrom: z.string().trim().max(40).optional(),
  dateFrom: isoDate,
  dateTo: isoDate,
  sortBy: z.enum(SORTABLE_FIELDS).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
});

const parseAssetIds = (value: unknown) => {
  if (value === undefined || value === null || value === "") {
    return [];
  }

  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();

    if (!trimmed) {
      return [];
    }

    try {
      const parsed = JSON.parse(trimmed);

      if (Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      return trimmed.split(",").map((item) => item.trim());
    }
  }

  return value;
};

/** Champ multipart vide ("") => absent. */
const emptyToUndefined = (value: unknown) =>
  value === "" || value === null || value === "null" || value === "undefined" ? undefined : value;

const createSchema = z.object({
  // Titre, catégorie et priorité deviennent facultatifs : depuis l'app mobile,
  // c'est l'agent IA qui les déduit de la description et de l'équipement.
  // Le .optional() extérieur accepte une clé absente ; l'intérieur accepte "" (vidé par emptyToUndefined).
  title: z.preprocess(emptyToUndefined, safeText(3, 150).optional()).optional(),
  description: safeText(5, 5000),
  locationId: z.coerce.number().int().positive(),
  categoryId: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()).optional(),
  priorityId: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()).optional(),
  reportedFrom: z.enum(["mobile", "web", "reception"]).optional(),
  urgencyLevel: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(5).optional()).optional(),
  assetIds: z
    .preprocess(parseAssetIds, z.array(z.coerce.number().int().positive()).max(30))
    .default([]),
});

const assignSchema = z.object({
  assignedToUserId: z.coerce.number().int().positive(),
  note: safeText(1, 1000).optional(),
});

const changeStatusSchema = z.object({
  statusCode: z.string().trim().min(1).max(40).regex(/^[A-Za-z_]+$/),
  message: safeText(1, 2000).optional(),
});

const commentSchema = z.object({
  comment: safeText(1, 2000),
  // z.coerce.boolean() transformerait la chaine "false" en true : on parse explicitement.
  isInternal: z
    .union([z.boolean(), z.enum(["true", "false"]).transform((value) => value === "true")])
    .optional(),
});

const attachmentSchema = z.object({
  photoType: z.enum(["BEFORE", "DURING", "AFTER", "PROOF"]).optional(),
  caption: safeText(1, 300).optional(),
});

const materialSchema = z.object({
  name: safeText(1, 150),
  quantity: z.coerce.number().int().positive().max(10_000).optional(),
  unit: safeText(1, 30).optional(),
});

export const create = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      throw Object.assign(new Error("Non authentifié"), {
        statusCode: 401,
      });
    }

    const parsed = createSchema.parse(req.body);
    const files = (req.files as Express.Multer.File[]) || [];

    // Un client ne fixe ni la catégorie, ni la priorité, ni l'urgence de son
    // ticket (sinon tout le monde se déclarerait « critique ») : c'est l'agent IA
    // qui tranche. Le personnel peut toujours les imposer depuis le dashboard.
    const data = isStaff(req)
      ? parsed
      : { ...parsed, categoryId: undefined, priorityId: undefined, urgencyLevel: undefined };

    const ticket = await ticketService.createTicket(
      data,
      req.user.userId,
      files
    );

    return success(res, ticket, "Ticket créé", 201);
  } catch (error) {
    next(error);
  }
};

export const list = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const query = parseQuery(listQuerySchema, req.query);
    const result = await ticketService.listTickets({
      ...query,
      page: query.page?.toString(),
      limit: query.limit?.toString(),
      statusId: query.statusId?.toString(),
      priorityId: query.priorityId?.toString(),
      assignedToUserId: query.assignedToUserId?.toString(),
      locationId: query.locationId?.toString(),
      categoryId: query.categoryId?.toString(),
    });

    return success(res, result);
  } catch (error) {
    next(error);
  }
};

export const getOne = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const ticketId = parseId(req.params.id);
    await assertTicketAccess(req, ticketId);

    const ticket = await ticketService.getTicketById(ticketId);

    if (!isStaff(req) && Array.isArray((ticket as { comments?: unknown }).comments)) {
      const withComments = ticket as typeof ticket & { comments: { isInternal: boolean }[] };
      return success(res, {
        ...withComments,
        comments: withComments.comments.filter((comment) => !comment.isInternal),
      });
    }

    return success(res, ticket);
  } catch (error) {
    next(error);
  }
};

export const assign = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      throw Object.assign(new Error("Non authentifié"), {
        statusCode: 401,
      });
    }

    const body = assignSchema.parse(req.body);

    const ticket = await ticketService.assignTicket(
      Number(req.params.id),
      body.assignedToUserId,
      req.user.userId,
      body.note
    );

    return success(res, ticket, "Ticket assigné");
  } catch (error) {
    next(error);
  }
};

export const changeStatus = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      throw Object.assign(new Error("Non authentifié"), {
        statusCode: 401,
      });
    }

    const body = changeStatusSchema.parse(req.body);

    const ticket = await ticketService.changeStatus(
      Number(req.params.id),
      body.statusCode,
      req.user.userId,
      body.message
    );

    return success(res, ticket, "Statut mis à jour");
  } catch (error) {
    next(error);
  }
};

export const addComment = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      throw Object.assign(new Error("Non authentifié"), {
        statusCode: 401,
      });
    }

    const ticketId = parseId(req.params.id);
    // Validation AVANT tout acces base : une saisie piegee est refusee sans requete SQL.
    const body = commentSchema.parse(req.body);
    await assertTicketAccess(req, ticketId);

    const comment = await ticketService.addComment(
      ticketId,
      req.user.userId,
      body.comment,
      // Un client ne peut jamais ecrire un commentaire « interne ».
      isStaff(req) ? body.isInternal ?? false : false
    );

    return success(res, comment, "Commentaire ajouté", 201);
  } catch (error) {
    next(error);
  }
};

export const addAttachment = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      throw Object.assign(new Error("Non authentifié"), {
        statusCode: 401,
      });
    }

    if (!req.file) {
      throw Object.assign(new Error("Fichier manquant"), {
        statusCode: 400,
      });
    }

    const ticketId = parseId(req.params.id);
    const meta = attachmentSchema.parse(req.body);
    await assertTicketAccess(req, ticketId);

    const attachment = await ticketService.addAttachment(
      ticketId,
      req.user.userId,
      req.file,
      meta.photoType,
      meta.caption
    );

    return success(res, attachment, "Pièce jointe ajoutée", 201);
  } catch (error) {
    next(error);
  }
};

export const addMaterial = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user) {
      throw Object.assign(new Error("Non authentifié"), {
        statusCode: 401,
      });
    }

    const body = materialSchema.parse(req.body);

    const material = await ticketService.addMaterial(
      Number(req.params.id),
      req.user.userId,
      body
    );

    return success(res, material, "Matériel ajouté", 201);
  } catch (error) {
    next(error);
  }
};

export const statsOverview = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const stats = await ticketService.getStatsOverview();

    return success(res, stats);
  } catch (error) {
    next(error);
  }
};

export const statsCharts = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const charts = await ticketService.getStatsCharts();

    return success(res, charts);
  } catch (error) {
    next(error);
  }
};

export const kanban = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const kanbanData = await ticketService.getKanban();

    return success(res, kanbanData);
  } catch (error) {
    next(error);
  }
};