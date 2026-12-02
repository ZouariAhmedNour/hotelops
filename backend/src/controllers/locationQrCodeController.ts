import { Request, Response } from "express";
import { locationQrCodeService } from "../services/locationQrCodeService";
import { success } from "../utils/response";
import { z } from "zod";
import { parseBody, parseId } from "../utils/validate";
import { safeText } from "../validators/common";

const createQrSchema = z.object({
  locationId: z.coerce.number().int().positive().max(2_147_483_647),
  label: safeText(1, 120).optional(),
});

export const locationQrCodeController = {
  async getAll(req: Request, res: Response) {
    const qrCodes = await locationQrCodeService.getAll();
    return success(res, qrCodes);
  },

  async getById(req: Request, res: Response) {
    const id = parseId(req.params.id);
    const qrCode = await locationQrCodeService.getById(id);
    return success(res, qrCode);
  },

  async getByLocation(req: Request, res: Response) {
    const locationId = parseId(req.params.locationId, "locationId");
    const qrCodes = await locationQrCodeService.getByLocation(locationId);
    return success(res, qrCodes);
  },

  async create(req: Request, res: Response) {
    const user = (req as any).user;

    const body = parseBody(createQrSchema, req.body);

    const qrCode = await locationQrCodeService.create({
      locationId: body.locationId,
      label: body.label,
      createdByUserId: user?.id,
    });

    return success(res, qrCode, "Code QR créé avec succès");
  },

  async regenerate(req: Request, res: Response) {
    const user = (req as any).user;
    const id = parseId(req.params.id);

    const qrCode = await locationQrCodeService.regenerate(id, user?.id);

    return success(res, qrCode, "Code QR régénéré avec succès");
  },

  async toggleStatus(req: Request, res: Response) {
    const id = parseId(req.params.id);

    const qrCode = await locationQrCodeService.toggleStatus(id);

    return success(res, qrCode, "Statut du code QR modifié");
  },
};