// src/utils/requestUser.ts
import { AuthRequest } from '../middleware/auth';
import { STAFF_ROLES } from '../types/service.types';
import { unauthorized } from './appError';

/**
 * Vue back-office = utilisateur authentifie ET dont le role pilote les services.
 * Depuis l'arrivee du role CLIENT (inscription mobile), « etre connecte » ne
 * suffit plus : un client ne doit jamais voir les elements inactifs, ni les
 * commandes / reservations des autres.
 */
export const isStaffView = (req: AuthRequest): boolean => {
  const role = req.user?.roleCode;
  return role !== undefined && (STAFF_ROLES as readonly string[]).includes(role);
};

/** Id de l'utilisateur courant, ou `null` pour un appel anonyme. */
export const currentUserId = (req: AuthRequest): number | null => req.user?.id ?? null;

/**
 * Filtre « mes commandes / mes reservations » pour les listes.
 *  - personnel : `mine=true` restreint a ses propres elements, sinon tout ;
 *  - client    : TOUJOURS restreint a ses propres elements (anti-IDOR),
 *                quel que soit le parametre envoye.
 * Fail closed : sans utilisateur identifie => 401, jamais « tout ».
 */
export function mineFilter(req: AuthRequest, mine?: boolean): number | undefined {
  const id = req.user?.id;
  if (isStaffView(req)) {
    return mine ? id : undefined;
  }
  if (id === undefined) {
    throw unauthorized('Authentification requise');
  }
  return id;
}

/**
 * Proprietaire impose pour la lecture d'un element par id :
 * `undefined` pour le personnel (acces a tout), l'id du client sinon.
 */
export function ownerScope(req: AuthRequest): number | undefined {
  if (isStaffView(req)) return undefined;
  const id = req.user?.id;
  if (id === undefined) throw unauthorized('Authentification requise');
  return id;
}
