import type { BookingStatus, OrderStatus, ServiceDomain, Money } from "../types/services.types";

export const DOMAIN_LABELS: Record<ServiceDomain, string> = {
  ROOM_SERVICE: "Room service",
  RESTAURANT: "Restaurant",
  SPA: "Spa",
  PLAYROOM: "Espace enfants",
  POOL: "Piscine",
  FITNESS: "Fitness",
  ACTIVITY: "Activités",
  CONCIERGERIE: "Conciergerie",
};

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; className: string }> = {
  NEW: { label: "Nouvelle", className: "bg-sky-100 text-sky-800" },
  PREPARING: { label: "En préparation", className: "bg-amber-100 text-amber-800" },
  READY: { label: "Prête", className: "bg-violet-100 text-violet-800" },
  DELIVERING: { label: "En livraison", className: "bg-indigo-100 text-indigo-800" },
  DELIVERED: { label: "Livrée", className: "bg-emerald-100 text-emerald-800" },
  CANCELLED: { label: "Annulée", className: "bg-slate-200 text-slate-600" },
};

export const BOOKING_STATUS_META: Record<BookingStatus, { label: string; className: string }> = {
  PENDING: { label: "À confirmer", className: "bg-amber-100 text-amber-800" },
  CONFIRMED: { label: "Confirmée", className: "bg-sky-100 text-sky-800" },
  COMPLETED: { label: "Terminée", className: "bg-emerald-100 text-emerald-800" },
  CANCELLED: { label: "Annulée", className: "bg-slate-200 text-slate-600" },
  NO_SHOW: { label: "Absent", className: "bg-red-100 text-red-700" },
};

/** Libellé du bouton qui fait passer À ce statut. */
export const ORDER_ACTION_LABELS: Record<OrderStatus, string> = {
  NEW: "Nouvelle",
  PREPARING: "Lancer la préparation",
  READY: "Marquer prête",
  DELIVERING: "Partir en livraison",
  DELIVERED: "Marquer livrée",
  CANCELLED: "Annuler",
};

export const BOOKING_ACTION_LABELS: Record<BookingStatus, string> = {
  PENDING: "À confirmer",
  CONFIRMED: "Confirmer",
  COMPLETED: "Terminer",
  CANCELLED: "Annuler",
  NO_SHOW: "Absent",
};

const currency = new Intl.NumberFormat("fr-TN", {
  style: "currency",
  currency: "TND",
  maximumFractionDigits: 2,
});

export const formatMoney = (value: Money | undefined): string => {
  if (value === null || value === undefined || value === "") return "—";
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? currency.format(amount) : "—";
};

export const formatDay = (iso: string): string =>
  new Date(iso).toLocaleDateString("fr-FR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });

export const minutesSince = (iso: string): number =>
  Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));

export const personName = (person: { firstName: string; lastName: string } | null): string =>
  person ? `${person.firstName} ${person.lastName}` : "Client";
