import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Plus, Warehouse as WarehouseIcon } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Input from "../../../shared/components/ui/Input";
import Spinner from "../../../shared/components/ui/Spinner";
import EmptyState from "../../../shared/components/feedback/EmptyState";
import ErrorState from "../../../shared/components/feedback/ErrorState";
import Modal from "../../services/components/Modal";
import { locationApi } from "../../locations/api/locationApi";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback, PageHeader } from "../components/Pills";
import { selectClass } from "../utils/formStyles";
import { WAREHOUSE_TYPE_LABELS } from "../utils/labels";
import type { StockBin, Warehouse } from "../types/stock.types";

interface LocationOption { id: number; name: string; code: string }

const WarehouseModal = ({ warehouse, types, onClose, onSaved }: { warehouse: Warehouse | null; types: string[]; onClose: () => void; onSaved: () => void }) => {
  const [form, setForm] = useState({
    name: warehouse?.name ?? "",
    code: warehouse?.code ?? "",
    type: warehouse?.type ?? "MAIN",
    locationId: warehouse?.location ? String(warehouse.location.id) : "",
    description: warehouse?.description ?? "",
  });
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    locationApi.getAll().then((list) => setLocations(list as LocationOption[])).catch(() => undefined);
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const payload = {
      name: form.name.trim(),
      code: form.code.trim(),
      type: form.type,
      locationId: form.locationId ? Number(form.locationId) : null,
      description: form.description.trim() || null,
    };
    setSaving(true);
    try {
      if (warehouse) await stockApi.updateWarehouse(warehouse.id, payload);
      else await stockApi.createWarehouse(payload);
      onSaved();
    } catch (err) {
      setError(stockErrorMessage(err, "Enregistrement impossible."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={warehouse ? "Modifier le magasin" : "Nouveau magasin"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Feedback message={{ type: "error", text: error }} />}
        <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
          <Input label="Nom *" required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="Code *" required maxLength={30} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Type</label>
            <select className={selectClass} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {types.map((type) => <option key={type} value={type}>{WAREHOUSE_TYPE_LABELS[type] ?? type}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Lieu de l’hôtel</label>
            <select className={selectClass} value={form.locationId} onChange={(e) => setForm({ ...form, locationId: e.target.value })}>
              <option value="">Non rattaché</option>
              {locations.map((location) => <option key={location.id} value={location.id}>{location.name} ({location.code})</option>)}
            </select>
          </div>
        </div>
        <Input label="Description" maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer"}</Button>
        </div>
      </form>
    </Modal>
  );
};

const BinModal = ({ warehouse, bin, onClose, onSaved }: { warehouse: Warehouse; bin: StockBin | null; onClose: () => void; onSaved: () => void }) => {
  const [form, setForm] = useState({
    code: bin?.code ?? "", zone: bin?.zone ?? "", rack: bin?.rack ?? "", shelf: bin?.shelf ?? "", bin: bin?.bin ?? "", description: bin?.description ?? "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const payload = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim() || null])) as Record<string, string | null>;
    payload.code = form.code.trim();
    setSaving(true);
    try {
      if (bin) await stockApi.updateBin(bin.id, payload);
      else await stockApi.createBin(warehouse.id, payload as { code: string });
      onSaved();
    } catch (err) {
      setError(stockErrorMessage(err, "Enregistrement impossible."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`${bin ? "Modifier" : "Nouvel"} emplacement — ${warehouse.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Feedback message={{ type: "error", text: error }} />}
        <Input label="Code *" required maxLength={40} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} helperText="Unique dans ce magasin. Ex. A-R2-B-14" />
        <div className="grid gap-4 md:grid-cols-4">
          <Input label="Zone" maxLength={40} value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })} />
          <Input label="Rayonnage" maxLength={40} value={form.rack} onChange={(e) => setForm({ ...form, rack: e.target.value })} />
          <Input label="Étagère" maxLength={40} value={form.shelf} onChange={(e) => setForm({ ...form, shelf: e.target.value })} />
          <Input label="Bac" maxLength={40} value={form.bin} onChange={(e) => setForm({ ...form, bin: e.target.value })} />
        </div>
        <Input label="Description" maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer"}</Button>
        </div>
      </form>
    </Modal>
  );
};

/** Magasins (principal, réserves, atelier, véhicules) et leurs emplacements. */
const StockWarehousesPage = () => {
  const { meta, can } = useStockMeta();
  const [warehouses, setWarehouses] = useState<Warehouse[] | null>(null);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [warehouseModal, setWarehouseModal] = useState<{ open: boolean; warehouse: Warehouse | null }>({ open: false, warehouse: null });
  const [binModal, setBinModal] = useState<{ warehouse: Warehouse; bin: StockBin | null } | null>(null);

  const load = useCallback(async () => {
    try {
      setWarehouses(await stockApi.listWarehouses(includeInactive));
      setError("");
    } catch (err) {
      setError(stockErrorMessage(err, "Impossible de charger les magasins."));
    }
  }, [includeInactive]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const done = (text: string) => {
    setMessage({ type: "ok", text });
    void load();
  };
  const fail = (err: unknown) => setMessage({ type: "error", text: stockErrorMessage(err, "Action impossible.") });

  const toggleWarehouse = async (warehouse: Warehouse) => {
    if (!window.confirm(`${warehouse.isActive ? "Désactiver" : "Réactiver"} ${warehouse.name} ?`)) return;
    try {
      await stockApi.updateWarehouse(warehouse.id, { isActive: !warehouse.isActive });
      done(`${warehouse.name} mis à jour.`);
    } catch (err) {
      fail(err);
    }
  };
  const toggleBin = async (bin: StockBin) => {
    if (!window.confirm(`${bin.isActive ? "Désactiver" : "Réactiver"} l’emplacement ${bin.code} ?`)) return;
    try {
      await stockApi.updateBin(bin.id, { isActive: !bin.isActive });
      done(`Emplacement ${bin.code} mis à jour.`);
    } catch (err) {
      fail(err);
    }
  };

  const canEdit = can("MANAGE_SETTINGS");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Magasins & emplacements"
        subtitle="Où chaque article est rangé : magasin › zone › rayonnage › étagère › bac."
        actions={canEdit && <Button className="rounded-full px-5 py-3" onClick={() => setWarehouseModal({ open: true, warehouse: null })}><Plus size={16} className="mr-2" /> Nouveau magasin</Button>}
      />
      <Feedback message={message} />
      {canEdit && (
        <label className="flex items-center gap-2 text-sm text-slate-500">
          <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} /> Afficher les éléments désactivés
        </label>
      )}

      {error ? (
        <ErrorState message={error} />
      ) : !warehouses ? (
        <div className="grid min-h-[30vh] place-items-center"><Spinner className="h-8 w-8" /></div>
      ) : warehouses.length === 0 ? (
        <EmptyState title="Aucun magasin" message={canEdit ? "Créez le magasin principal pour commencer." : "Aucun magasin n’a encore été configuré."} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          {warehouses.map((warehouse) => (
            <Card key={warehouse.id} className={`p-5 ${warehouse.isActive ? "" : "opacity-60"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[#13234b]/10 text-[#13234b]"><WarehouseIcon size={20} /></div>
                  <div>
                    <h2 className="text-lg font-semibold text-[#13234b]">{warehouse.name} <span className="text-sm font-normal text-slate-400">({warehouse.code})</span></h2>
                    <p className="text-sm text-slate-500">
                      {WAREHOUSE_TYPE_LABELS[warehouse.type] ?? warehouse.type}
                      {warehouse.location ? ` · ${warehouse.location.name}` : ""}
                      {warehouse.isActive ? "" : " · désactivé"}
                    </p>
                    {warehouse.description && <p className="mt-1 text-sm text-slate-500">{warehouse.description}</p>}
                  </div>
                </div>
                {canEdit && (
                  <div className="flex shrink-0 gap-3 text-xs font-semibold">
                    <button type="button" className="text-[#13234b] hover:underline" onClick={() => setWarehouseModal({ open: true, warehouse })}>Modifier</button>
                    <button type="button" className="text-slate-500 hover:underline" onClick={() => void toggleWarehouse(warehouse)}>{warehouse.isActive ? "Désactiver" : "Réactiver"}</button>
                  </div>
                )}
              </div>

              <div className="mt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Emplacements ({warehouse.bins.length})</p>
                  {canEdit && warehouse.isActive && (
                    <button type="button" className="text-xs font-semibold text-[#13234b] hover:underline" onClick={() => setBinModal({ warehouse, bin: null })}>+ Emplacement</button>
                  )}
                </div>
                {warehouse.bins.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-400">Aucun emplacement.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100">
                    {warehouse.bins.map((bin) => (
                      <li key={bin.id} className={`flex items-center justify-between gap-3 py-2 text-sm ${bin.isActive ? "" : "opacity-60"}`}>
                        <div>
                          <p className="font-medium text-slate-800">{bin.code}</p>
                          <p className="text-xs text-slate-500">{bin.label}{bin.isActive ? "" : " · désactivé"}</p>
                        </div>
                        {canEdit && (
                          <div className="flex shrink-0 gap-3 text-xs font-semibold">
                            <button type="button" className="text-[#13234b] hover:underline" onClick={() => setBinModal({ warehouse, bin })}>Modifier</button>
                            <button type="button" className="text-slate-500 hover:underline" onClick={() => void toggleBin(bin)}>{bin.isActive ? "Désactiver" : "Réactiver"}</button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {warehouseModal.open && (
        <WarehouseModal
          warehouse={warehouseModal.warehouse}
          types={meta?.warehouseTypes ?? Object.keys(WAREHOUSE_TYPE_LABELS)}
          onClose={() => setWarehouseModal({ open: false, warehouse: null })}
          onSaved={() => {
            setWarehouseModal({ open: false, warehouse: null });
            done("Magasin enregistré.");
          }}
        />
      )}
      {binModal && (
        <BinModal
          warehouse={binModal.warehouse}
          bin={binModal.bin}
          onClose={() => setBinModal(null)}
          onSaved={() => {
            setBinModal(null);
            done("Emplacement enregistré.");
          }}
        />
      )}
    </div>
  );
};

export default StockWarehousesPage;
