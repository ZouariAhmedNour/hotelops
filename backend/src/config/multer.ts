import multer, { FileFilterCallback, StorageEngine } from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import { uploadDir } from "./env";
import { error } from "../utils/response";
import { findInputViolation } from "../middleware/security";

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

// 🔹 Storage configuration
const storage: StorageEngine = multer.diskStorage({
  destination: (_req: Request, _file, cb) => {
    cb(null, uploadPath);
  },

  filename: (_req: Request, file, cb) => {
    // UUID v4 : nom impossible à deviner (les fichiers sont servis sans auth).
    cb(null, `attachment-${crypto.randomUUID()}${ALLOWED_TYPES[file.mimetype] ?? ".bin"}`);
  },
});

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

function readHead(filePath: string): Buffer {
  const fd = fs.openSync(filePath, "r");
  try {
    const buffer = Buffer.alloc(16);
    fs.readSync(fd, buffer, 0, 16, 0);
    return buffer;
  } finally {
    fs.closeSync(fd);
  }
}

function collectFiles(req: Request): Express.Multer.File[] {
  if (req.file) return [req.file];
  if (Array.isArray(req.files)) return req.files;
  if (req.files && typeof req.files === "object") return Object.values(req.files).flat();
  return [];
}

/** À placer juste après upload.single(...) / upload.array(...). */
export function verifyUploads(req: Request, res: Response, next: NextFunction) {
  const files = collectFiles(req);
  const invalid = files.filter((file) => {
    try {
      return !matchesSignature(file.mimetype, readHead(file.path));
    } catch {
      return true;
    }
  });

  // Les champs texte d'un formulaire multipart ne sont parses qu'ici (par multer),
  // APRES le pare-feu global : on leur applique donc le meme controle.
  const bodyViolation = findInputViolation(req.body, "body");
  if (bodyViolation) {
    for (const file of files) fs.promises.unlink(file.path).catch(() => undefined);
    error(res, "Données invalides", 422, [bodyViolation]);
    return;
  }

  if (invalid.length > 0) {
    // On supprime TOUS les fichiers de la requête : rien de douteux ne reste sur le disque.
    for (const file of files) fs.promises.unlink(file.path).catch(() => undefined);
    error(res, "Le contenu du fichier ne correspond pas à son type", 415);
    return;
  }
  next();
}
