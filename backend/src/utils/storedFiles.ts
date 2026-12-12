// src/utils/storedFiles.ts
// Chemins des fichiers envoyés : URL Cloudinary (production) ou /uploads/<fichier> (local).
import fs from "fs";
import path from "path";
import { uploadDir } from "../config/env";
import { deleteByUrl } from "../config/cloudinary";

const isRemote = (filePath: string) => /^https?:\/\//i.test(filePath);

/** Valeur à enregistrer en base pour un fichier qui vient d'être envoyé. */
export function storedFilePath(file: { path: string; filename: string }): string {
  return isRemote(file.path) ? file.path : `/${uploadDir}/${file.filename}`;
}

/** Supprime un fichier enregistré, chez Cloudinary ou dans le dossier uploads. Ne lève jamais d'erreur. */
export async function removeStoredFile(filePath: string | null | undefined): Promise<void> {
  if (!filePath) return;
  if (isRemote(filePath)) {
    await deleteByUrl(filePath);
    return;
  }
  await fs.promises.unlink(path.join(__dirname, "../../", uploadDir, path.basename(filePath))).catch(() => undefined);
}