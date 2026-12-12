import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Archive, ArrowLeft, Pencil, RotateCcw } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { CriticalityPill, Feedback, StatusPill } from "../components/Pills";
import { ItemAssetsCard, ItemDocumentsCard, ItemPhotosCard, ItemSuppliersCard } from "../components/ItemRelationsCards";
import ItemStockCard from "../components/ItemStockCard";
import ItemEquivalentsCard from "../components/ItemEquivalentsCard";
import ItemToolCard from "../components/ItemToolCard";
import { AUDIT_ACTION_LABELS, ITEM_TYPE_LABELS, TOOL_TYPES, UNIT_LABELS, formatDate, formatPrice, formatQty, personName } from "../utils/labels";
import type { AuditEvent, StockItemDetail } from "../types/stock.types";

const Field = ({ label, value }: { label: string; value: ReactNode }) => (
  <div>
    <dt className="text-xs uppercase tracking-wider text-slate-400">{label}</dt>
    <dd className="mt-1 text-sm text-slate-800">{value || "—"}</dd>
  </div>
);

/** Fiche article : informations, fournisseurs, compatibilité, documents, historique. */
const StockItemDetailPage = () => {
  const { id } = useParams();
  const itemId = Number(id);
  const navigate = useNavigate();
  const { meta, can } = useStockMeta();

  const [item, setItem] = useState<StockItemDetail | null>(null);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const canAudit = can("VIEW_AUDIT");
  const loadAudit = useCallback(() => {
    if (!canAudit) return;
    stockApi.audit({ entityType: "ITEM", entityId: itemId, limit: 15 }).then((page) => setAudit(page.items)).catch(() => undefined);
  }, [itemId, canAudit]);

  useEffect(() => {
    let ignore = false;
    stockApi
      .getItem(itemId)
      .then((value) => !ignore && setItem(value))
      .catch((err) => !ignore && setError(stockErrorMessage(err, "Article introuvable.")));
    return () => {
      ignore = true;
    };
  }, [itemId]);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  const onChange = (updated: StockItemDetail) => {
    setItem(updated);
    setMessage({ type: "ok", text: "Modification enregistrée." });
    loadAudit();
  };
  const onError = useCallback((text: string) => setMessage({ type: "error", text }), []);

  const toggleArchive = async () => {
    if (!item) return;
    const archiving = !item.archivedAt;
    const confirmText = archiving
      ? `Archiver « ${item.name} » ? Il disparaîtra du catalogue courant mais tout son historique est conservé. Vous pourrez le restaurer.`
      : `Restaurer « ${item.name} » dans le catalogue ?`;
    if (!window.confirm(confirmText)) return;
    setBusy(true);
    try {
      onChange(archiving ? await stockApi.archiveItem(item.id) : await stockApi.restoreItem(item.id));
    } catch (err) {
      onError(stockErrorMessage(err, "Action impossible."));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorState message={error} />;
  if (!item) return <div className="grid min-h-[40vh] place-items-center"><Spinner className="h-8 w-8" /></div>;

  const canEdit = can("MANAGE_ITEMS") && !item.archivedAt;

  return (
    <div className="space-y-6">
      <Link to="/stocks" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-[#13234b]">
        <ArrowLeft size={14} /> Catalogue
      </Link>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">{item.sku}</p>
          <h1 className="mt-2 text-4xl font-semibold text-[#13234b]">{item.name}</h1>
          <div className="mt-3 flex flex-wrap gap-2">
            <StatusPill value={item.status} archived={Boolean(item.archivedAt)} />
            <CriticalityPill value={item.criticality} />
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{ITEM_TYPE_LABELS[item.type] ?? item.type}</span>
            {!item.isStocked && <span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700">Acheté à la demande</span>}
            {item.isLotTracked && <span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700">Suivi par lot</span>}
            {item.isSerialized && <span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700">Suivi par n° de série</span>}
          </div>
        </div>
        {can("MANAGE_ITEMS") && (
          <div className="flex gap-3">
            {!item.archivedAt && (
              <Button variant="secondary" onClick={() => navigate(`/stocks/items/${item.id}/edit`)}>
                <Pencil size={16} className="mr-2" /> Modifier
              </Button>
            )}
            <Button variant={item.archivedAt ? "primary" : "danger"} disabled={busy} onClick={() => void toggleArchive()}>
              {item.archivedAt ? <RotateCcw size={16} className="mr-2" /> : <Archive size={16} className="mr-2" />}
              {item.archivedAt ? "Restaurer" : "Archiver"}
            </Button>
          </div>
        )}
      </div>

      <Feedback message={message} />
      {item.archivedAt && (
        <div className="rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
          Article archivé le {formatDate(item.archivedAt)} : consultable, mais plus modifiable tant qu’il n’est pas restauré.
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="text-lg font-semibold text-[#13234b]">Informations</h2>
            {item.description && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-700">{item.description}</p>}
            <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Catégorie" value={item.category ? (item.category.parent ? `${item.category.parent.name} › ${item.category.name}` : item.category.name) : null} />
              <Field label="Unité" value={UNIT_LABELS[item.unit] ?? item.unit} />
              <Field label="Emplacement principal" value={item.defaultBinLabel} />
              <Field label="Marque" value={item.brand} />
              <Field label="Fabricant" value={item.manufacturer} />
              <Field label="Référence fabricant" value={item.manufacturerRef} />
              <Field label="Code-barres / QR" value={item.barcode} />
              <Field label="Raison de la criticité" value={item.criticalityReason} />
              {can("VIEW_COSTS") && <Field label="Prix d’achat indicatif" value={formatPrice(item.unitCost, item.currency)} />}
            </dl>
          </Card>
  <ItemStockCard item={item} meta={meta} can={can} onMessage={setMessage} />
          {item.isStocked && (
            <Card className="p-5">
              <h2 className="text-lg font-semibold text-[#13234b]">Seuils de réapprovisionnement</h2>
              <dl className="mt-4 grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
                <Field label="Minimum" value={formatQty(item.minQty, item.unit)} />
                <Field label="Seuil de réappro." value={formatQty(item.reorderPoint, item.unit)} />
                <Field label="Maximum" value={formatQty(item.maxQty, item.unit)} />
                <Field label="Sécurité" value={formatQty(item.safetyQty, item.unit)} />
                <Field label="Délai fournisseur" value={item.leadTimeDays != null ? `${item.leadTimeDays} jour(s)` : null} />
              </dl>
            </Card>
          )}

          <ItemSuppliersCard item={item} canEdit={canEdit} canSeeCosts={can("VIEW_COSTS")} onChange={onChange} onError={onError} />
          <ItemAssetsCard item={item} canEdit={canEdit} onChange={onChange} onError={onError} />
          <ItemEquivalentsCard item={item} canEdit={canEdit} onError={onError} />
          {TOOL_TYPES.includes(item.type) && <ItemToolCard item={item} can={can} onMessage={setMessage} />}
        </div>

        <div className="space-y-6">
          <ItemPhotosCard item={item} canEdit={canEdit} onChange={onChange} onError={onError} />
          <ItemDocumentsCard item={item} canEdit={canEdit} documentTypes={meta?.documentTypes ?? []} onChange={onChange} onError={onError} />

          {item.notes && (
            <Card className="p-5">
              <h2 className="text-lg font-semibold text-[#13234b]">Notes internes</h2>
              <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{item.notes}</p>
            </Card>
          )}

          <Card className="p-5">
            <h2 className="text-lg font-semibold text-[#13234b]">Historique</h2>
            <p className="mt-1 text-xs text-slate-400">
              Créé le {formatDate(item.createdAt)} par {personName(item.createdBy)} · modifié le {formatDate(item.updatedAt)} par {personName(item.updatedBy)}
            </p>
            {can("VIEW_AUDIT") && (
              <ul className="mt-3 space-y-2">
                {audit.length === 0 && <li className="text-sm text-slate-400">Aucun événement.</li>}
                {audit.map((event) => (
                  <li key={event.id} className="rounded-2xl bg-slate-50 px-3 py-2 text-xs">
                    <p className="font-semibold text-slate-700">{AUDIT_ACTION_LABELS[event.action] ?? event.action}</p>
                    <p className="text-slate-500">{formatDate(event.createdAt)} · {personName(event.user)}</p>
                    {event.action === "UPDATED" && event.changes && Object.keys(event.changes).length > 0 && (
                      <p className="mt-1 text-slate-500">Champs modifiés : {Object.keys(event.changes).join(", ")}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default StockItemDetailPage;
