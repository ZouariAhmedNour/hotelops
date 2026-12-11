import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ImageOff, Plus, Search } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { fileUrl, stockApi, stockErrorMessage, type ItemFilters } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { CriticalityPill, PageHeader, StatusPill } from "../components/Pills";
import { selectClass } from "../utils/formStyles";
import { ITEM_TYPE_LABELS, UNIT_LABELS, formatPrice, formatQty } from "../utils/labels";
import type { Paginated, StockCategory, StockItemSummary, Warehouse } from "../types/stock.types";

/** Catalogue du magasin : recherche, filtres, accès aux fiches. */
const StockCatalogPage = () => {
  const navigate = useNavigate();
  const { meta, can, error: metaError } = useStockMeta();

  const [filters, setFilters] = useState<ItemFilters>({ page: 1, limit: 20, sortBy: "name", sortOrder: "asc" });
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<Paginated<StockItemSummary> | null>(null);
  const [categories, setCategories] = useState<StockCategory[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Recherche envoyée après 350 ms sans frappe.
  useEffect(() => {
    const timer = window.setTimeout(() => setFilters((current) => ({ ...current, search: search.trim() || undefined, page: 1 })), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    Promise.all([stockApi.listCategories(), stockApi.listWarehouses()])
      .then(([cats, whs]) => {
        setCategories(cats);
        setWarehouses(whs);
      })
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setResult(await stockApi.listItems(filters));
      setError("");
    } catch (err) {
      setError(stockErrorMessage(err, "Impossible de charger le catalogue."));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const setFilter = (patch: Partial<ItemFilters>) => setFilters((current) => ({ ...current, ...patch, page: 1 }));
  const mainCategories = categories.filter((category) => category.parentId === null);
  const childrenOf = (id: number) => categories.filter((category) => category.parentId === id);

  if (metaError) return <ErrorState message={metaError} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catalogue des articles"
        subtitle="Pièces de rechange, consommables, produits techniques et outillage."
        actions={
          can("MANAGE_ITEMS") && (
            <Button className="rounded-full px-5 py-3" onClick={() => navigate("/stocks/items/new")}>
              <Plus size={16} className="mr-2" /> Nouvel article
            </Button>
          )
        }
      />

      <Card className="p-4">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
          <div className="relative">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              maxLength={80}
              placeholder="Nom, référence interne, réf. fabricant ou fournisseur, code-barres…"
              className="h-[52px] w-full rounded-2xl border border-slate-200 pl-10 pr-4 text-[15px] outline-none focus:border-[#13234b]"
            />
          </div>
          <select className={selectClass} value={filters.categoryId ?? ""} onChange={(e) => setFilter({ categoryId: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">Toutes catégories</option>
            {mainCategories.map((category) => [
              <option key={category.id} value={category.id}>{category.name}</option>,
              ...childrenOf(category.id).map((child) => (
                <option key={child.id} value={child.id}>&nbsp;&nbsp;↳ {child.name}</option>
              )),
            ])}
          </select>
          <select className={selectClass} value={filters.type ?? ""} onChange={(e) => setFilter({ type: e.target.value || undefined })}>
            <option value="">Tous types</option>
            {(meta?.itemTypes ?? []).map((type) => <option key={type} value={type}>{ITEM_TYPE_LABELS[type] ?? type}</option>)}
          </select>
          <select className={selectClass} value={filters.warehouseId ?? ""} onChange={(e) => setFilter({ warehouseId: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">Tous magasins</option>
            {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
          </select>
          <select
            className={selectClass}
            value={`${filters.criticality ?? ""}|${filters.status ?? ""}`}
            onChange={(e) => {
              const [criticality, status] = e.target.value.split("|");
              setFilter({ criticality: criticality || undefined, status: status || undefined });
            }}
          >
            <option value="|">Tous statuts</option>
            <option value="CRITICAL|">Criticité : critique</option>
            <option value="IMPORTANT|">Criticité : importante</option>
            <option value="|QUARANTINE">En quarantaine</option>
            <option value="|OBSOLETE">Obsolètes</option>
            <option value="|OUT_OF_SERVICE">Hors service</option>
          </select>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-slate-500">
          <input type="checkbox" checked={Boolean(filters.includeArchived)} onChange={(e) => setFilter({ includeArchived: e.target.checked || undefined })} />
          Afficher les articles archivés
        </label>
                <label className="mt-1 flex items-center gap-2 text-sm text-slate-500">
          <input type="checkbox" checked={Boolean(filters.lowStock)} onChange={(e) => setFilter({ lowStock: e.target.checked || undefined })} />
          Seulement les articles au seuil de réapprovisionnement ou en dessous
        </label>

      </Card>

      {error ? (
        <ErrorState message={error} />
      ) : loading && !result ? (
        <div className="grid min-h-[30vh] place-items-center"><Spinner className="h-8 w-8" /></div>
      ) : !result || result.items.length === 0 ? (
        <EmptyState
          title="Aucun article"
          message={filters.search || filters.categoryId || filters.type || filters.lowStock ? "Aucun article ne correspond à ces filtres." : "Le catalogue est vide : commencez par créer un article."}
        />
      ) : (
        <Card className="p-4">
          {loading && <p className="mb-2 text-xs text-slate-400">Mise à jour…</p>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Article</th>
                  <th className="py-2 pr-3">Catégorie</th>
                  <th className="py-2 pr-3">Type</th>
                                    <th className="py-2 pr-3 text-right">Disponible</th>
                  <th className="py-2 pr-3">Emplacement principal</th>
                  <th className="py-2 pr-3">Criticité</th>
                  <th className="py-2 pr-3">Statut</th>
                  {can("VIEW_COSTS") && <th className="py-2 pr-3 text-right">Prix indicatif</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((item) => (
                  <tr key={item.id} className={`cursor-pointer hover:bg-slate-50 ${item.archivedAt ? "opacity-60" : ""}`} onClick={() => navigate(`/stocks/items/${item.id}`)}>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-3">
                        {item.photos[0] ? (
                          <img src={fileUrl(item.photos[0])} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                        ) : (
                          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-300"><ImageOff size={16} /></div>
                        )}
                        <div className="min-w-0">
                          <Link to={`/stocks/items/${item.id}`} className="font-medium text-[#13234b] hover:underline" onClick={(e) => e.stopPropagation()}>
                            {item.name}
                          </Link>
                          <p className="text-xs text-slate-400">
                            {item.sku}
                            {item.manufacturerRef ? ` · Réf. ${item.manufacturerRef}` : ""} · {UNIT_LABELS[item.unit] ?? item.unit}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-slate-600">
                      {item.category ? (item.category.parent ? `${item.category.parent.name} › ${item.category.name}` : item.category.name) : "—"}
                    </td>
                    <td className="py-3 pr-3 text-slate-600">
                      {ITEM_TYPE_LABELS[item.type] ?? item.type}
                      {!item.isStocked && <span className="block text-xs text-slate-400">Acheté à la demande</span>}
                    </td>
                     <td className="py-3 pr-3 text-right">
                      <span className="font-semibold text-slate-800">{formatQty(item.stock?.available ?? 0)}</span>
                      {(item.stock?.quarantine ?? 0) > 0 && <span className="block text-xs text-orange-700">+ {formatQty(item.stock?.quarantine ?? 0)} en quarantaine</span>}
                    </td>
                    <td className="py-3 pr-3 text-slate-600">{item.defaultBinLabel ?? <span className="text-slate-400">Non défini</span>}</td>
                    <td className="py-3 pr-3"><CriticalityPill value={item.criticality} /></td>
                    <td className="py-3 pr-3"><StatusPill value={item.status} archived={Boolean(item.archivedAt)} /></td>
                    {can("VIEW_COSTS") && <td className="py-3 pr-3 text-right text-slate-700">{formatPrice(item.unitCost, item.currency)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
            <span>{result.meta.total} article(s)</span>
            {result.meta.totalPages > 1 && (
              <div className="flex items-center gap-3">
                <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={result.meta.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) - 1 }))}>Précédent</Button>
                <span>Page {result.meta.page} / {result.meta.totalPages}</span>
                <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={result.meta.page >= result.meta.totalPages} onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) + 1 }))}>Suivant</Button>
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
};

export default StockCatalogPage;
