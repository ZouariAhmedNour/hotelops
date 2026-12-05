import { useEffect, useRef, useState, type FormEvent } from "react";
import { FileText, ImagePlus, Loader2, Star, Trash2, X } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";
import Modal from "../../services/components/Modal";
import { assetApi } from "../../assets/api/assetApi";
import type { MaintenanceAsset } from "../../assets/types/asset.types";

import { fileUrl, stockApi, stockErrorMessage } from "../api/stockApi";
import { selectClass } from "../utils/formStyles";
import { DOCUMENT_TYPE_LABELS, formatDate, formatPrice, formatQty, personName } from "../utils/labels";
import type { ItemSupplierLink, StockItemDetail, Supplier } from "../types/stock.types";

interface CardProps {
  item: StockItemDetail;
  canEdit: boolean;
  onChange: (item: StockItemDetail) => void;
  onError: (message: string) => void;
}

/* ------------------------------- Photos ------------------------------- */

export const ItemPhotosCard = ({ item, canEdit, onChange, onError }: CardProps) => {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const upload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) {
      onError("Image JPEG, PNG, WebP ou HEIC de 10 Mo maximum.");
      return;
    }
    setBusy(true);
    try {
      onChange(await stockApi.addPhoto(item.id, file));
    } catch (err) {
      onError(stockErrorMessage(err, "Envoi de la photo impossible."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (url: string) => {
    if (!window.confirm("Supprimer cette photo ?")) return;
    try {
      onChange(await stockApi.removePhoto(item.id, url));
    } catch (err) {
      onError(stockErrorMessage(err, "Suppression impossible."));
    }
  };

  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold text-[#13234b]">Photos</h2>
      <div className="mt-3 flex flex-wrap gap-3">
        {item.photos.length === 0 && !canEdit && <p className="text-sm text-slate-400">Aucune photo.</p>}
        {item.photos.map((url) => (
          <div key={url} className="relative h-24 w-24 overflow-hidden rounded-2xl border border-slate-200">
            <img src={fileUrl(url)} alt="" className="h-full w-full object-cover" />
            {canEdit && (
              <button type="button" onClick={() => void remove(url)} className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-slate-600 shadow hover:text-red-600" aria-label="Supprimer la photo">
                <X size={14} />
              </button>
            )}
          </div>
        ))}
        {canEdit && item.photos.length < 10 && (
          <button type="button" disabled={busy} onClick={() => input.current?.click()} className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-slate-300 text-xs text-slate-500 hover:border-[#13234b] hover:text-[#13234b]">
            {busy ? <Loader2 size={20} className="animate-spin" /> : <ImagePlus size={20} />}
            {busy ? "Envoi…" : "Ajouter"}
          </button>
        )}
      </div>
      <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
    </Card>
  );
};

/* ----------------------------- Fournisseurs ---------------------------- */

const SupplierLinkModal = ({ item, link, onClose, onSaved, onError }: { item: StockItemDetail; link: ItemSupplierLink | null; onClose: () => void; onSaved: (item: StockItemDetail) => void; onError: (m: string) => void }) => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [form, setForm] = useState({
    supplierId: link ? String(link.supplier.id) : "",
    supplierRef: link?.supplierRef ?? "",
    price: link?.price != null ? String(link.price) : "",
    minOrderQty: link?.minOrderQty != null ? String(link.minOrderQty) : "",
    leadTimeDays: link?.leadTimeDays != null ? String(link.leadTimeDays) : "",
    isPreferred: link?.isPreferred ?? item.suppliers.length === 0,
    notes: link?.notes ?? "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    stockApi.listSuppliers().then(setSuppliers).catch(() => onError("Impossible de charger les fournisseurs."));
  }, [onError]);

  const num = (value: string) => (value.trim() === "" ? null : Number(value.replace(",", ".")));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const numbers = { price: num(form.price), minOrderQty: num(form.minOrderQty), leadTimeDays: num(form.leadTimeDays) };
    if (!form.supplierId) return onError("Choisissez un fournisseur.");
    if (Object.values(numbers).some((value) => value !== null && (!Number.isFinite(value) || value < 0))) {
      return onError("Prix, quantité minimale et délai doivent être des nombres positifs.");
    }
    setSaving(true);
    try {
      onSaved(
        await stockApi.upsertItemSupplier(item.id, {
          supplierId: Number(form.supplierId),
          supplierRef: form.supplierRef.trim() || null,
          ...numbers,
          leadTimeDays: numbers.leadTimeDays === null ? null : Math.round(numbers.leadTimeDays),
          isPreferred: form.isPreferred,
          notes: form.notes.trim() || null,
        }),
      );
    } catch (err) {
      onError(stockErrorMessage(err, "Enregistrement impossible."));
    } finally {
      setSaving(false);
    }
  };

  const linked = new Set(item.suppliers.map((entry) => entry.supplier.id));
  return (
    <Modal title={link ? "Modifier la référence fournisseur" : "Ajouter un fournisseur"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Fournisseur</label>
          <select className={selectClass} value={form.supplierId} disabled={Boolean(link)} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
            <option value="">Choisir…</option>
            {suppliers.filter((supplier) => link || !linked.has(supplier.id)).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
          {suppliers.length === 0 && <p className="mt-2 text-sm text-slate-500">Aucun fournisseur : créez-en dans l’onglet Fournisseurs.</p>}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Input label="Référence chez le fournisseur" value={form.supplierRef} maxLength={80} onChange={(e) => setForm({ ...form, supplierRef: e.target.value })} />
          <Input label={`Prix connu (${item.currency})`} inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          <Input label="Quantité minimale de commande" inputMode="decimal" value={form.minOrderQty} onChange={(e) => setForm({ ...form, minOrderQty: e.target.value })} />
          <Input label="Délai annoncé (jours)" inputMode="numeric" value={form.leadTimeDays} onChange={(e) => setForm({ ...form, leadTimeDays: e.target.value })} />
        </div>
        <Input label="Remarques d’achat" value={form.notes} maxLength={1000} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.isPreferred} onChange={(e) => setForm({ ...form, isPreferred: e.target.checked })} />
          Fournisseur principal (les autres deviennent alternatifs)
        </label>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer"}</Button>
        </div>
      </form>
    </Modal>
  );
};

export const ItemSuppliersCard = ({ item, canEdit, canSeeCosts, onChange, onError }: CardProps & { canSeeCosts: boolean }) => {
  const [modal, setModal] = useState<{ open: boolean; link: ItemSupplierLink | null }>({ open: false, link: null });

  const remove = async (link: ItemSupplierLink) => {
    if (!window.confirm(`Retirer ${link.supplier.name} des fournisseurs de cet article ?`)) return;
    try {
      onChange(await stockApi.removeItemSupplier(item.id, link.supplier.id));
    } catch (err) {
      onError(stockErrorMessage(err, "Suppression impossible."));
    }
  };

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-[#13234b]">Fournisseurs et références d’achat</h2>
        {canEdit && <Button variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => setModal({ open: true, link: null })}>+ Fournisseur</Button>}
      </div>
      {item.suppliers.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">Aucun fournisseur associé.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2 pr-3">Fournisseur</th>
                <th className="py-2 pr-3">Réf. fournisseur</th>
                {canSeeCosts && <th className="py-2 pr-3">Prix</th>}
                <th className="py-2 pr-3">Qté min.</th>
                <th className="py-2 pr-3">Délai</th>
                {canEdit && <th className="py-2" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {item.suppliers.map((link) => (
                <tr key={link.id}>
                  <td className="py-2 pr-3">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                      {link.isPreferred && <Star size={14} className="fill-amber-400 text-amber-400" aria-label="Principal" />}
                      {link.supplier.name}
                    </span>
                    {!link.supplier.isActive && <span className="ml-2 text-xs text-red-600">désactivé</span>}
                    <p className="text-xs text-slate-400">{[link.supplier.phone, link.supplier.email].filter(Boolean).join(" · ")}</p>
                  </td>
                  <td className="py-2 pr-3 text-slate-600">{link.supplierRef ?? "—"}</td>
                  {canSeeCosts && <td className="py-2 pr-3 text-slate-600">{formatPrice(link.price, link.currency)}</td>}
                  <td className="py-2 pr-3 text-slate-600">{formatQty(link.minOrderQty, item.unit)}</td>
                  <td className="py-2 pr-3 text-slate-600">{link.leadTimeDays != null ? `${link.leadTimeDays} j` : "—"}</td>
                  {canEdit && (
                    <td className="py-2 text-right">
                      <button type="button" className="mr-3 text-xs font-semibold text-[#13234b] hover:underline" onClick={() => setModal({ open: true, link })}>Modifier</button>
                      <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => void remove(link)} aria-label="Retirer"><Trash2 size={14} /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {modal.open && (
        <SupplierLinkModal
          item={item}
          link={modal.link}
          onClose={() => setModal({ open: false, link: null })}
          onSaved={(updated) => {
            onChange(updated);
            setModal({ open: false, link: null });
          }}
          onError={onError}
        />
      )}
    </Card>
  );
};

/* ------------------------ Compatibilité équipements ---------------------- */

export const ItemAssetsCard = ({ item, canEdit, onChange, onError }: CardProps) => {
  const [assets, setAssets] = useState<MaintenanceAsset[]>([]);
  const [assetId, setAssetId] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (canEdit) assetApi.getAll().then((list) => setAssets(list.filter((asset) => asset.isActive))).catch(() => undefined);
  }, [canEdit]);

  const add = async () => {
    if (!assetId) return;
    setBusy(true);
    try {
      onChange(await stockApi.addCompatibleAsset(item.id, Number(assetId), notes.trim() || undefined));
      setAssetId("");
      setNotes("");
    } catch (err) {
      onError(stockErrorMessage(err, "Ajout impossible."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number, name: string) => {
    if (!window.confirm(`Retirer la compatibilité avec « ${name} » ?`)) return;
    try {
      onChange(await stockApi.removeCompatibleAsset(item.id, id));
    } catch (err) {
      onError(stockErrorMessage(err, "Suppression impossible."));
    }
  };

  const linked = new Set(item.compatibleAssets.map((link) => link.asset.id));
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold text-[#13234b]">Équipements compatibles</h2>
      <p className="mt-1 text-sm text-slate-500">Seules les compatibilités enregistrées ici sont proposées : aucune n’est devinée.</p>
      {item.compatibleAssets.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">Aucun équipement associé.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {item.compatibleAssets.map((link) => (
            <li key={link.id} className="flex items-start justify-between gap-3 rounded-2xl bg-slate-50 px-3 py-2">
              <div>
                <p className="text-sm font-medium text-slate-800">{link.asset.name} <span className="text-xs text-slate-400">({link.asset.code})</span></p>
                <p className="text-xs text-slate-500">
                  {link.notes ? `${link.notes} · ` : ""}vérifié par {personName(link.verifiedBy)} le {formatDate(link.createdAt)}
                </p>
              </div>
              {canEdit && (
                <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => void remove(link.asset.id, link.asset.name)} aria-label="Retirer">
                  <Trash2 size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="mt-4 grid gap-2 md:grid-cols-[1fr_1fr_auto]">
          <select className={selectClass} value={assetId} onChange={(e) => setAssetId(e.target.value)}>
            <option value="">Ajouter un équipement…</option>
            {assets.filter((asset) => !linked.has(asset.id)).map((asset) => <option key={asset.id} value={asset.id}>{asset.name} ({asset.code})</option>)}
          </select>
          <input className="h-[52px] rounded-2xl border border-slate-200 px-4 text-[15px] outline-none focus:border-[#13234b]" placeholder="Remarque (modèle, version…)" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <Button type="button" disabled={!assetId || busy} onClick={() => void add()}>{busy ? "Ajout…" : "Ajouter"}</Button>
        </div>
      )}
    </Card>
  );
};

/* ------------------------------- Documents ------------------------------ */

export const ItemDocumentsCard = ({ item, canEdit, documentTypes, onChange, onError }: CardProps & { documentTypes: string[] }) => {
  const input = useRef<HTMLInputElement>(null);
  const [type, setType] = useState("DATASHEET");
  const [busy, setBusy] = useState(false);

  const upload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return onError("Fichier de 10 Mo maximum.");
    setBusy(true);
    try {
      onChange(await stockApi.addDocument(item.id, file, type));
    } catch (err) {
      onError(stockErrorMessage(err, "Envoi impossible (PDF ou image uniquement)."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (documentId: number, name: string) => {
    if (!window.confirm(`Supprimer « ${name} » ?`)) return;
    try {
      onChange(await stockApi.removeDocument(item.id, documentId));
    } catch (err) {
      onError(stockErrorMessage(err, "Suppression impossible."));
    }
  };

  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold text-[#13234b]">Documents</h2>
      {item.documents.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">Aucun document (fiche technique, garantie, FDS…).</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {item.documents.map((document) => (
            <li key={document.id} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-3 py-2">
              <a href={fileUrl(document.filePath)} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 text-sm text-[#13234b] hover:underline">
                <FileText size={16} className="shrink-0" />
                <span className="truncate">{document.fileName}</span>
                <span className="shrink-0 text-xs text-slate-400">· {DOCUMENT_TYPE_LABELS[document.type] ?? document.type}</span>
              </a>
              {canEdit && (
                <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => void remove(document.id, document.fileName)} aria-label="Supprimer">
                  <Trash2 size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="mt-4 grid gap-2 md:grid-cols-[1fr_auto]">
          <select className={selectClass} value={type} onChange={(e) => setType(e.target.value)}>
            {documentTypes.filter((value) => value !== "PHOTO").map((value) => <option key={value} value={value}>{DOCUMENT_TYPE_LABELS[value] ?? value}</option>)}
          </select>
          <Button type="button" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Envoi…" : "Joindre un fichier"}</Button>
          <input ref={input} type="file" hidden accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
        </div>
      )}
    </Card>
  );
};
