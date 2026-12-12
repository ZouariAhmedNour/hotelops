// src/config/stockPermissions.ts
// =====================================================================
// Capacités du magasin de maintenance, associées aux rôles existants.
// SEUL endroit à modifier pour ajuster les droits : l'API applique ces
// règles (middleware requireStock) et le dashboard reçoit la même liste
// via GET /api/stock/permissions pour afficher ou masquer les actions.
// =====================================================================
import { NextFunction, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { error } from '../utils/response';

export const STOCK_CAPABILITIES = {
  /** Consulter le catalogue, les emplacements et (PR 2) les quantités. */
  VIEW: ['ADMIN', 'CHEF_MAINT', 'MAINTENANCE_AGENT', 'MAINTENANCE'],
  /** Créer / modifier / archiver les fiches articles. */
  MANAGE_ITEMS: ['ADMIN', 'CHEF_MAINT'],
  /** Gérer fournisseurs, catégories, magasins et emplacements. */
  MANAGE_SETTINGS: ['ADMIN', 'CHEF_MAINT'],
  /** Voir les prix d'achat et la valorisation. */
  VIEW_COSTS: ['ADMIN', 'CHEF_MAINT'],
  /** Consulter la piste d'audit. */
  VIEW_AUDIT: ['ADMIN', 'CHEF_MAINT'],
  /** Sortir des pièces et les retourner au magasin (techniciens compris). */
  ISSUE_STOCK: ['ADMIN', 'CHEF_MAINT', 'MAINTENANCE_AGENT', 'MAINTENANCE'],
  /** Réceptionner, transférer, mettre en quarantaine / libérer. */
  MOVE_STOCK: ['ADMIN', 'CHEF_MAINT'],
  /** Ajuster après comptage, rebuter, annuler un mouvement. */
  ADJUST_STOCK: ['ADMIN', 'CHEF_MAINT'],
  /** Réserver des pièces sur un ticket (techniciens compris). */
  RESERVE_STOCK: ['ADMIN', 'CHEF_MAINT', 'MAINTENANCE_AGENT', 'MAINTENANCE'],
  /** Créer une demande d'achat (techniciens compris). */
  REQUEST_PURCHASES: ['ADMIN', 'CHEF_MAINT', 'MAINTENANCE_AGENT', 'MAINTENANCE'],
  /** Traiter les demandes, préparer les bons de commande, réceptionner. */
  MANAGE_PURCHASES: ['ADMIN', 'CHEF_MAINT'],
  /** Valider un bon de commande (étape humaine obligatoire avant l'envoi). */
  APPROVE_PURCHASES: ['ADMIN', 'CHEF_MAINT'],
  /** Saisir des quantités comptées pendant un inventaire (techniciens compris). */
  COUNT_STOCK: ['ADMIN', 'CHEF_MAINT', 'MAINTENANCE_AGENT', 'MAINTENANCE'],
  /** Lancer, clôturer, valider ou annuler un inventaire (les écarts deviennent des ajustements). */
  MANAGE_COUNTS: ['ADMIN', 'CHEF_MAINT'],
  /** Tableau de bord et rapports du magasin. */
  VIEW_REPORTS: ['ADMIN', 'CHEF_MAINT'],
} as const;

export type StockCapability = keyof typeof STOCK_CAPABILITIES;

export function hasStockCapability(roleCode: string | undefined, capability: StockCapability): boolean {
  return !!roleCode && (STOCK_CAPABILITIES[capability] as readonly string[]).includes(roleCode);
}

export function stockCapabilitiesFor(roleCode: string | undefined): StockCapability[] {
  return (Object.keys(STOCK_CAPABILITIES) as StockCapability[]).filter((capability) =>
    hasStockCapability(roleCode, capability),
  );
}

/** Middleware : exige une capacité (à placer après authenticate). */
export const requireStock =
  (capability: StockCapability) => (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      error(res, 'Non authentifié', 401);
      return;
    }
    if (!hasStockCapability(req.user.roleCode, capability)) {
      error(res, 'Accès interdit : droits insuffisants sur le magasin', 403);
      return;
    }
    next();
  };
