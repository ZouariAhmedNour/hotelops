import api from "../../../services/api";
import type {
  ItemLot,
  ItemStock,
  Paginated,
  StockCount,
  StockCountDetail,
  StockCountLine,
  StockItemSummary,
  StockMeta,
  Warehouse,
} from "../types/stock.types";

const BASE = "/stock";
const data = async <T>(request: Promise<{ data: any }>): Promise<T> => {
  const response = await request;
  return (response.data?.data ?? response.data) as T;
};

/**
 * Appels du magasin pour l'agent. Le serveur applique les droits :
 * un agent ne voit et ne compte que les inventaires qui lui sont confiés.
 */
export const stockMobileService = {
  meta: () => data<StockMeta>(api.get(`${BASE}/meta`)),

  /* Inventaires confiés à l'agent */
  myCounts: (status = "OPEN") =>
    data<Paginated<StockCount>>(api.get(`${BASE}/counts`, { params: { status, limit: 50 } })),
  getCount: (id: number) => data<StockCountDetail>(api.get(`${BASE}/counts/${id}`)),
  countLines: (id: number) => data<StockCountLine[]>(api.get(`${BASE}/counts/${id}/lines`)),
  enterCount: (id: number, lineId: number, countedQty: number) =>
    data<{ lineId: number }>(api.put(`${BASE}/counts/${id}/lines/${lineId}`, { countedQty })),
  addCountLine: (id: number, payload: { itemId: number; binId: number; lotId?: number | null; countedQty: number }) =>
    data<{ lineId: number }>(api.post(`${BASE}/counts/${id}/lines`, payload)),
  submitCount: (id: number, version: number) =>
    data<StockCountDetail>(api.post(`${BASE}/counts/${id}/submit`, { version })),

  /* Magasin de poche */
  searchItems: (search: string, limit = 15) =>
    data<Paginated<StockItemSummary>>(api.get(`${BASE}/items`, { params: { search, limit } })),
  itemStock: (itemId: number) => data<ItemStock>(api.get(`${BASE}/items/${itemId}/stock`)),
  itemLots: (itemId: number) => data<ItemLot[]>(api.get(`${BASE}/items/${itemId}/lots`)),
  warehouses: () => data<Warehouse[]>(api.get(`${BASE}/warehouses`)),
  issue: (payload: {
    itemId: number;
    binId: number;
    lotId: number | null;
    quantity: number;
    reason: string;
    ticketNumber: string | null;
    notes: string | null;
  }) => data(api.post(`${BASE}/movements/issue`, payload)),
  returnToStock: (payload: {
    itemId: number;
    binId: number;
    lotId: number | null;
    quantity: number;
    condition: "GOOD" | "DEFECTIVE";
    ticketNumber: string | null;
    notes: string | null;
  }) => data(api.post(`${BASE}/movements/return`, payload)),
};
