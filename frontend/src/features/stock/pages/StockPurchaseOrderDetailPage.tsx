import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Printer } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import { OrderStatusPill } from "../components/PurchaseStatusPill";
import { MovementDetails, MovementQuantity, MovementTypePill } from "../components/MovementRow";
import { textareaClass } from "../utils/formStyles";
import { PURCHASE_ORDER_STATUS_META, UNIT_LABELS, formatDate, formatPrice, formatQty, frDay, isoDay, personName } from "../utils/labels";
import type { PurchaseOrderDetail, PurchaseOrderLine, PurchaseReceiptLinePayload, Warehouse } from "../types/stock.types";

type Message = { type: "ok" | "error"; text: string } | null;
interface ReceiveLine {
  binId: string;
  quantity: string;
  lotNumber: string;
  expiresAt: string;
  serials: string;
  unitCost: string;
}
const toNumber = (value: string) => (value.trim() === "" ? NaN : Number(value.replace(",", ".")));
const escapeHtml = (value: string | null | undefined) =>
  (value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

/** Bon imprimable : ouvert dans un nouvel onglet, puis impression (ou « Enregistrer en PDF »). */
function printOrder(order: PurchaseOrderDetail) {
  const rows = order.lines
    .map(
      (line, index) => `<tr>
        <td>${index + 1}</td>
        <td><strong>${escapeHtml(line.item.name)}</strong><br><small>${escapeHtml(line.item.sku)}${line.supplierRef ? ` · réf. fournisseur ${escapeHtml(line.supplierRef)}` : ""}${line.item.manufacturerRef ? ` · réf. fabricant ${escapeHtml(line.item.manufacturerRef)}` : ""}</small></td>
        <td class="n">${escapeHtml(formatQty(line.quantity, line.item.unit))}</td>
        <td class="n">${line.unitPrice !== null ? escapeHtml(formatPrice(line.unitPrice, order.currency)) : "—"}</td>
        <td class="n">${line.lineTotal !== null ? escapeHtml(formatPrice(line.lineTotal, order.currency)) : "—"}</td>
      </tr>`,
    )
    .join("");
  const draft = order.status === "DRAFT";
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(order.number)}</title>
  <style>
    body{font-family:Arial,Helvetica,sans-serif;color:#13234b;margin:32px;font-size:13px}
    h1{margin:0;font-size:22px} .muted{color:#64748b} .grid{display:flex;justify-content:space-between;gap:24px;margin:24px 0}
    .box{border:1px solid #cbd5e1;border-radius:8px;padding:12px 16px;flex:1}
    table{width:100%;border-collapse:collapse;margin-top:12px} th,td{border-bottom:1px solid #e2e8f0;padding:8px;text-align:left;vertical-align:top}
    th{background:#f1f5f9;font-size:11px;text-transform:uppercase;letter-spacing:.05em} .n{text-align:right;white-space:nowrap}
    .total{font-size:15px;font-weight:bold} .draft{color:#b91c1c;font-weight:bold;border:2px solid #b91c1c;padding:6px 10px;display:inline-block;margin-top:8px}
    .sign{display:flex;gap:24px;margin-top:48px} .sign div{flex:1;border-top:1px solid #94a3b8;padding-top:6px}
    @media print{body{margin:12mm}}
  </style></head><body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start">
    <div><p class="muted" style="margin:0">HotelOps · Magasin de maintenance</p><h1>Bon de commande ${escapeHtml(order.number)}</h1>
    ${draft ? '<div class="draft">BROUILLON — NON VALIDÉ, NE PAS ENVOYER</div>' : ""}</div>
    <div style="text-align:right"><p style="margin:0">Date : ${escapeHtml(frDay(order.approvedAt ?? order.createdAt))}</p>
    <p style="margin:0">Livraison souhaitée : ${escapeHtml(frDay(order.expectedAt))}</p>
    ${order.supplierRef ? `<p style="margin:0">Réf. fournisseur : ${escapeHtml(order.supplierRef)}</p>` : ""}</div>
  </div>
  <div class="grid">
    <div class="box"><strong>Fournisseur</strong><br>${escapeHtml(order.supplier.name)}<br>
      ${[order.supplier.contactName, order.supplier.address, order.supplier.phone, order.supplier.email].filter(Boolean).map(escapeHtml).join("<br>")}</div>
    <div class="box"><strong>Validation</strong><br>${order.approvedBy ? `Validé par ${escapeHtml(personName(order.approvedBy))} le ${escapeHtml(frDay(order.approvedAt))}` : "En attente de validation"}<br>
      Statut : ${escapeHtml(PURCHASE_ORDER_STATUS_META[order.status]?.label ?? order.status)}</div>
  </div>
  <table><thead><tr><th>#</th><th>Article</th><th class="n">Quantité</th><th class="n">Prix unitaire HT</th><th class="n">Montant HT</th></tr></thead><tbody>${rows}</tbody>
  <tfoot><tr><td colspan="4" class="n total">Total HT</td><td class="n total">${escapeHtml(formatPrice(order.total, order.currency))}</td></tr></tfoot></table>
  ${order.missingPrices > 0 ? `<p class="muted">${order.missingPrices} ligne(s) sans prix : à confirmer par le fournisseur.</p>` : ""}
  ${order.notes ? `<p><strong>Commentaire :</strong> ${escapeHtml(order.notes)}</p>` : ""}
  <div class="sign"><div>Émis par : ${escapeHtml(personName(order.createdBy))}</div><div>Validé par : ${escapeHtml(order.approvedBy ? personName(order.approvedBy) : "")}</div><div>Cachet du fournisseur</div></div>
  <script>window.onload=function(){window.print()}</script>
  </body></html>`;
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}

/** Détail d'un bon de commande : validation, envoi, réceptions, solde. */
const StockPurchaseOrderDetailPage = () => {
  const { id } = useParams();
  const orderId = Number(id);
  const navigate = useNavigate();
  const { meta, can } = useStockMeta();
  const [order, setOrder] = useState<PurchaseOrderDetail | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [receiving, setReceiving] = useState(false);
  const [reference, setReference] = useState("");
  const [receiptNotes, setReceiptNotes] = useState("");
  const [receive, setReceive] = useState<Record<number, ReceiveLine>>({});

  const load = useCallback(async () => {
    try {
      setOrder(await stockApi.getPurchaseOrder(orderId));
    } catch (err) {
      setError(stockErrorMessage(err, "Bon de commande introuvable."));
    }
  }, [orderId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    stockApi.listWarehouses().then(setWarehouses).catch(() => undefined);
  }, []);

  const bins = useMemo(
    () => warehouses.filter((w) => w.isActive).flatMap((w) => w.bins.filter((b) => b.isActive).map((b) => ({ id: b.id, label: b.label }))),
    [warehouses],
  );

  const openReceipt = (current: PurchaseOrderDetail) => {
    setReceive(
      Object.fromEntries(
        current.lines
          .filter((line) => line.remaining > 0)
          .map((line) => [
            line.id,
            {
              binId: line.item.defaultBinId ? String(line.item.defaultBinId) : "",
              quantity: String(line.remaining),
              lotNumber: "",
              expiresAt: "",
              serials: "",
              unitCost: line.unitPrice !== null ? String(Number(line.unitPrice)) : "",
            },
          ]),
      ),
    );
    setReference("");
    setReceiptNotes("");
    setReceiving(true);
  };

  const act = async (action: () => Promise<PurchaseOrderDetail>, text: string) => {
    setBusy(true);
    setMessage(null);
    try {
      setOrder(await action());
      setMessage({ type: "ok", text });
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Action impossible.") });
      void load();
    } finally {
      setBusy(false);
    }
  };

  const askReason = (question: string) => {
    const value = window.prompt(question);
    if (value === null) return null;
    if (value.trim().length < 3) {
      setMessage({ type: "error", text: "Motif d’au moins 3 caractères." });
      return null;
    }
    return value.trim();
  };

  const submitReceipt = async (current: PurchaseOrderDetail) => {
    const payload: PurchaseReceiptLinePayload[] = [];
    for (const line of current.lines) {
      const entry = receive[line.id];
      if (!entry || entry.quantity.trim() === "" || toNumber(entry.quantity) === 0) continue;
      const label = line.item.name;
      const quantity = toNumber(entry.quantity);
      if (!Number.isFinite(quantity) || quantity < 0) return setMessage({ type: "error", text: `${label} : quantité invalide.` });
      if (quantity > line.remaining) return setMessage({ type: "error", text: `${label} : il ne reste que ${formatQty(line.remaining, line.item.unit)} à recevoir.` });
      if (!entry.binId) return setMessage({ type: "error", text: `${label} : choisissez l’emplacement.` });
      if (line.item.isLotTracked && !entry.lotNumber.trim()) return setMessage({ type: "error", text: `${label} : numéro de lot obligatoire.` });
      const serialNumbers = line.item.isSerialized ? entry.serials.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean) : undefined;
      if (serialNumbers && serialNumbers.length !== quantity) return setMessage({ type: "error", text: `${label} : saisissez ${quantity} numéro(s) de série.` });
      const unitCost = entry.unitCost.trim() ? toNumber(entry.unitCost) : null;
      if (unitCost !== null && (!Number.isFinite(unitCost) || unitCost < 0)) return setMessage({ type: "error", text: `${label} : prix invalide.` });
      payload.push({
        lineId: line.id,
        binId: Number(entry.binId),
        quantity,
        lotNumber: line.item.isLotTracked ? entry.lotNumber.trim() : null,
        expiresAt: (line.item.isLotTracked || line.item.isSerialized) && entry.expiresAt ? entry.expiresAt : null,
        ...(serialNumbers ? { serialNumbers } : {}),
        ...(can("VIEW_COSTS") ? { unitCost } : {}),
      });
    }
    if (payload.length === 0) return setMessage({ type: "error", text: "Saisissez au moins une quantité reçue." });
    await act(async () => {
      const result = await stockApi.receivePurchaseOrder(current.id, { reference: reference.trim() || null, notes: receiptNotes.trim() || null, lines: payload });
      setReceiving(false);
      return result.order;
    }, "Réception enregistrée : le stock est à jour.");
  };

  const reverseReceipt = async (movementId: number) => {
    const notes = askReason("Annuler cette réception : pourquoi ? (le stock et le reste à recevoir seront corrigés)");
    if (!notes) return;
    setBusy(true);
    try {
      await stockApi.reverse(movementId, notes);
      setMessage({ type: "ok", text: "Réception annulée." });
      await load();
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Annulation impossible (le stock a peut-être déjà été utilisé).") });
    } finally {
      setBusy(false);
    }
  };

  if (meta && !can("MANAGE_PURCHASES")) return <ErrorState title="Accès refusé" message="Les bons de commande sont réservés aux responsables." />;
  if (error) return <ErrorState title="Bon de commande" message={error} />;
  if (!order) return <div className="grid min-h-[40vh] place-items-center"><Spinner className="h-8 w-8" /></div>;

  const receivable = ["APPROVED", "SENT", "PARTIALLY_RECEIVED"].includes(order.status) && order.lines.some((line) => line.remaining > 0);
  const nothingReceived = order.lines.every((line) => Number(line.receivedQty) === 0);
  const linkedRequests = order.lines.flatMap((line) => line.requests);

  return (
    <div className="max-w-6xl space-y-6">
      <Link to="/stocks/purchase-orders" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-[#13234b]">
        <ArrowLeft size={14} /> Bons de commande
      </Link>
      <PageHeader
        kicker={`Bon de commande · ${order.supplier.name}`}
        title={order.number}
        subtitle={`${order.lineCount} ligne(s) · ${formatPrice(order.total, order.currency)} HT · reçu à ${order.receivedPercent} %`}
        actions={
          <>
            <Button variant="secondary" onClick={() => !printOrder(order) && setMessage({ type: "error", text: "Autorisez les fenêtres pop-up pour imprimer." })}>
              <Printer size={16} className="mr-2" /> Imprimer
            </Button>
            {order.status === "DRAFT" && (
              <>
                <Button variant="secondary" onClick={() => navigate(`/stocks/purchase-orders/${order.id}/edit`)}>Modifier</Button>
                {can("APPROVE_PURCHASES") && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      window.confirm(`Valider ${order.number} (${formatPrice(order.total, order.currency)} HT) ? Le bon ne sera plus modifiable.`) &&
                      void act(() => stockApi.approvePurchaseOrder(order.id, order.version), "Bon validé : il peut être envoyé au fournisseur.")
                    }
                  >
                    Valider le bon
                  </Button>
                )}
              </>
            )}
            {order.status === "APPROVED" && (
              <Button
                disabled={busy}
                onClick={() => {
                  const ref = window.prompt("Bon transmis au fournisseur (mail, téléphone…). Référence de sa confirmation (facultatif) :", order.supplierRef ?? "");
                  if (ref === null) return;
                  void act(() => stockApi.markPurchaseOrderSent(order.id, { supplierRef: ref.trim() || null }), "Bon marqué comme envoyé.");
                }}
              >
                Marquer envoyé
              </Button>
            )}
            {receivable && !receiving && <Button disabled={busy} onClick={() => openReceipt(order)}>Réceptionner</Button>}
            {order.status === "PARTIALLY_RECEIVED" && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  const reason = askReason("Solder le bon : le reste ne sera pas livré. Motif ?");
                  if (reason) void act(() => stockApi.closePurchaseOrder(order.id, reason), "Bon soldé : le reliquat est abandonné.");
                }}
              >
                Solder
              </Button>
            )}
            {["DRAFT", "APPROVED", "SENT"].includes(order.status) && nothingReceived && (
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => {
                  const reason = askReason(`Annuler ${order.number} : motif ?`);
                  if (reason) void act(() => stockApi.cancelPurchaseOrder(order.id, reason), "Bon annulé. Les demandes liées sont de nouveau à commander.");
                }}
              >
                Annuler le bon
              </Button>
            )}
          </>
        }
      />
      <Feedback message={message} />

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="space-y-1 p-5 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Statut</p>
          <OrderStatusPill value={order.status} />
          <p className="pt-2 text-slate-600">Livraison souhaitée : {frDay(order.expectedAt)}</p>
          {order.supplierRef && <p className="text-slate-600">Réf. fournisseur : {order.supplierRef}</p>}
          {order.closeReason && <p className="text-slate-600">Motif : {order.closeReason}</p>}
        </Card>
        <Card className="space-y-1 p-5 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Fournisseur</p>
          <p className="font-medium text-[#13234b]">{order.supplier.name}</p>
          {[order.supplier.contactName, order.supplier.phone, order.supplier.email].filter(Boolean).map((value) => <p key={value} className="text-slate-600">{value}</p>)}
        </Card>
        <Card className="space-y-1 p-5 text-sm text-slate-600">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Historique</p>
          <p>Créé le {formatDate(order.createdAt)} par {personName(order.createdBy)}</p>
          {order.approvedAt && <p>Validé le {formatDate(order.approvedAt)} par {personName(order.approvedBy)}</p>}
          {order.sentAt && <p>Envoyé le {formatDate(order.sentAt)} par {personName(order.sentBy)}</p>}
          {order.closedAt && <p>{order.status === "CANCELLED" ? "Annulé" : "Soldé"} le {formatDate(order.closedAt)} par {personName(order.closedBy)}</p>}
          {linkedRequests.length > 0 && <p>Demandes : {linkedRequests.map((request) => request.number).join(", ")}</p>}
        </Card>
      </div>

      {order.notes && <Card className="p-5 text-sm text-slate-600"><span className="font-semibold text-slate-700">Commentaire : </span>{order.notes}</Card>}

      <Card className="p-5">
        <h2 className="text-lg font-semibold text-[#13234b]">Lignes</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2 pr-3">Article</th>
                <th className="py-2 pr-3">Commandé</th>
                <th className="py-2 pr-3">Reçu</th>
                <th className="py-2 pr-3">Reste</th>
                <th className="py-2 pr-3">Prix unitaire</th>
                <th className="py-2">Montant</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {order.lines.map((line: PurchaseOrderLine) => (
                <tr key={line.id}>
                  <td className="py-2 pr-3">
                    <Link to={`/stocks/items/${line.item.id}`} className="font-medium text-[#13234b] hover:underline">{line.item.name}</Link>
                    <p className="text-xs text-slate-400">{line.item.sku}{line.supplierRef ? ` · réf. ${line.supplierRef}` : ""}</p>
                  </td>
                  <td className="py-2 pr-3">{formatQty(line.quantity, line.item.unit)}</td>
                  <td className="py-2 pr-3">{formatQty(line.receivedQty)}</td>
                  <td className={`py-2 pr-3 ${line.remaining > 0 ? "font-semibold text-amber-700" : "text-emerald-700"}`}>{formatQty(line.remaining)}</td>
                  <td className="py-2 pr-3">{line.unitPrice !== null ? formatPrice(line.unitPrice, order.currency) : <span className="text-amber-700">à préciser</span>}</td>
                  <td className="py-2">{line.lineTotal !== null ? formatPrice(line.lineTotal, order.currency) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {receiving && (
        <Card className="space-y-4 p-5">
          <div>
            <h2 className="text-lg font-semibold text-[#13234b]">Réception</h2>
            <p className="text-sm text-slate-500">Le reste à recevoir est proposé ; corrigez les quantités livrées, mettez 0 pour une ligne non livrée.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="N° de bon de livraison" maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} />
            <Input label="Commentaire" maxLength={1000} value={receiptNotes} onChange={(e) => setReceiptNotes(e.target.value)} />
          </div>
          {order.lines.filter((line) => line.remaining > 0).map((line) => {
            const entry = receive[line.id];
            if (!entry) return null;
            const set = (patch: Partial<ReceiveLine>) => setReceive((current) => ({ ...current, [line.id]: { ...entry, ...patch } }));
            return (
              <div key={line.id} className="space-y-3 rounded-2xl border border-slate-200 p-4">
                <p className="font-medium text-[#13234b]">
                  {line.item.name} <span className="text-xs font-normal text-slate-400">reste {formatQty(line.remaining, line.item.unit)}</span>
                </p>
                <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr]">
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Emplacement *</label>
                    <select className="h-[52px] w-full rounded-2xl border border-slate-200 bg-white px-4" value={entry.binId} onChange={(e) => set({ binId: e.target.value })}>
                      <option value="">Choisir…</option>
                      {bins.map((bin) => <option key={bin.id} value={bin.id}>{bin.label}</option>)}
                    </select>
                  </div>
                  <Input label={`Quantité reçue (${UNIT_LABELS[line.item.unit] ?? line.item.unit})`} inputMode="decimal" value={entry.quantity} onChange={(e) => set({ quantity: e.target.value })} />
                  {can("VIEW_COSTS") && <Input label={`Prix réel (${order.currency})`} inputMode="decimal" value={entry.unitCost} onChange={(e) => set({ unitCost: e.target.value })} />}
                </div>
                {line.item.isLotTracked && (
                  <div className="grid gap-3 md:grid-cols-2">
                    <Input label="Numéro de lot *" maxLength={60} value={entry.lotNumber} onChange={(e) => set({ lotNumber: e.target.value })} />
                    <Input label="Date de péremption" type="date" min={isoDay(0)} value={entry.expiresAt} onChange={(e) => set({ expiresAt: e.target.value })} />
                  </div>
                )}
                {line.item.isSerialized && (
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Numéros de série * (un par ligne)</label>
                    <textarea className={textareaClass} value={entry.serials} onChange={(e) => set({ serials: e.target.value })} />
                  </div>
                )}
              </div>
            );
          })}
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setReceiving(false)}>Fermer</Button>
            <Button type="button" disabled={busy} onClick={() => void submitReceipt(order)}>{busy ? "Enregistrement…" : "Valider la réception"}</Button>
          </div>
        </Card>
      )}

      <Card className="p-5">
        <h2 className="text-lg font-semibold text-[#13234b]">Réceptions</h2>
        {order.receipts.length === 0 ? (
          <EmptyState title="Aucune réception" message="Les entrées en stock liées à ce bon apparaîtront ici." />
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {order.receipts.map((movement) => (
              <li key={movement.id} className="flex items-start justify-between gap-4 py-3">
                <div className="flex min-w-0 gap-3">
                  <MovementTypePill type={movement.type} />
                  <MovementDetails movement={movement} showItem />
                </div>
                <div className="flex flex-col items-end gap-1">
                  <MovementQuantity movement={movement} />
                  {can("MOVE_STOCK") && movement.type === "RECEIPT" && !movement.reversedBy && (
                    <button type="button" className="text-xs font-semibold text-slate-500 hover:text-red-700 hover:underline" disabled={busy} onClick={() => void reverseReceipt(movement.id)}>
                      Annuler
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
};

export default StockPurchaseOrderDetailPage;
