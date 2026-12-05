import { useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Input from "../../../shared/components/ui/Input";
import apiClient from "../../../shared/api/apiClient";
import type { ApiResponse } from "../../../shared/types/api.types";
import { locationApi, type HotelLocation } from "../../locations/api/locationApi";
import type {
  CreateTicketPayload,
  MaintenanceCategory,
  MaintenancePriority,
} from "../types/maintenance.types";

interface TicketFormProps {
  loading?: boolean;
  onSubmit: (values: CreateTicketPayload) => void | Promise<void>;
}

const selectClass =
  "h-[52px] w-full rounded-2xl border border-slate-200 bg-white px-4 text-[15px] outline-none focus:border-[#13234b]";

/**
 * Création d'un ticket depuis le dashboard.
 * Avant : il fallait taper à la main l'ID du lieu, de la catégorie et de la
 * priorité. Maintenant : listes déroulantes, équipements du lieu, et
 * catégorie / priorité « Automatique » laissées à l'agent IA par défaut.
 */
const TicketForm = ({ loading = false, onSubmit }: TicketFormProps) => {
  const [locations, setLocations] = useState<HotelLocation[]>([]);
  const [categories, setCategories] = useState<MaintenanceCategory[]>([]);
  const [priorities, setPriorities] = useState<MaintenancePriority[]>([]);
  const [loadError, setLoadError] = useState("");

  const [locationId, setLocationId] = useState<number | "">("");
  const [assetIds, setAssetIds] = useState<number[]>([]);
  const [description, setDescription] = useState("");
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState<number | "">("");
  const [priorityId, setPriorityId] = useState<number | "">("");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    let ignore = false;
    Promise.all([
      locationApi.getAll(),
      apiClient.get<ApiResponse<MaintenanceCategory[]>>("/categories"),
      apiClient.get<ApiResponse<MaintenancePriority[]>>("/priorities"),
    ])
      .then(([locs, cats, prios]) => {
        if (ignore) return;
        setLocations(locs.filter((location) => location.isActive));
        setCategories((cats.data.data ?? []).filter((category) => category.isActive !== false));
        setPriorities(prios.data.data ?? []);
      })
      .catch(() => !ignore && setLoadError("Impossible de charger les lieux, catégories et priorités."));
    return () => {
      ignore = true;
    };
  }, []);

  const selectedLocation = useMemo(
    () => locations.find((location) => location.id === locationId),
    [locations, locationId],
  );
  const locationAssets = selectedLocation?.locationAssets?.filter((item) => item.isActive) ?? [];

  const toggleAsset = (id: number) =>
    setAssetIds((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!locationId) return setFormError("Choisissez le lieu concerné.");
    if (description.trim().length < 10) return setFormError("Décrivez le problème (10 caractères minimum).");
    if ((categoryId === "") !== (priorityId === "")) {
      return setFormError("Choisissez la catégorie ET la priorité, ou laissez les deux en « Automatique ».");
    }
    setFormError("");
    await onSubmit({
      locationId,
      description: description.trim(),
      reportedFrom: "web",
      ...(assetIds.length ? { assetIds } : {}),
      ...(title.trim() ? { title: title.trim() } : {}),
      ...(categoryId !== "" && priorityId !== "" ? { categoryId, priorityId } : {}),
    });
  };

  const automatic = categoryId === "" && priorityId === "";

  return (
    <form onSubmit={handleSubmit} className="space-y-5 rounded-3xl bg-white p-6 shadow-[0_2px_20px_rgba(15,23,42,0.06)]">
      {loadError && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</p>}

      <div>
        <label className="mb-2 block text-sm font-medium text-slate-700">Lieu</label>
        <select
          className={selectClass}
          value={locationId}
          onChange={(event) => {
            setLocationId(event.target.value ? Number(event.target.value) : "");
            setAssetIds([]);
          }}
          required
        >
          <option value="">Choisir un lieu…</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.name} ({location.code})
            </option>
          ))}
        </select>
      </div>

      {selectedLocation && (
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Équipement(s) concerné(s)</label>
          {locationAssets.length === 0 ? (
            <p className="text-sm text-slate-400">Aucun équipement enregistré pour ce lieu.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {locationAssets.map((item) => {
                const active = assetIds.includes(item.assetId);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleAsset(item.assetId)}
                    className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
                      active ? "bg-[#13234b] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {item.label || item.asset.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div>
        <label className="mb-2 block text-sm font-medium text-slate-700">Description du problème</label>
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={5000}
          placeholder="Ex. : la climatisation ne refroidit plus et fait un bruit fort depuis ce matin."
          className="min-h-[140px] w-full rounded-2xl border border-slate-200 px-4 py-3 outline-none transition focus:border-[#13234b]"
          required
        />
      </div>

      <Input
        label="Titre (facultatif)"
        value={title}
        maxLength={150}
        onChange={(event) => setTitle(event.target.value)}
        helperText="Laissé vide, il est rédigé automatiquement."
      />

      <div className="rounded-2xl border border-slate-200 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-[#13234b]">
          <Sparkles size={16} /> Classement
        </p>
        <p className="mt-1 text-sm text-slate-500">
          {automatic
            ? "Automatique : l’agent IA détermine la catégorie et la priorité à partir de la description et de l’équipement."
            : "Manuel : la catégorie et la priorité choisies seront appliquées telles quelles."}
        </p>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <select className={selectClass} value={categoryId} onChange={(event) => setCategoryId(event.target.value ? Number(event.target.value) : "")}>
            <option value="">Catégorie : automatique</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
          <select className={selectClass} value={priorityId} onChange={(event) => setPriorityId(event.target.value ? Number(event.target.value) : "")}>
            <option value="">Priorité : automatique</option>
            {priorities.map((priority) => (
              <option key={priority.id} value={priority.id}>{priority.name}</option>
            ))}
          </select>
        </div>
      </div>

      {formError && <p className="text-sm text-red-600">{formError}</p>}

      <Button type="submit" disabled={loading} className="rounded-full px-6 py-3">
        {loading ? "Analyse et enregistrement..." : "Créer le ticket"}
      </Button>
    </form>
  );
};

export default TicketForm;
