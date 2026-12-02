// Types du module « Services clients » (miroir des réponses du backend
// /api/services/*). Les montants Decimal arrivent en chaînes depuis Prisma.

export const SERVICE_DOMAINS = [
  "ROOM_SERVICE",
  "RESTAURANT",
  "SPA",
  "PLAYROOM",
  "POOL",
  "FITNESS",
  "ACTIVITY",
  "CONCIERGERIE",
] as const;
export type ServiceDomain = (typeof SERVICE_DOMAINS)[number];

export const ORDER_STATUSES = [
  "NEW",
  "PREPARING",
  "READY",
  "DELIVERING",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const BOOKING_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Même machine à états que le backend (types/service.types.ts). */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  NEW: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY", "CANCELLED"],
  READY: ["DELIVERING", "CANCELLED"],
  DELIVERING: ["DELIVERED", "CANCELLED"],
  DELIVERED: [],
  CANCELLED: [],
};

export const BOOKING_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED", "NO_SHOW"],
  CONFIRMED: ["COMPLETED", "CANCELLED", "NO_SHOW"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export type Money = string | number | null;

export interface PersonRef {
  id: number;
  firstName: string;
  lastName: string;
}

export interface ServiceCategory {
  id: number;
  name: string;
  code: string;
  domain: ServiceDomain;
  icon?: string | null;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  _count?: { items: number };
}

export interface ServiceItem {
  id: number;
  categoryId: number;
  domain: ServiceDomain;
  name: string;
  description?: string | null;
  photos: string[];
  price: Money;
  priceMin: Money;
  priceMax: Money;
  durationMinutes: number | null;
  prepTimeMinutes: number | null;
  allergens: string[];
  isAvailable: boolean;
  isActive: boolean;
  sortOrder: number;
  category?: { id: number; name: string; code: string; domain: ServiceDomain };
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  items: T[];
  meta: PageMeta;
}

export interface CategoryPayload {
  name: string;
  code: string;
  domain: ServiceDomain;
  icon?: string;
  description?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface ItemPayload {
  categoryId: number;
  name: string;
  description?: string;
  price?: number;
  priceMin?: number;
  priceMax?: number;
  durationMinutes?: number;
  prepTimeMinutes?: number;
  allergens?: string[];
  isAvailable?: boolean;
  sortOrder?: number;
  isActive?: boolean;
}

export interface LiveOrder {
  id: number;
  orderNumber: string;
  status: OrderStatus;
  roomNumber: string | null;
  totalAmount: Money;
  isPaid: boolean;
  comment: string | null;
  createdAt: string;
  user: PersonRef | null;
  lines: { id: number; quantity: number; item: { name: string } }[];
}

export interface LiveBooking {
  id: number;
  bookingNumber: string;
  domain: ServiceDomain;
  status: BookingStatus;
  bookingDate: string;
  startTime: string;
  durationMinutes: number | null;
  partySize: number | null;
  roomNumber: string | null;
  notes: string | null;
  createdAt: string;
  item: { id: number; name: string } | null;
  table: { id: number; name: string } | null;
  therapist: PersonRef | null;
  user: PersonRef | null;
}

export interface LiveActivity {
  orders: LiveOrder[];
  bookings: LiveBooking[];
}

export interface ServiceKpis {
  generatedAt: string;
  orders: {
    today: number;
    todayByStatus: Partial<Record<OrderStatus, number>>;
    active: number;
    revenueToday: number;
    unpaidDelivered: number;
    avgDeliveryMinutes: number;
  };
  bookings: {
    today: number;
    todayByStatus: Partial<Record<BookingStatus, number>>;
    todayByDomain: Partial<Record<ServiceDomain, number>>;
    pendingToConfirm: number;
  };
  catalog: {
    activeCategories: number;
    activeItems: number;
    unavailableItems: number;
  };
  last7Days: { day: string; orders: number; revenue: number }[];
}

export type ServiceEventType =
  | "order.created"
  | "order.updated"
  | "booking.created"
  | "booking.updated"
  | "catalog.changed";

export interface ServiceEvent {
  type: ServiceEventType;
  id?: number;
  reference?: string;
  domain?: ServiceDomain;
  status?: string;
  at: string;
}
