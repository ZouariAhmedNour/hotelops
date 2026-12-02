// src/validators/authValidators.ts
import { z } from "zod";
import { safeText } from "./common";

/**
 * Email normalise (trim + minuscules) : evite les doublons « A@x.com » / « a@x.com »
 * et les contournements de l'unicite.
 */
const email = z.string().trim().toLowerCase().max(254).email("Email invalide");

/**
 * Regle d'origine conservee (mode test) : 8 caracteres minimum, sans exigence
 * de majuscule / chiffre. Seule borne ajoutee : 72 caracteres maximum, car
 * bcrypt ignore tout ce qui depasse 72 octets (deux mots de passe differents
 * donneraient le meme hash).
 */
const password = z.string().min(8, "8 caractères minimum").max(72, "72 caractères maximum");

export const registerSchema = z
  .object({
    firstName: safeText(1, 80),
    lastName: safeText(1, 80),
    email,
    password,
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ().-]{6,20}$/, "Téléphone invalide")
      .optional(),
  });
// Pas de .strict() ici : l'ancien formulaire du dashboard envoie encore `roleId`.
// Zod le RETIRE (strip) : le role est toujours CLIENT, quoi que le client envoie.

export const loginSchema = z
  .object({
    email,
    // Pas de regles de complexite au login (comptes anciens), juste des bornes.
    password: z.string().min(1).max(128),
  })
  .strict();
