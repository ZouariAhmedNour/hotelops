// src/config/cloudinary.ts
// Stockage des fichiers envoyés (photos, PDF, vidéos) chez Cloudinary :
// le disque de Render est effacé à chaque redéploiement ou redémarrage.
import "./env"; // charge le .env avant de lire les variables
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";

const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;

/** Sans les 3 variables, on reste en stockage local (pratique en développement). */
export const cloudinaryEnabled = Boolean(CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET);

if (cloudinaryEnabled) {
  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
    secure: true, // URL en https
  });
}

/** Envoie un fichier gardé en mémoire dans le dossier hotelops/<folder>. */
export function uploadBuffer(buffer: Buffer, folder: string): Promise<UploadApiResponse> {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: `hotelops/${folder}`, resource_type: "auto" },
      (err, result) => (err || !result ? reject(err ?? new Error("Envoi Cloudinary impossible")) : resolve(result)),
    );
    stream.end(buffer);
  });
}

/**
 * Supprime un fichier à partir de son URL Cloudinary.
 * https://res.cloudinary.com/<cloud>/<type>/upload/v123/hotelops/tickets/abc.jpg
 *   -> type = image, public_id = hotelops/tickets/abc
 */
export async function deleteByUrl(url: string | null | undefined): Promise<void> {
  if (!cloudinaryEnabled || !url || !url.includes("res.cloudinary.com")) return;
  const match = url.match(/\/(image|video|raw)\/upload\/(?:v\d+\/)?(.+)$/);
  if (!match) return;
  const [, resourceType, rest] = match;
  const publicId = resourceType === "raw" ? rest : rest.replace(/\.[^/.]+$/, "");
  await cloudinary.uploader.destroy(publicId, { resource_type: resourceType }).catch(() => undefined);
}