import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ClipboardList, Smartphone } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import { CountStatusPill, ProgressBar } from "../components/CountStatusPill";
import { selectClass, textareaClass } from "../utils/formStyles";
import { CRITICALITY_META, frDay, personName } from "../utils/labels";
import type { Paginated, PersonRef, StockCategory, StockCount, Warehouse } from "../types/stock.types";

/** Inventaires : liste, avancement et lancement d'un nouveau comptage. */
const StockCountsPage = () => {
  const navigate = useNavigate();
  const { meta, can } = useStockMeta();
  const manage = can("MANAGE_COUNTS");
  const [status, setStatus] = useState("ACTIVE");
  const [page, setPage] = useState(1);
  const [counts, setCounts] = useState<Paginated<StockCount> | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [categories, setCategories] = useState<StockCategory[]>([]);
  const [agents, setAgents] = useState<PersonRef[]>([]);
  const [assignedToId, setAssignedToId] = useState("");
  const [title, setTitle] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [binId, setBinId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [criticality, setCriticality] = useState("");
  const [onlyDue, setOnlyDue] = useState(false);
  const [isBlind, setIsBlind] = useState(true);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      if (status === "ACTIVE") {
        // « En cours » = comptage en cours + écarts à valider.
        const [open, submitted] = await Promise.all([
          stockApi.listCounts({ status: "OPEN", limit: 50 }),
          stockApi.listCounts({ status: "SUBMITTED", limit: 50 }),
        ]);
        const items = [...submitted.items, ...open.items];
        setCounts({ items, meta: { page: 1, limit: 100, total: items.length, totalPages: 1 } });
      } else {
        setCounts(await stockApi.listCounts({ status: status || undefined, page, limit: 25 }));
      }
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Impossible de charger les inventaires.") });
    }
  }, [status, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!manage) return;
    stockApi.listWarehouses().then(setWarehouses).catch(() => undefined);
    stockApi.listCategories().then(setCategories).catch(() => undefined);
    stockApi.countAssignees().then(setAgents).catch(() => undefined);
  }, [manage]);

  const bins = useMemo(() => warehouses.find((w) => String(w.id) === warehouseId)?.bins ?? [], [warehouses, warehouseId]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (title.trim().length < 3) return setMessage({ type: "error", text: "Donnez un titre d’au moins 3 caractères." });
    if (!warehouseId) return setMessage({ type: "error", text: "Choisissez le magasin." });
    if (!assignedToId) return setMessage({ type: "error", text: "Choisissez l’agent qui fera le comptage." });
    setSaving(true);
    try {
      const count = await stockApi.createCount({
        title: title.trim(),
        warehouseId: Number(warehouseId),
        binId: binId ? Number(binId) : null,
        categoryId: categoryId ? Number(categoryId) : null,
        criticality: criticality || null,
        onlyDue,
        isBlind,
        notes: notes.trim() || null,
        assignedToId: Number(assignedToId),
      });
      navigate(`/stocks/counts/${count.id}`);
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Lancement impossible.") });
      setSaving(false);
    }
  };

  if (meta && !can("COUNT_STOCK")) return <ErrorState title="Accès refusé" message="Les inventaires sont réservés à l’équipe de maintenance." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventaires"
        subtitle="Comptez, comparez, puis validez : chaque écart devient un ajustement de stock tracé."
        actions={
          manage && (
            <Button className="rounded-full px-5 py-3" onClick={() => setShowForm((value) => !value)}>
              <ClipboardList size={16} className="mr-2" /> Nouvel inventaire
            </Button>
          )
        }
      />
      <Feedback message={message} />

      {showForm && (
        <Card className="p-6">
          <form onSubmit={submit} className="space-y-4">
            <h2 className="text-lg font-semibold text-[#13234b]">Lancer un inventaire</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Input label="Titre *" maxLength={120} placeholder="Inventaire annuel, réserve étage 2…" value={title} onChange={(e) => setTitle(e.target.value)} />
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Magasin *</label>
                <select className={selectClass} value={warehouseId} onChange={(e) => { setWarehouseId(e.target.value); setBinId(""); }}>
                  <option value="">Choisir…</option>
                  {warehouses.filter((w) => w.isActive).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Agent chargé du comptage *</label>
                <select className={selectClass} value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
                  <option value="">Choisir un agent…</option>
                  {agents.map((agent) => <option key={agent.id} value={agent.id}>{personName(agent)}</option>)}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  {agents.length === 0 ? "Aucun agent de maintenance actif." : "L’inventaire apparaîtra dans son application mobile."}
                </p>
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Emplacement</label>
                <select className={selectClass} value={binId} disabled={!warehouseId} onChange={(e) => setBinId(e.target.value)}>
                  <option value="">Tout le magasin</option>
                  {bins.map((bin) => <option key={bin.id} value={bin.id}>{bin.label}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Catégorie</label>
                <select className={selectClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">Toutes</option>
                  {categories.filter((c) => c.isActive).map((c) => <option key={c.id} value={c.id}>{c.parentId ? "— " : ""}{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Criticité</label>
                <select className={selectClass} value={criticality} onChange={(e) => setCriticality(e.target.value)}>
                  <option value="">Toutes</option>
                  {Object.entries(CRITICALITY_META).map(([value, m]) => <option key={value} value={value}>{m.label}</option>)}
                </select>
              </div>
              <div className="flex flex-col justify-end gap-3 pb-1 text-sm text-slate-600">
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={onlyDue} onChange={(e) => setOnlyDue(e.target.checked)} />
                  <span>Inventaire tournant : seulement les articles à recompter (critiques 30 j, importants 90 j, normaux 180 j)</span>
                </label>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={isBlind} onChange={(e) => setIsBlind(e.target.checked)} />
                  <span>Comptage à l’aveugle : les compteurs ne voient pas la quantité attendue</span>
                </label>
              </div>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Consignes</label>
              <textarea className={textareaClass} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <div className="flex justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Fermer</Button>
              <Button type="submit" disabled={saving}>{saving ? "Préparation de la liste…" : "Lancer l’inventaire"}</Button>
            </div>
          </form>
        </Card>
      )}

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-[#13234b]">Inventaires</h2>
          <select className={`${selectClass} md:w-64`} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="ACTIVE">En cours</option>
            <option value="POSTED">Validés</option>
            <option value="CANCELLED">Annulés</option>
            <option value="">Tous</option>
          </select>
        </div>
        {!counts ? (
          <div className="grid min-h-[20vh] place-items-center"><Spinner className="h-6 w-6" /></div>
        ) : counts.items.length === 0 ? (
          <EmptyState title="Aucun inventaire" message={manage ? "Lancez un inventaire avec « Nouvel inventaire »." : "Aucun inventaire en cours pour le moment."} />
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {counts.items.map((count) => (
              <li key={count.id} className="flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <Link to={`/stocks/counts/${count.id}`} className="font-semibold text-[#13234b] hover:underline">{count.number} · {count.title}</Link>
                  <p className="text-xs text-slate-500">
                    {count.bin ? count.bin.label : count.warehouse.name}
                    {count.category ? ` · ${count.category.name}` : ""}
                    {count.onlyDue ? " · tournant" : ""}
                    {count.isBlind ? " · à l’aveugle" : ""}
                    {` · lancé le ${frDay(count.createdAt)} par ${personName(count.createdBy)}`}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-xs font-medium text-sky-700">
                    <Smartphone size={12} /> {count.assignedTo ? `Confié à ${personName(count.assignedTo)}` : "Aucun agent assigné"}
                  </p>
                </div>
                <div className="flex items-center gap-4 md:w-[420px]">
                  <div className="flex-1"><ProgressBar done={count.progress.counted} total={count.progress.lines} /></div>
                  <CountStatusPill value={count.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
        {status !== "ACTIVE" && counts && counts.meta.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-end gap-3 text-sm text-slate-500">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Précédent</Button>
            Page {counts.meta.page} / {counts.meta.totalPages}
            <Button variant="secondary" disabled={page >= counts.meta.totalPages} onClick={() => setPage((p) => p + 1)}>Suivant</Button>
          </div>
        )}
      </Card>
    </div>
  );
};

export default StockCountsPage;
