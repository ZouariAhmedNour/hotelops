import type { ElementType } from "react";
import {
  LayoutGrid,
  BrushCleaning,
  Wrench,
  Boxes,
  Wallet,
  Users,
  BarChart3,
  UserCog,
  QrCode,
  MapPinned,
  PackageSearch,
  ConciergeBell,
} from "lucide-react";

import { ROUTES } from "./routes";
import { ROLES, type RoleCode } from "./roles";

export type NavigationSection = "operations" | "administration";

export interface NavigationChildItem {
  label: string;
  path: string;
  allowedRoles: RoleCode[];
}

export interface NavigationItem {
  label: string;
  path: string;
  icon: ElementType;
  section: NavigationSection;
  allowedRoles: RoleCode[];
  children?: NavigationChildItem[];
}

export const NAVIGATION_ITEMS: NavigationItem[] = [
  {
    label: "Accueil",
    path: ROUTES.DASHBOARD,
    icon: LayoutGrid,
    section: "operations",
    allowedRoles: [
      ROLES.ADMIN,
      ROLES.RECEPTION,
      ROLES.CHEF_MAINT,
      ROLES.MAINTENANCE_AGENT,
      ROLES.HOUSEKEEPING,
      ROLES.FINANCE,
    ],
  },
  {
    label: "Housekeeping",
    path: ROUTES.HOUSEKEEPING,
    icon: BrushCleaning,
    section: "operations",
    allowedRoles: [ROLES.ADMIN, ROLES.RECEPTION, ROLES.HOUSEKEEPING],
  },
  {
    label: "Maintenance",
    path: ROUTES.TICKETS,
    icon: Wrench,
    section: "operations",
    // L'agent suit ses tickets depuis son tableau de bord (la liste complète lui est interdite par l'API).
    allowedRoles: [ROLES.ADMIN, ROLES.RECEPTION, ROLES.CHEF_MAINT],
  },
  {
    label: "Services clients",
    path: ROUTES.SERVICES,
    icon: ConciergeBell,
    section: "operations",
    allowedRoles: [ROLES.ADMIN, ROLES.RECEPTION],
    children: [
      {
        label: "Suivi en temps réel",
        path: ROUTES.SERVICES,
        allowedRoles: [ROLES.ADMIN, ROLES.RECEPTION],
      },
      {
        label: "Catalogue",
        path: ROUTES.SERVICES_CATALOG,
        allowedRoles: [ROLES.ADMIN, ROLES.RECEPTION],
      },
    ],
  },
  {
    label: "Stock & Achats",
    path: ROUTES.STOCKS,
    icon: Boxes,
    section: "operations",
    allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT, ROLES.MAINTENANCE_AGENT],
    children: [
      {
        label: "Tableau de bord",
        path: ROUTES.STOCK_DASHBOARD,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT],
      },
      {
        label: "Magasin de poche",
        path: ROUTES.STOCK_MOBILE,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT, ROLES.MAINTENANCE_AGENT],
      },
      {
        label: "Catalogue",
        path: ROUTES.STOCKS,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT, ROLES.MAINTENANCE_AGENT],
      },
      {
        label: "Magasins & emplacements",
        path: ROUTES.STOCK_WAREHOUSES,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT, ROLES.MAINTENANCE_AGENT],
      },
      {
        label: "Catégories",
        path: ROUTES.STOCK_CATEGORIES,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT],
      },
      {
        label: "Fournisseurs",
        path: ROUTES.STOCK_SUPPLIERS,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT],
      },
      {
        label: "Outillage",
        path: ROUTES.STOCK_TOOLS,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT, ROLES.MAINTENANCE_AGENT],
      },
      {
        label: "Pièces par ticket",
        path: ROUTES.STOCK_WORK_ORDERS,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT, ROLES.MAINTENANCE_AGENT],
      },
      {
        label: "Coûts par équipement",
        path: ROUTES.STOCK_ASSET_COSTS,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT],
      },
      {
        label: "Mouvements",
        path: ROUTES.STOCK_MOVEMENTS,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT, ROLES.MAINTENANCE_AGENT],
      },
      {
        label: "Réception",
        path: ROUTES.STOCK_RECEIPT,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT],
      },
      {
        label: "Réapprovisionnement",
        path: ROUTES.STOCK_REPLENISHMENT,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT, ROLES.MAINTENANCE_AGENT],
      },
      {
        label: "Bons de commande",
        path: ROUTES.STOCK_PURCHASE_ORDERS,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT],
      },
      {
        label: "Inventaires",
        path: ROUTES.STOCK_COUNTS,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT, ROLES.MAINTENANCE_AGENT],
      },
      {
        label: "Rapports",
        path: ROUTES.STOCK_REPORTS,
        allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT],
      },
    ],
  },
  {
    label: "Finance",
    path: ROUTES.FINANCE,
    icon: Wallet,
    section: "administration",
    allowedRoles: [ROLES.ADMIN, ROLES.FINANCE],
  },
  {
    label: "Ressources Humaines",
    path: ROUTES.USERS,
    icon: Users,
    section: "administration",
    allowedRoles: [ROLES.ADMIN],
  },
  {
    label: "Équipes & Agents",
    path: ROUTES.MAINTENANCE_STAFF,
    icon: UserCog,
    section: "administration",
    allowedRoles: [ROLES.ADMIN],
    children: [
      {
        label: "Statistiques",
        path: ROUTES.MAINTENANCE_STAFF_STATS,
        allowedRoles: [ROLES.ADMIN],
      },
      {
        label: "Équipes",
        path: ROUTES.MAINTENANCE_STAFF_TEAMS,
        allowedRoles: [ROLES.ADMIN],
      },
      {
        label: "Compétences",
        path: ROUTES.MAINTENANCE_STAFF_SKILLS,
        allowedRoles: [ROLES.ADMIN],
      },

      {
        label: "Certifications",
        path: ROUTES.MAINTENANCE_STAFF_CERTIFICATIONS,
        allowedRoles: [ROLES.ADMIN],
      },

      {
        label: "Créer agent",
        path: ROUTES.MAINTENANCE_STAFF_AGENT_CREATE,
        allowedRoles: [ROLES.ADMIN],
      },
      {
        label: "Liste agents",
        path: ROUTES.MAINTENANCE_STAFF_AGENTS,
        allowedRoles: [ROLES.ADMIN],
      },
    ],
  },
  {
    label: "Rapports",
    path: ROUTES.REPORTS,
    icon: BarChart3,
    section: "administration",
    allowedRoles: [ROLES.ADMIN, ROLES.CHEF_MAINT, ROLES.FINANCE],
  },

  {
    label: "Endroits",
    path: ROUTES.LOCATIONS,
    icon: MapPinned,
    section: "administration",
    allowedRoles: [ROLES.ADMIN],
  },
   {
    label: "Équipements",
    path: ROUTES.ASSETS,
    icon: PackageSearch,
    section: "administration",
    allowedRoles: [ROLES.ADMIN],
  },
  {
    label: "Codes QR",
    path: ROUTES.QR_CODES,
    icon: QrCode,
    section: "administration",
    allowedRoles: [ROLES.ADMIN],
  },
];
