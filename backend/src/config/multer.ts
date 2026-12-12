import multer, { FileFilterCallback, StorageEngine } from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import { uploadDir } from "./env";
import { error } from "../utils/response";
import { findInputViolation } from "../middleware/security";
import { cloudinaryEnabled, uploadBuffer } from "./cloudinary";

// Dossier calculé une seule fois, et créé s'il n'existe pas
const uploadPath = path.join(__dirname, "../../", uploadDir);
fs.mkdirSync(uploadPath, { recursive: true });

/**
 * Types autorisés -> extension imposée.
 * L'extension vient du type MIME validé, JAMAIS de file.originalname :
 * sinon « photo.html » envoyé avec un faux type image/png serait servi
 * comme une page HTML (XSS stockée sur le domaine de l'API).
 */
const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
  "video/mp4": ".mp4",
  // Photos iPhone (l'app mobile les envoie telles quelles)
  "image/heic": ".heic",
  "image/heif": ".heif",
};

// 🔹 Fichier gardé en mémoire : il n'est écrit (Cloudinary ou disque) qu'après les contrôles.
const storage: StorageEngine = multer.memoryStorage();


// 🔹 File filter (1er filtre, sur le type déclaré par le client)
const fileFilter = (_req: Request, file: Express.Multer.File, cb: FileFilterCallback) => {
  if (Object.prototype.hasOwnProperty.call(ALLOWED_TYPES, file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Type de fichier non autorisé"));
  }
};

// 🔹 Upload instance
export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
    files: 10,
    fields: 30,
    fieldSize: 100 * 1024,
  },
});

/* ------------------------------------------------------------------ *
 *  2e filtre : signature binaire réelle (« magic bytes »)
 *  Le type MIME envoyé par le client est falsifiable ; les premiers
 *  octets du fichier ne le sont pas sans casser le fichier.
 * ------------------------------------------------------------------ */

function matchesSignature(mimetype: string, head: Buffer): boolean {
  switch (mimetype) {
    case "image/jpeg":
      return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    case "image/png":
      return head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/webp":
      return head.toString("ascii", 0, 4) === "RIFF" && head.toString("ascii", 8, 12) === "WEBP";
    case "application/pdf":
      return head.toString("ascii", 0, 5) === "%PDF-";
    case "video/mp4":
      return head.toString("ascii", 4, 8) === "ftyp";
    case "image/heic":
    case "image/heif":
      return (
        head.toString("ascii", 4, 8) === "ftyp" &&
        ["heic", "heix", "hevc", "mif1", "msf1", "heif"].includes(head.toString("ascii", 8, 12))
      );
    default:
      return false;
  }
}

function readHead(file: Express.Multer.File): Buffer {
  return file.buffer.subarray(0, 16);
}

function collectFiles(req: Request): Express.Multer.File[] {
  if (req.file) return [req.file];
  if (Array.isArray(req.files)) return req.files;
  if (req.files && typeof req.files === "object") return Object.values(req.files).flat();
  return [];
}

/** Dossier Cloudinary selon la route : /api/tickets/... -> "tickets". */
function folderFor(req: Request): string {
  const segment = req.baseUrl.split("/").filter(Boolean).pop() ?? "divers";
  return segment.replace(/[^a-z0-9-]/gi, "") || "divers";
}

/** Sans Cloudinary (développement) : on écrit sur le disque comme avant. */
async function saveLocally(file: Express.Multer.File): Promise<void> {
  const filename = `attachment-${crypto.randomUUID()}${ALLOWED_TYPES[file.mimetype] ?? ".bin"}`;
  const fullPath = path.join(uploadPath, filename);
  await fs.promises.writeFile(fullPath, file.buffer);
  file.filename = filename;
  file.path = fullPath;
}

/** À placer juste après upload.single(...) / upload.array(...). */
export async function verifyUploads(req: Request, res: Response, next: NextFunction) {
  const files = collectFiles(req);

  // Les champs texte d'un formulaire multipart ne sont parses qu'ici (par multer),
  // APRES le pare-feu global : on leur applique donc le meme controle.
  const bodyViolation = findInputViolation(req.body, "body");
  if (bodyViolation) {
    error(res, "Données invalides", 422, [bodyViolation]);
    return;
  }

  const invalid = files.filter((file) => !matchesSignature(file.mimetype, readHead(file)));
  if (invalid.length > 0) {
    // Rien n'a encore été écrit : il n'y a rien à supprimer.
    error(res, "Le contenu du fichier ne correspond pas à son type", 415);
    return;
  }

  try {
    for (const file of files) {
      if (cloudinaryEnabled) {
        const result = await uploadBuffer(file.buffer, folderFor(req));
        file.path = result.secure_url; // URL https complète, à enregistrer en base
        file.filename = result.public_id;
      } else {
        await saveLocally(file);
      }
    }
    } catch (err) {
    console.error("[upload] Envoi du fichier impossible :", (err as { message?: string })?.message ?? err);
    error(res, "Impossible d'enregistrer le fichier, réessayez", 502);
    return;
  }
  next();
}
