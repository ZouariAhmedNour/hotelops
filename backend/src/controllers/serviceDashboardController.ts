// src/controllers/serviceDashboardController.ts
import { Request, Response } from 'express';
import * as dashboardService from '../services/serviceDashboardService';
import { subscribeServiceEvents, subscriberCount } from '../services/serviceEventBus';
import { success, error } from '../utils/response';

const MAX_STREAMS = 200;
const HEARTBEAT_MS = 25_000; // < timeout d'inactivite des proxys (Render ~ 100 s)

export async function kpis(_req: Request, res: Response): Promise<void> {
  success(res, await dashboardService.getKpis());
}

export async function live(_req: Request, res: Response): Promise<void> {
  success(res, await dashboardService.getLiveActivity());
}

/**
 * GET /api/services/dashboard/stream — Server-Sent Events.
 * Le dashboard lit ce flux avec fetch() (et non EventSource) pour envoyer le
 * token dans l'en-tete Authorization : le JWT n'apparait jamais dans l'URL
 * (donc ni dans les logs du proxy, ni dans l'historique du navigateur).
 */
export function stream(req: Request, res: Response): void {
  if (subscriberCount() >= MAX_STREAMS) {
    error(res, 'Trop de connexions temps réel ouvertes', 503);
    return;
  }

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // desactive le buffering des proxys nginx
  res.flushHeaders();

  // Le client se reconnecte apres 5 s en cas de coupure.
  res.write('retry: 5000\n\n');
  res.write(`event: ready\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`);

  const unsubscribe = subscribeServiceEvents((event) => {
    res.write(`event: service\ndata: ${JSON.stringify(event)}\n\n`);
  });

  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, HEARTBEAT_MS);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
}
