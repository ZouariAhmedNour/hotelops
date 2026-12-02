// src/services/serviceDashboardService.ts
// Agregats du tableau de bord « Services » (KPI + activite en cours).
// Tout est calcule cote PostgreSQL (count / groupBy / aggregate) : aucune
// liste complete n'est chargee en memoire Node.
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import {
  ACTIVE_BOOKING_STATUSES,
  ORDER_DOMAIN,
  endOfUtcDayExclusive,
  startOfUtcDay,
} from '../types/service.types';

const ACTIVE_ORDER_STATUSES = ['NEW', 'PREPARING', 'READY', 'DELIVERING'];
const DAY_MS = 24 * 60 * 60 * 1000;

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'number' ? value : value.toNumber();
}

export async function getKpis() {
  const now = new Date();
  const today = startOfUtcDay(now);
  const tomorrow = endOfUtcDayExclusive(now);
  const weekAgo = new Date(today.getTime() - 6 * DAY_MS);

  const [
    ordersTodayByStatus,
    activeOrders,
    revenueToday,
    unpaidDelivered,
    bookingsTodayByStatus,
    bookingsTodayByDomain,
    pendingBookings,
    activeCategories,
    activeItems,
    unavailableItems,
    avgDelivery,
    trend,
  ] = await Promise.all([
    prisma.serviceOrder.groupBy({
      by: ['status'],
      where: { domain: ORDER_DOMAIN, createdAt: { gte: today, lt: tomorrow } },
      _count: { _all: true },
    }),
    prisma.serviceOrder.count({
      where: { domain: ORDER_DOMAIN, status: { in: ACTIVE_ORDER_STATUSES } },
    }),
    prisma.serviceOrder.aggregate({
      where: { domain: ORDER_DOMAIN, status: 'DELIVERED', deliveredAt: { gte: today, lt: tomorrow } },
      _sum: { totalAmount: true },
    }),
    prisma.serviceOrder.count({
      where: { domain: ORDER_DOMAIN, status: 'DELIVERED', isPaid: false },
    }),
    prisma.serviceBooking.groupBy({
      by: ['status'],
      where: { bookingDate: { gte: today, lt: tomorrow } },
      _count: { _all: true },
    }),
    prisma.serviceBooking.groupBy({
      by: ['domain'],
      where: { bookingDate: { gte: today, lt: tomorrow }, status: { in: [...ACTIVE_BOOKING_STATUSES] } },
      _count: { _all: true },
    }),
    prisma.serviceBooking.count({
      where: { status: 'PENDING', bookingDate: { gte: today } },
    }),
    prisma.serviceCategory.count({ where: { isActive: true } }),
    prisma.serviceItem.count({ where: { isActive: true } }),
    prisma.serviceItem.count({ where: { isActive: true, isAvailable: false } }),
    // Requetes parametrees (tagged templates) : pas d'injection possible.
    prisma.$queryRaw<{ avg_minutes: number | null }[]>`
      SELECT AVG(EXTRACT(EPOCH FROM ("deliveredAt" - "createdAt")) / 60)::float8 AS avg_minutes
      FROM "ServiceOrder"
      WHERE "domain" = ${ORDER_DOMAIN}
        AND "status" = 'DELIVERED'
        AND "deliveredAt" >= ${weekAgo}
    `,
    prisma.$queryRaw<{ day: Date; orders: number; revenue: number }[]>`
      SELECT date_trunc('day', "createdAt") AS day,
             COUNT(*)::int AS orders,
             COALESCE(SUM(CASE WHEN "status" = 'DELIVERED' THEN "totalAmount" ELSE 0 END), 0)::float8 AS revenue
      FROM "ServiceOrder"
      WHERE "domain" = ${ORDER_DOMAIN} AND "createdAt" >= ${weekAgo}
      GROUP BY 1
      ORDER BY 1
    `,
  ]);

  const countBy = <K extends string>(rows: { _count: { _all: number } }[], key: (row: never) => K) =>
    Object.fromEntries(rows.map((row) => [key(row as never), row._count._all])) as Record<K, number>;

  // Serie des 7 derniers jours sans trou (jours sans commande = 0).
  const trendByDay = new Map(trend.map((row) => [row.day.toISOString().slice(0, 10), row]));
  const last7Days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(weekAgo.getTime() + index * DAY_MS).toISOString().slice(0, 10);
    const row = trendByDay.get(day);
    return { day, orders: row?.orders ?? 0, revenue: Math.round((row?.revenue ?? 0) * 100) / 100 };
  });

  const ordersToday = countBy(ordersTodayByStatus, (row: { status: string }) => row.status);
  const bookingsToday = countBy(bookingsTodayByStatus, (row: { status: string }) => row.status);

  return {
    generatedAt: now.toISOString(),
    orders: {
      today: Object.values(ordersToday).reduce((sum, value) => sum + value, 0),
      todayByStatus: ordersToday,
      active: activeOrders,
      revenueToday: Math.round(toNumber(revenueToday._sum.totalAmount) * 100) / 100,
      unpaidDelivered,
      avgDeliveryMinutes: Math.round(avgDelivery[0]?.avg_minutes ?? 0),
    },
    bookings: {
      today: Object.values(bookingsToday).reduce((sum, value) => sum + value, 0),
      todayByStatus: bookingsToday,
      todayByDomain: countBy(bookingsTodayByDomain, (row: { domain: string }) => row.domain),
      pendingToConfirm: pendingBookings,
    },
    catalog: {
      activeCategories,
      activeItems,
      unavailableItems,
    },
    last7Days,
  };
}

/** Activite « a traiter » : commandes en cours + reservations a venir (7 jours). */
export async function getLiveActivity() {
  const today = startOfUtcDay(new Date());
  const inAWeek = new Date(today.getTime() + 7 * DAY_MS);

  const [orders, bookings] = await Promise.all([
    prisma.serviceOrder.findMany({
      where: { domain: ORDER_DOMAIN, status: { in: ACTIVE_ORDER_STATUSES } },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        roomNumber: true,
        totalAmount: true,
        isPaid: true,
        comment: true,
        createdAt: true,
        user: { select: { id: true, firstName: true, lastName: true } },
        lines: {
          select: { id: true, quantity: true, item: { select: { name: true } } },
          orderBy: { id: 'asc' },
        },
      },
      orderBy: { createdAt: 'asc' }, // la plus ancienne en premier = la plus urgente
      take: 100,
    }),
    prisma.serviceBooking.findMany({
      where: {
        status: { in: [...ACTIVE_BOOKING_STATUSES] },
        bookingDate: { gte: today, lt: inAWeek },
      },
      select: {
        id: true,
        bookingNumber: true,
        domain: true,
        status: true,
        bookingDate: true,
        startTime: true,
        durationMinutes: true,
        partySize: true,
        roomNumber: true,
        notes: true,
        createdAt: true,
        item: { select: { id: true, name: true } },
        table: { select: { id: true, name: true } },
        therapist: { select: { id: true, firstName: true, lastName: true } },
        user: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: [{ bookingDate: 'asc' }, { startTime: 'asc' }],
      take: 200,
    }),
  ]);

  return { orders, bookings };
}
