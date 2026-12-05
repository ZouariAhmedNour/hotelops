import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ImageOff, Pencil, Plus, Power, RotateCcw, Search } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";
import ErrorState from "../../../shared/components/feedback/ErrorState";
import { ROUTES } from "../../../shared/config/routes";

import { getApiErrorMessage, resolvePhotoUrl, servicesApi } from "../api/servicesApi";
import { useServiceStream } from "../hooks/useServiceStream";
import CategoryFormModal from "../components/CategoryFormModal";
import ItemFormModal from "../components/ItemFormModal";
import StreamIndicator from "../components/StreamIndicator";
import type {
  CategoryPayload,
  ItemPayload,
  PageMeta,
  ServiceCategory,
  ServiceEvent,
  ServiceItem,
} from "../types/services.types";
import { DOMAIN_LABELS, formatMoney } from "../utils/labels";

const PAGE_SIZE = 20;

const ServiceCatalogPage = () => {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [items, setItems] = useState<ServiceItem[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [page, setPage] = useState(1);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | undefined>();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const [categoryModal, setCategoryModal] = useState<{ open: boolean; category: ServiceCategory | null }>({ open: false, category: null });
  const [itemModal, setItemModal] = useState<{ open: boolean; item: ServiceItem | null }>({ open: false, item: null });

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadCategories = useCallback(async () => {
    setCategories(await servicesApi.listCategories());
  }, []);

  const loadItems = useCallback(async () => {
    const result = await servicesApi.listItems({
      page,
      limit: PAGE_SIZE,
      categoryId: selectedCategoryId,
      search: debouncedSearch.length >= 1 ? debouncedSearch : undefined,
    });
    setItems(result.items);
    setMeta(result.meta);
  }, [page, selectedCategoryId, debouncedSearch]);

  const reload = useCallback(async () => {
    try {
      await Promise.all([loadCategories(), loadItems()]);
      setError("");
    } catch (err) {
      setError(getApiErrorMessage(err, "Impossible de charger le catalogue."));
    } finally {
      setLoading(false);
    }
  }, [loadCategories, loadItems]);

  useEffect(() => {
    const timer = window.setTimeout(() => void reload(), 0);
    return () => window.clearTimeout(timer);
  }, [reload]);

  // Un autre membre du staff modifie le catalogue => rechargement automatique.
  const streamStatus = useServiceStream(
    useCallback(
      (event: ServiceEvent) => {
        if (event.type === "catalog.changed") void reload();
      },
      [reload],
    ),
  );

  const selectedCategory = useMemo(
    () => categories.find((category) => category.id === selectedCategoryId),
    [categories, selectedCategoryId],
  );

  const act = async (action: () => Promise<unknown>, okText: string) => {
    setMessage(null);
    try {
      await action();
      setMessage({ type: "ok", text: okText });
      await reload();
      return true;
    } catch (err) {
      setMessage({ type: "error", text: getApiErrorMessage(err, "Enregistrement impossible.") });
      return false;
    }
  };

  const submitCategory = async (payload: CategoryPayload) => {
    const current = categoryModal.category;
    const ok = await act(
      () => (current ? servicesApi.updateCategory(current.id, payload) : servicesApi.createCategory(payload)),
      current ? "Catégorie mise à jour" : "Catégorie créée",
    );
    if (ok) setCategoryModal({ open: false, category: null });
  };

  const submitItem = async (payload: ItemPayload, pendingFiles: File[]) => {
    const current = itemModal.item;
    const ok = await act(async () => {
      if (current) return servicesApi.updateItem(current.id, payload);
      const created = await servicesApi.createItem(payload);
      // Photos choisies avant la création : envoyées une fois la prestation enregistrée.
      for (const file of pendingFiles) {
        await servicesApi.uploadItemPhoto(created.id, file);
      }
      return created;
    }, current ? "Prestation mise à jour" : pendingFiles.length ? "Prestation créée avec ses photos" : "Prestation créée");
    if (ok) setItemModal({ open: false, item: null });
  };

  const toggleCategory = (category: ServiceCategory) => {
    if (category.isActive) {
      if (!window.confirm(`Désactiver « ${category.name} » ? Elle ne sera plus visible dans l'app, l'historique est conservé.`)) return;
      void act(() => servicesApi.deactivateCategory(category.id), "Catégorie désactivée");
    } else {
      void act(() => servicesApi.restoreCategory(category.id), "Catégorie réactivée");
    }
  };

  const toggleItemAvailability = (item: ServiceItem) =>
    void act(
      () => servicesApi.updateItem(item.id, { isAvailable: !item.isAvailable }),
      item.isAvailable ? "Prestation marquée indisponible" : "Prestation de nouveau disponible",
    );

  const deactivateItem = (item: ServiceItem) => {
    if (!window.confirm(`Désactiver « ${item.name} » ?`)) return;
    void act(() => servicesApi.deactivateItem(item.id), "Prestation désactivée");
  };

  if (loading) {
    return (
      <div className="grid min-h-[60vh] place-items-center">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (error && categories.length === 0) return <ErrorState message={error} />;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to={ROUTES.SERVICES} className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-[#13234b]">
            <ArrowLeft size={14} /> Suivi en temps réel
          </Link>
          <h1 className="mt-1 text-3xl font-semibold text-[#13234b]">Catalogue des services</h1>
        </div>
        <div className="flex items-center gap-3">
          <StreamIndicator status={streamStatus} />
          <Button variant="secondary" onClick={() => setCategoryModal({ open: true, category: null })}>
            <Plus size={16} className="mr-2" /> Catégorie
          </Button>
          <Button disabled={categories.every((c) => !c.isActive)} onClick={() => setItemModal({ open: true, item: null })}>
            <Plus size={16} className="mr-2" /> Prestation
          </Button>
        </div>
      </header>

      {message && (
        <div role="status" className={`rounded-2xl px-4 py-3 text-sm ${message.type === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
          {message.text}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
        {/* Catégories */}
        <Card className="h-fit p-4">
          <p className="mb-3 px-2 text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Catégories</p>
          <button
            type="button"
            onClick={() => { setSelectedCategoryId(undefined); setPage(1); }}
            className={`mb-1 w-full rounded-2xl px-3 py-2 text-left text-sm font-medium ${selectedCategoryId === undefined ? "bg-slate-100 text-[#13234b]" : "text-slate-500 hover:bg-slate-50"}`}
          >
            Toutes les prestations
          </button>
          <ul className="space-y-1">
            {categories.map((category) => (
              <li key={category.id} className={`group flex items-center gap-2 rounded-2xl px-3 py-2 ${selectedCategoryId === category.id ? "bg-slate-100" : "hover:bg-slate-50"}`}>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setSelectedCategoryId(category.id); setPage(1); }}>
                  <p className={`truncate text-sm font-medium ${category.isActive ? "text-[#13234b]" : "text-slate-400 line-through"}`}>{category.name}</p>
                  <p className="text-xs text-slate-400">
                    {DOMAIN_LABELS[category.domain]} · {category._count?.items ?? 0} prestation(s)
                  </p>
                </button>
                <button type="button" title="Modifier" className="rounded-full p-1.5 text-slate-400 hover:bg-white hover:text-[#13234b]" onClick={() => setCategoryModal({ open: true, category })}>
                  <Pencil size={14} />
                </button>
                <button type="button" title={category.isActive ? "Désactiver" : "Réactiver"} className="rounded-full p-1.5 text-slate-400 hover:bg-white hover:text-[#13234b]" onClick={() => toggleCategory(category)}>
                  {category.isActive ? <Power size={14} /> : <RotateCcw size={14} />}
                </button>
              </li>
            ))}
          </ul>
        </Card>

        {/* Prestations */}
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-[#13234b]">
              {selectedCategory ? selectedCategory.name : "Toutes les prestations"}
              {meta && <span className="ml-2 text-sm font-normal text-slate-400">({meta.total})</span>}
            </h2>
            <div className="relative w-full max-w-xs">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" />
              <input
                value={search}
                maxLength={80}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Rechercher une prestation…"
                className="h-10 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-[#13234b]"
              />
            </div>
          </div>

          {items.length === 0 ? (
            <div className="mt-6"><EmptyState message="Aucune prestation pour ce filtre." /></div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Prestation</th>
                    <th className="py-2 pr-3">Catégorie</th>
                    <th className="py-2 pr-3">Prix</th>
                    <th className="py-2 pr-3">Durée</th>
                    <th className="py-2 pr-3">État</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item) => (
                    <tr key={item.id} className={item.isActive ? "" : "opacity-50"}>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-3">
                          {item.photos[0] ? (
                            <img src={resolvePhotoUrl(item.photos[0])} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                          ) : (
                            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-300">
                              <ImageOff size={16} />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-medium text-[#13234b]">{item.name}</p>
                            {item.description && <p className="line-clamp-1 text-xs text-slate-400">{item.description}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-slate-500">{item.category?.name ?? "—"}</td>
                      <td className="py-3 pr-3 text-slate-700">
                        {item.price !== null ? formatMoney(item.price) : item.priceMin !== null || item.priceMax !== null ? `${formatMoney(item.priceMin)} – ${formatMoney(item.priceMax)}` : "—"}
                      </td>
                      <td className="py-3 pr-3 text-slate-500">
                        {item.durationMinutes ? `${item.durationMinutes} min` : item.prepTimeMinutes ? `${item.prepTimeMinutes} min prép.` : "—"}
                      </td>
                      <td className="py-3 pr-3">
                        {!item.isActive ? (
                          <span className="text-xs font-semibold text-slate-400">Désactivée</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => toggleItemAvailability(item)}
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.isAvailable ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}
                            title="Basculer la disponibilité"
                          >
                            {item.isAvailable ? "Disponible" : "Indisponible"}
                          </button>
                        )}
                      </td>
                      <td className="py-3">
                        <div className="flex justify-end gap-2">
                          <Button variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => setItemModal({ open: true, item })}>
                            Modifier
                          </Button>
                          {item.isActive && (
                            <Button variant="danger" className="px-3 py-1.5 text-xs" onClick={() => deactivateItem(item)}>
                              Désactiver
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {meta && meta.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-end gap-3 text-sm text-slate-500">
              <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Précédent</Button>
              <span>Page {meta.page} / {meta.totalPages}</span>
              <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>Suivant</Button>
            </div>
          )}
        </Card>
      </div>

      {categoryModal.open && (
        <CategoryFormModal
          category={categoryModal.category}
          onClose={() => setCategoryModal({ open: false, category: null })}
          onSubmit={submitCategory}
        />
      )}
      {itemModal.open && (
        <ItemFormModal
          item={itemModal.item}
          categories={categories}
          defaultCategoryId={selectedCategoryId}
          onClose={() => setItemModal({ open: false, item: null })}
          onSubmit={submitItem}
          onPhotosChanged={() => void reload()}
        />
      )}
    </div>
  );
};

export default ServiceCatalogPage;
