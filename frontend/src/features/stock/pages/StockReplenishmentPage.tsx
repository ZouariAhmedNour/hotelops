import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FilePlus2, ShoppingCart } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { CriticalityPill, Feedback, PageHeader } from "../components/Pills";
import { RequestStatusPill } from "../components/PurchaseStatusPill";
import ItemPicker from "../components/ItemPicker";
import { selectClass, textareaClass } from "../utils/formStyles";
import { PURCHASE_REASON_LABELS, formatPrice, formatQty, frDay, personName } from "../utils/labels";
import type { Paginated, PurchaseRequest, PurchaseSuggestion, StockItemSummary, Supplier } from "../types/stock.types";

type Message = { type: "ok" | "error"; text: string } | null;
const toNumber = (value: string) => (value.trim() === "" ? NaN : Number(value.replace(",", ".")));

/**
 * Réapprovisionnement : suggestions calculées → demandes d'achat → validation
 * par un responsable → regroupement en bon de commande (brouillon).
 */
const StockReplenishmentPage = () => {
  const navigate = useNavigate();
  const { meta, can } = useStockMeta();
  const manage = can("MANAGE_PURCHASES");
  const [message, setMessage] = useState<Message>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  // Suggestions
  const [suggestions, setSuggestions] = useState<PurchaseSuggestion[] | null>(null);
  const [picked, setPicked] = useState<Record<number, { checked: boolean; quantity: string; supplierId: string }>>({});

  // Demandes
  const [status, setStatus] = useState("PENDING");
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [requests, setRequests] = useState<Paginated<PurchaseRequest> | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [orderSupplierId, setOrderSupplierId] = useState("");

  // Demande manuelle
  const [showForm, setShowForm] = useState(false);
  const [formItem, setFormItem] = useState<StockItemSummary | null>(null);
  const [formQty, setFormQty] = useState("");
  const [formNeededBy, setFormNeededBy] = useState("");
  const [formReason, setFormReason] = useState<"OTHER" | "WORK_ORDER" | "REORDER">("OTHER");
  const [formTicket, setFormTicket] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const loadSuggestions = useCallback(async () => {
    if (!manage) return;
    try {
      const list = await stockApi.purchaseSuggestions();
      setSuggestions(list);
      setPicked(
        Object.fromEntries(
          list.map((s) => [s.item.id, { checked: false, quantity: String(s.suggestedQty), supplierId: s.supplier ? String(s.supplier.id) : "" }]),
        ),
      );
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Impossible de calculer les suggestions.") });
    }
  }, [manage]);

  const loadRequests = useCallback(async () => {
    try {
      setRequests(await stockApi.listPurchaseRequests({ status: status || undefined, mine: mine || undefined, page, limit: 25 }));
      setSelected([]);
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Impossible de charger les demandes.") });
    }
  }, [status, mine, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadSuggestions(), 0);
    return () => window.clearTimeout(timer);
  }, [loadSuggestions]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadRequests(), 0);
    return () => window.clearTimeout(timer);
  }, [loadRequests]);

  useEffect(() => {
    if (manage) stockApi.listSuppliers().then(setSuppliers).catch(() => undefined);
  }, [manage]);

  const refresh = (text: string) => {
    setMessage({ type: "ok", text });
    void loadSuggestions();
    void loadRequests();
  };

  /* ---------- Suggestions → demandes ---------- */
  const checkedSuggestions = useMemo(() => (suggestions ?? []).filter((s) => picked[s.item.id]?.checked), [suggestions, picked]);

  const createFromSuggestions = async () => {
    const lines = [];
    for (const s of checkedSuggestions) {
      const entry = picked[s.item.id];
      const quantity = toNumber(entry.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) return setMessage({ type: "error", text: `${s.item.name} : quantité positive attendue.` });
      lines.push({ itemId: s.item.id, quantity, supplierId: entry.supplierId ? Number(entry.supplierId) : null });
    }
    setBusy(true);
    try {
      const created = await stockApi.requestsFromSuggestions(lines);
      setStatus("PENDING");
      refresh(`${created.length} demande(s) d’achat créée(s), en attente de validation.`);
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Création des demandes impossible.") });
    } finally {
      setBusy(false);
    }
  };

  /* ---------- Demande manuelle ---------- */
  const submitRequest = async (event: FormEvent) => {
    event.preventDefault();
    if (!formItem) return setMessage({ type: "error", text: "Choisissez un article." });
    const quantity = toNumber(formQty);
    if (!Number.isFinite(quantity) || quantity <= 0) return setMessage({ type: "error", text: "Quantité positive attendue." });
    setBusy(true);
    try {
      const created = await stockApi.createPurchaseRequest({
        itemId: formItem.id,
        quantity,
        neededBy: formNeededBy || null,
        reason: formReason,
        ticketNumber: formTicket.trim() || null,
        notes: formNotes.trim() || null,
      });
      setShowForm(false);
      setFormItem(null);
      setFormQty("");
      setFormNeededBy("");
      setFormTicket("");
      setFormNotes("");
      refresh(`Demande ${created.number} envoyée au responsable.`);
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Demande impossible.") });
    } finally {
      setBusy(false);
    }
  };

  /* ---------- Décisions ---------- */
  const decide = async (request: PurchaseRequest, decision: "APPROVE" | "REJECT") => {
    let note: string | undefined;
    if (decision === "REJECT") {
      const value = window.prompt(`Refuser ${request.number} : motif ?`);
      if (value === null) return;
      if (value.trim().length < 3) return setMessage({ type: "error", text: "Motif d’au moins 3 caractères." });
      note = value.trim();
    }
    try {
      await stockApi.decidePurchaseRequest(request.id, decision, note);
      refresh(`${request.number} ${decision === "APPROVE" ? "validée" : "refusée"}.`);
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Décision impossible.") });
    }
  };

  const cancel = async (request: PurchaseRequest) => {
    const value = window.prompt(`Annuler ${request.number} : pourquoi ?`);
    if (value === null) return;
    if (value.trim().length < 3) return setMessage({ type: "error", text: "Explication d’au moins 3 caractères." });
    try {
      await stockApi.cancelPurchaseRequest(request.id, value.trim());
      refresh(`${request.number} annulée.`);
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Annulation impossible.") });
    }
  };

  /* ---------- Demandes validées → bon de commande ---------- */
  const toggleRequest = (request: PurchaseRequest, checked: boolean) => {
    setSelected((current) => (checked ? [...current, request.id] : current.filter((id) => id !== request.id)));
    // Fournisseur proposé : celui indiqué sur la première demande cochée.
    if (checked && request.supplier && !orderSupplierId) setOrderSupplierId(String(request.supplier.id));
  };

  const createOrder = async () => {
    if (!orderSupplierId) return setMessage({ type: "error", text: "Choisissez le fournisseur du bon de commande." });
    setBusy(true);
    try {
      const order = await stockApi.orderFromRequests({ supplierId: Number(orderSupplierId), requestIds: selected });
      navigate(`/stocks/purchase-orders/${order.id}`);
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Création du bon impossible.") });
      setBusy(false);
    }
  };

  if (meta && !can("REQUEST_PURCHASES")) {
    return <ErrorState title="Accès refusé" message="Le réapprovisionnement est réservé à l’équipe de maintenance." />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Réapprovisionnement"
        subtitle="Suggestions de commande, demandes d’achat et validation avant tout bon de commande."
        actions={
          <>
            {manage && (
              <Link to="/stocks/purchase-orders">
                <Button variant="secondary" className="rounded-full px-5 py-3"><ShoppingCart size={16} className="mr-2" /> Bons de commande</Button>
              </Link>
            )}
            <Button className="rounded-full px-5 py-3" onClick={() => setShowForm((value) => !value)}>
              <FilePlus2 size={16} className="mr-2" /> Nouvelle demande
            </Button>
          </>
        }
      />
      <Feedback message={message} />

      {showForm && (
        <Card className="p-6">
          <form onSubmit={submitRequest} className="space-y-4">
            <h2 className="text-lg font-semibold text-[#13234b]">Demande d’achat</h2>
            <ItemPicker value={formItem} onChange={setFormItem} />
            <div className="grid gap-4 md:grid-cols-4">
              <Input label="Quantité *" inputMode="decimal" value={formQty} onChange={(e) => setFormQty(e.target.value)} />
              <Input label="Pour le" type="date" value={formNeededBy} onChange={(e) => setFormNeededBy(e.target.value)} />
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Motif</label>
                <select className={selectClass} value={formReason} onChange={(e) => setFormReason(e.target.value as typeof formReason)}>
                  <option value="OTHER">{PURCHASE_REASON_LABELS.OTHER}</option>
                  <option value="WORK_ORDER">{PURCHASE_REASON_LABELS.WORK_ORDER}</option>
                  <option value="REORDER">{PURCHASE_REASON_LABELS.REORDER}</option>
                </select>
              </div>
              <Input label="N° de ticket (facultatif)" maxLength={40} value={formTicket} onChange={(e) => setFormTicket(e.target.value)} />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Commentaire</label>
              <textarea className={textareaClass} maxLength={1000} value={formNotes} onChange={(e) => setFormNotes(e.target.value)} />
            </div>
            <div className="flex justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Fermer</Button>
              <Button type="submit" disabled={busy}>{busy ? "Envoi…" : "Envoyer la demande"}</Button>
            </div>
          </form>
        </Card>
      )}

      {manage && (
        <Card className="p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-[#13234b]">Suggestions</h2>
              <p className="text-sm text-slate-500">Articles dont le stock libre + en commande + déjà demandé est au niveau du seuil de réapprovisionnement ou en dessous.</p>
            </div>
            <Button disabled={busy || checkedSuggestions.length === 0} onClick={() => void createFromSuggestions()}>
              Créer {checkedSuggestions.length || ""} demande{checkedSuggestions.length > 1 ? "s" : ""}
            </Button>
          </div>
          {!suggestions ? (
            <div className="grid min-h-[16vh] place-items-center"><Spinner className="h-6 w-6" /></div>
          ) : suggestions.length === 0 ? (
            <EmptyState title="Rien à commander" message="Aucun article n’est sous son seuil de réapprovisionnement." />
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2 pr-3" />
                    <th className="py-2 pr-3">Article</th>
                    <th className="py-2 pr-3">Libre</th>
                    <th className="py-2 pr-3">En commande</th>
                    <th className="py-2 pr-3">Demandé</th>
                    <th className="py-2 pr-3">Seuil / max</th>
                    <th className="py-2 pr-3">À commander</th>
                    <th className="py-2">Fournisseur</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {suggestions.map((s) => {
                    const entry = picked[s.item.id] ?? { checked: false, quantity: "", supplierId: "" };
                    const set = (patch: Partial<typeof entry>) => setPicked((current) => ({ ...current, [s.item.id]: { ...entry, ...patch } }));
                    return (
                      <tr key={s.item.id} className={s.belowMin ? "bg-red-50/60" : ""}>
                        <td className="py-2 pr-3">
                          <input type="checkbox" aria-label={`Sélectionner ${s.item.name}`} checked={entry.checked} onChange={(e) => set({ checked: e.target.checked })} />
                        </td>
                        <td className="py-2 pr-3">
                          <Link to={`/stocks/items/${s.item.id}`} className="font-medium text-[#13234b] hover:underline">{s.item.name}</Link>
                          <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                            {s.item.sku} <CriticalityPill value={s.item.criticality} />
                            {s.belowMin && <span className="font-semibold text-red-700">sous le minimum</span>}
                          </div>
                        </td>
                        <td className="py-2 pr-3">{formatQty(s.free, s.item.unit)}</td>
                        <td className="py-2 pr-3">{formatQty(s.onOrder)}</td>
                        <td className="py-2 pr-3">{formatQty(s.requested)}</td>
                        <td className="py-2 pr-3 text-slate-600">{formatQty(s.reorderPoint)} / {s.maxQty !== null ? formatQty(s.maxQty) : "—"}</td>
                        <td className="py-2 pr-3">
                          <input className="h-10 w-24 rounded-xl border border-slate-200 px-3" inputMode="decimal" value={entry.quantity} onChange={(e) => set({ quantity: e.target.value })} />
                        </td>
                        <td className="py-2">
                          <select className="h-10 w-56 rounded-xl border border-slate-200 bg-white px-3" value={entry.supplierId} onChange={(e) => set({ supplierId: e.target.value })}>
                            <option value="">Non précisé</option>
                            {s.suppliers.map((supplier) => (
                              <option key={supplier.id} value={supplier.id}>
                                {supplier.name}{supplier.price !== null ? ` · ${formatPrice(supplier.price, meta?.currency)}` : ""}
                              </option>
                            ))}
                          </select>
                          {s.leadTimeDays !== null && <p className="mt-1 text-xs text-slate-400">délai : {s.leadTimeDays} j</p>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Card className="p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h2 className="text-lg font-semibold text-[#13234b]">Demandes d’achat</h2>
          <div className="flex flex-wrap items-center gap-3">
            <select className={`${selectClass} md:w-56`} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="PENDING">En attente</option>
              <option value="APPROVED">Validées (à commander)</option>
              <option value="ORDERED">Commandées</option>
              <option value="REJECTED">Refusées</option>
              <option value="CANCELLED">Annulées</option>
              <option value="">Toutes</option>
            </select>
            <label className="flex items-center gap-2 text-sm text-slate-500">
              <input type="checkbox" checked={mine} onChange={(e) => { setMine(e.target.checked); setPage(1); }} /> Mes demandes
            </label>
          </div>
        </div>

        {manage && status === "APPROVED" && selected.length > 0 && (
          <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-sky-50 p-4 md:flex-row md:items-end">
            <div className="md:w-72">
              <label className="mb-2 block text-sm font-medium text-slate-700">Fournisseur du bon *</label>
              <select className={selectClass} value={orderSupplierId} onChange={(e) => setOrderSupplierId(e.target.value)}>
                <option value="">Choisir…</option>
                {suppliers.filter((supplier) => supplier.isActive).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
              </select>
            </div>
            <Button disabled={busy} onClick={() => void createOrder()}>
              Créer le bon de commande ({selected.length} demande{selected.length > 1 ? "s" : ""})
            </Button>
            <p className="text-xs text-slate-500">Le bon est créé en brouillon : il devra être validé par un responsable avant l’envoi.</p>
          </div>
        )}

        {!requests ? (
          <div className="grid min-h-[16vh] place-items-center"><Spinner className="h-6 w-6" /></div>
        ) : requests.items.length === 0 ? (
          <EmptyState title="Aucune demande" message="Aucune demande ne correspond à ce filtre." />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  {manage && status === "APPROVED" && <th className="py-2 pr-3" />}
                  <th className="py-2 pr-3">Demande</th>
                  <th className="py-2 pr-3">Article</th>
                  <th className="py-2 pr-3">Quantité</th>
                  <th className="py-2 pr-3">Demandeur</th>
                  <th className="py-2 pr-3">Statut</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.items.map((request) => (
                  <tr key={request.id}>
                    {manage && status === "APPROVED" && (
                      <td className="py-2 pr-3">
                        {request.status === "APPROVED" && !request.orderLine && (
                          <input
                            type="checkbox"
                            aria-label={`Sélectionner ${request.number}`}
                            checked={selected.includes(request.id)}
                            onChange={(e) => toggleRequest(request, e.target.checked)}
                          />
                        )}
                      </td>
                    )}
                    <td className="py-2 pr-3">
                      <p className="font-medium text-[#13234b]">{request.number}</p>
                      <p className="text-xs text-slate-400">
                        {PURCHASE_REASON_LABELS[request.reason] ?? request.reason}
                        {request.ticket ? ` · ticket ${request.ticket.ticketNumber}` : ""}
                        {request.neededBy ? ` · pour le ${frDay(request.neededBy)}` : ""}
                      </p>
                    </td>
                    <td className="py-2 pr-3">
                      <Link to={`/stocks/items/${request.item.id}`} className="text-slate-800 hover:underline">{request.item.name}</Link>
                      <p className="text-xs text-slate-400">{request.item.sku}{request.supplier ? ` · ${request.supplier.name}` : ""}</p>
                    </td>
                    <td className="py-2 pr-3 font-semibold">{formatQty(request.quantity, request.item.unit)}</td>
                    <td className="py-2 pr-3 text-slate-600">
                      {personName(request.requestedBy)}
                      <span className="block text-xs text-slate-400">{frDay(request.createdAt)}</span>
                    </td>
                    <td className="py-2 pr-3">
                      <RequestStatusPill value={request.status} />
                      {request.orderLine && (
                        <Link to={`/stocks/purchase-orders/${request.orderLine.order.id}`} className="block text-xs text-[#13234b] hover:underline">
                          {request.orderLine.order.number}
                        </Link>
                      )}
                      {request.decisionNote && <span className="block max-w-[220px] text-xs text-slate-500">{request.decisionNote}</span>}
                    </td>
                    <td className="py-2 text-right">
                      <div className="flex justify-end gap-3 text-xs font-semibold">
                        {manage && request.status === "PENDING" && (
                          <>
                            <button type="button" className="text-emerald-700 hover:underline" onClick={() => void decide(request, "APPROVE")}>Valider</button>
                            <button type="button" className="text-red-700 hover:underline" onClick={() => void decide(request, "REJECT")}>Refuser</button>
                          </>
                        )}
                        {["PENDING", "APPROVED"].includes(request.status) && !request.orderLine && (manage || request.requestedBy?.id === meta?.userId) && (
                          <button type="button" className="text-slate-500 hover:underline" onClick={() => void cancel(request)}>Annuler</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {requests.meta.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-end gap-3 text-sm text-slate-500">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Précédent</Button>
                Page {requests.meta.page} / {requests.meta.totalPages}
                <Button variant="secondary" disabled={page >= requests.meta.totalPages} onClick={() => setPage((p) => p + 1)}>Suivant</Button>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
};

export default StockReplenishmentPage;
