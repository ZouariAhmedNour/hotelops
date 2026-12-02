export const ROLES = {
  ADMIN: "ADMIN",
  RECEPTION: "RECEPTION",
  CHEF_MAINT: "CHEF_MAINT",
  MAINTENANCE_AGENT: "MAINTENANCE_AGENT",
  HOUSEKEEPING: "HOUSEKEEPING",
  FINANCE: "FINANCE",
  /** Client inscrit depuis l'app mobile : aucun accès au back-office. */
  CLIENT: "CLIENT",
} as const;

export type RoleCode = (typeof ROLES)[keyof typeof ROLES];