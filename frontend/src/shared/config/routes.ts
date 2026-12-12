export const ROUTES = {
  LOGIN: "/login",
  SIGNUP: "/signup",

  DASHBOARD: "/dashboard",

  TICKETS: "/tickets",
  TICKET_CREATE: "/tickets/new",
  TICKET_DETAIL: "/tickets/:id",

  USERS: "/users",
  HOUSEKEEPING: "/housekeeping",
  STOCKS: "/stocks",
  STOCK_ITEM_CREATE: "/stocks/items/new",
  STOCK_ITEM_DETAIL: "/stocks/items/:id",
  STOCK_ITEM_EDIT: "/stocks/items/:id/edit",
  STOCK_SUPPLIERS: "/stocks/suppliers",
  STOCK_WAREHOUSES: "/stocks/warehouses",
  STOCK_CATEGORIES: "/stocks/categories",
  STOCK_MOVEMENTS: "/stocks/movements",
  STOCK_RECEIPT: "/stocks/receipt",
  STOCK_WORK_ORDERS: "/stocks/work-orders",
  STOCK_TICKET_PARTS: "/stocks/tickets/:ticketId",
  STOCK_ASSET_COSTS: "/stocks/asset-costs",
  STOCK_TOOLS: "/stocks/tools",
  STOCK_REPLENISHMENT: "/stocks/replenishment",
  STOCK_PURCHASE_ORDERS: "/stocks/purchase-orders",
  STOCK_PURCHASE_ORDER_NEW: "/stocks/purchase-orders/new",
  STOCK_PURCHASE_ORDER_DETAIL: "/stocks/purchase-orders/:id",
  STOCK_PURCHASE_ORDER_EDIT: "/stocks/purchase-orders/:id/edit",
  FINANCE: "/finance",
  REPORTS: "/reports",

  MAINTENANCE_STAFF: "/maintenance/staff",
  MAINTENANCE_STAFF_STATS: "/maintenance/staff/stats",
  MAINTENANCE_STAFF_TEAMS: "/maintenance/staff/teams",
  MAINTENANCE_STAFF_SKILLS: "/maintenance/staff/skills",
  MAINTENANCE_STAFF_CERTIFICATIONS: "/maintenance/staff/certifications",
  MAINTENANCE_STAFF_AGENT_CREATE: "/maintenance/staff/agents/new",
  MAINTENANCE_STAFF_AGENTS: "/maintenance/staff/agents",
  MAINTENANCE_STAFF_AGENT_DETAIL: "/maintenance/staff/agents/:id",

  LOCATIONS: "/locations",
  LOCATION_HISTORY: "/locations/:id/history",
  ASSETS: "/assets",
  QR_CODES: "/qr-codes",

  SERVICES: "/services",
  SERVICES_CATALOG: "/services/catalog",


} as const;