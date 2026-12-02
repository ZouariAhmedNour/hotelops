// src/validators/common.ts
import { z } from "zod";

/**
 * Caracteres de controle (hors tabulation / retours a la ligne) : inutiles dans
 * un texte saisi, souvent utilises pour casser des logs ou des exports CSV.
 */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/**
 * Texte libre borne et nettoye. React echappe deja l'affichage (pas de XSS a
 * l'ecran) ; on refuse en plus les balises <script>/<iframe> et les gestionnaires
 * on*= pour ne pas stocker de charge utile qui ressortirait dans un export,
 * un email ou un PDF.
 */
export const safeText = (min = 1, max = 255) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((value) => !CONTROL_CHARS.test(value), "Caractères de contrôle interdits")
    .refine(
      (value) => !/<\s*\/?\s*(script|iframe|object|embed|svg)\b|\bon(?:error|load|unload|click|dblclick|mouse\w*|pointer\w*|touch\w*|focus\w*|blur|key\w*|submit|reset|change|input|select|toggle|wheel|scroll|drag\w*|drop|copy|cut|paste|animation\w*|transition\w*|begin|end|repeat|message|hashchange|popstate|resize|show|pageshow|beforeunload)\s*=|javascript:/i.test(value),
      "Contenu HTML / script interdit",
    );

export const positiveIntId = z.coerce.number().int().positive().max(2_147_483_647);

/** Pagination commune : limit plafonnee pour qu'un ?limit=100000 ne fasse pas tomber la base. */
export const paginationQuery = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
