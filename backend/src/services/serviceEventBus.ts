// src/services/serviceEventBus.ts
// Bus d'evenements en memoire du module services : alimente le flux SSE du
// dashboard (suivi temps reel). Une seule instance Node (Render) => un
// EventEmitter suffit ; avec plusieurs instances il faudrait Redis pub/sub
// ou PostgreSQL LISTEN/NOTIFY.
import { EventEmitter } from 'events';

export type ServiceEventType =
  | 'order.created'
  | 'order.updated'
  | 'booking.created'
  | 'booking.updated'
  | 'catalog.changed';

/**
 * Charge utile volontairement minimale (aucune donnee personnelle) :
 * le dashboard s'en sert comme signal puis recharge ce dont il a besoin
 * via les routes REST protegees.
 */
export interface ServiceEvent {
  type: ServiceEventType;
  id?: number;
  reference?: string;
  domain?: string;
  status?: string;
  at: string;
}

const bus = new EventEmitter();
// Chaque onglet de dashboard ouvert = 1 listener.
bus.setMaxListeners(500);

export function publishServiceEvent(event: Omit<ServiceEvent, 'at'>): void {
  // Un abonne defaillant ne doit jamais faire echouer la requete metier.
  try {
    bus.emit('service', { ...event, at: new Date().toISOString() } satisfies ServiceEvent);
  } catch (err) {
    console.error('[serviceEventBus]', err);
  }
}

export function subscribeServiceEvents(listener: (event: ServiceEvent) => void): () => void {
  bus.on('service', listener);
  return () => bus.off('service', listener);
}

export function subscriberCount(): number {
  return bus.listenerCount('service');
}
