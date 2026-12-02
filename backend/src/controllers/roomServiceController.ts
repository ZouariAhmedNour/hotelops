// src/controllers/roomServiceController.ts
import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import * as roomServiceService from '../services/roomServiceService';
import {
  createOrderSchema,
  listOrdersQuerySchema,
  updateOrderStatusSchema,
} from '../validators/serviceValidators';
import { parseBody, parseId, parseQuery } from '../utils/validate';
import { currentUserId, mineFilter, ownerScope } from '../utils/requestUser';
import { publishServiceEvent } from '../services/serviceEventBus';
import { success } from '../utils/response';

export async function create(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(createOrderSchema, req.body);
  const order = await roomServiceService.createOrder(data, currentUserId(req));
  publishServiceEvent({ type: 'order.created', id: order.id, reference: order.orderNumber, domain: order.domain, status: order.status });
  success(res, order, 'Commande créée', 201);
}

export async function list(req: AuthRequest, res: Response): Promise<void> {
  const query = parseQuery(listOrdersQuerySchema, req.query);
  const result = await roomServiceService.listOrders(query, mineFilter(req, query.mine));
  success(res, result);
}

export async function getById(req: AuthRequest, res: Response): Promise<void> {
  const order = await roomServiceService.getOrderById(parseId(req.params.id), ownerScope(req));
  success(res, order);
}

export async function updateStatus(req: AuthRequest, res: Response): Promise<void> {
  const data = parseBody(updateOrderStatusSchema, req.body);
  const order = await roomServiceService.updateOrderStatus({
    id: parseId(req.params.id),
    status: data.status,
    userId: currentUserId(req),
    message: data.message,
    cancelReason: data.cancelReason,
  });
  publishServiceEvent({ type: 'order.updated', id: order.id, reference: order.orderNumber, domain: order.domain, status: order.status });
  success(res, order, `Commande passée en ${data.status}`);
}

export async function markPaid(req: AuthRequest, res: Response): Promise<void> {
  const order = await roomServiceService.markOrderPaid(parseId(req.params.id));
  publishServiceEvent({ type: 'order.updated', id: order.id, reference: order.orderNumber, domain: order.domain, status: order.status });
  success(res, order, 'Commande marquée comme réglée');
}