import { NextFunction, Request, Response, Router } from "express";
import { z } from "zod";
import fs from "fs";

import { publicTicketController } from "../controllers/publicTicketController";
import { upload, verifyUploads } from "../config/multer";
import { registry } from "../config/swagger";
import { publicWriteLimiter } from "../middleware/security";
import { safeText } from "../validators/common";
import { removeStoredFile } from '../utils/storedFiles';
const router = Router();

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

const createPublicTicketSchema = z.object({
  token: z.string().trim().min(10).max(128).regex(/^[A-Za-z0-9_-]+$/),
  description: safeText(5, 3000),
  // Ignorés : sur le formulaire public (QR), c'est l'agent IA qui classe le ticket.
  // Toujours acceptés pour ne pas casser une ancienne version de l'app.
  categoryId: z.coerce.number().int().positive().optional(),
  priorityId: z.coerce.number().int().positive().optional(),

  assetIds: z.preprocess(
    parseAssetIds,
    z.array(z.coerce.number().int().positive()).max(30)
  ),

  reporterType: z.enum([
    "CLIENT",
    "STAFF",
    "VISITOR",
    "OTHER",
    "ANONYMOUS",
  ]),

  fullName: safeText(1, 120).optional(),
  phone: z.string().trim().regex(/^\+?[0-9 ().-]{6,20}$/).optional().or(z.literal("")),
  email: z.string().trim().toLowerCase().max(254).email().optional().or(z.literal("")),
  roomNumber: z.string().trim().max(20).regex(/^[A-Za-z0-9 -]*$/).optional(),
  reservationCode: z.string().trim().max(40).regex(/^[A-Za-z0-9_-]*$/).optional(),
});

const validate =
  (schema: z.ZodSchema) =>
  (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      // Body refuse : on ne garde pas sur le disque les fichiers deja recus.
      const files = Array.isArray(req.files) ? req.files : [];
for (const file of files) void removeStoredFile(file.path);
      return res.status(400).json({
        success: false,
        message: "Données invalides",
        errors: result.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    req.body = result.data;
    next();
  };

registry.registerPath({
  method: "get",
  path: "/api/public/qr/{token}",
  tags: ["Public QR Tickets"],
  request: {
    params: z.object({
      token: z.string(),
    }),
  },
  responses: {
    200: {
      description: "Informations publiques du QR code et équipements",
    },
    404: {
      description: "QR code invalide ou désactivé",
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/api/public/tickets",
  tags: ["Public QR Tickets"],
  request: {
    body: {
      content: {
        "multipart/form-data": {
          schema: {
            type: "object",
            properties: {
              token: { type: "string" },
              description: { type: "string" },
              categoryId: { type: "number" },
              priorityId: { type: "number" },
              reporterType: { type: "string" },
              assetIds: {
                type: "string",
                example: "[1,2]",
              },
              fullName: { type: "string" },
              phone: { type: "string" },
              email: { type: "string" },
              roomNumber: { type: "string" },
              reservationCode: { type: "string" },
              files: {
                type: "array",
                items: {
                  type: "string",
                  format: "binary",
                },
              },
            },
          },
        },
      },
    },
  },
  responses: {
    201: {
      description: "Ticket créé depuis un QR code public",
    },
    400: {
      description: "Données invalides",
    },
  },
});

router.param("token", (req, res, next, value: string) => {
  if (!/^[A-Za-z0-9_-]{10,128}$/.test(value)) {
    return res.status(404).json({ success: false, message: "QR code invalide" });
  }
  next();
});

router.get("/qr/:token", publicTicketController.getQrInfo);

router.post(
  "/tickets",
  // Limiteur AVANT l'upload : on refuse avant d'ecrire 10 x 10 Mo sur le disque.
  publicWriteLimiter,
  upload.array("files", 10), verifyUploads,
  validate(createPublicTicketSchema),
  publicTicketController.createTicket
);

router.get("/categories", publicTicketController.getCategories);

router.get("/priorities", publicTicketController.getPriorities);

export default router;