import { useState, type FormEvent } from "react";
import Button from "../../../shared/components/ui/Button";
import Input from "../../../shared/components/ui/Input";
import Modal from "./Modal";
import ItemPhotosField from "./ItemPhotosField";
import type { ItemPayload, ServiceCategory, ServiceItem } from "../types/services.types";
import { DOMAIN_LABELS } from "../utils/labels";

interface Props {
  item: ServiceItem | null;
  categories: ServiceCategory[];
  defaultCategoryId?: number;
  onClose: () => void;
  /** pendingFiles : photos choisies pour une NOUVELLE prestation, à envoyer après sa création. */
  onSubmit: (payload: ItemPayload, pendingFiles: File[]) => Promise<void>;
  /** Appelé quand les photos d'une prestation existante changent (pour rafraîchir la liste). */
  onPhotosChanged?: () => void;
}

interface FormState {
  categoryId: number;
  name: string;
  description: string;
  price: string;
  priceMin: string;
  priceMax: string;
  durationMinutes: string;
  prepTimeMinutes: string;
  allergens: string;
  sortOrder: string;
  isAvailable: boolean;
  isActive: boolean;
}

const toStr = (value: string | number | null | undefined) =>
  value === null || value === undefined ? "" : String(value);

/** "" -> undefined ; sinon nombre (NaN refusé à la validation). */
const optionalNumber = (value: string): number | undefined =>
  value.trim() === "" ? undefined : Number(value.replace(",", "."));

const selectClass =
  "h-[52px] w-full rounded-2xl border border-slate-200 bg-white px-4 text-[15px] outline-none focus:border-[#13234b]";

const ItemFormModal = ({ item, categories, defaultCategoryId, onClose, onSubmit, onPhotosChanged }: Props) => {
  const [photos, setPhotos] = useState<string[]>(item?.photos ?? []);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const activeCategories = categories.filter((category) => category.isActive || category.id === item?.categoryId);
  const [form, setForm] = useState<FormState>(() => ({
    categoryId: item?.categoryId ?? defaultCategoryId ?? activeCategories[0]?.id ?? 0,
    name: item?.name ?? "",
    description: item?.description ?? "",
    price: toStr(item?.price),
    priceMin: toStr(item?.priceMin),
    priceMax: toStr(item?.priceMax),
    durationMinutes: toStr(item?.durationMinutes),
    prepTimeMinutes: toStr(item?.prepTimeMinutes),
    allergens: (item?.allergens ?? []).join(", "),
    sortOrder: toStr(item?.sortOrder ?? 0),
    isAvailable: item?.isAvailable ?? true,
    isActive: item?.isActive ?? true,
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const selectedCategory = categories.find((category) => category.id === form.categoryId);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const numbers = {
      price: optionalNumber(form.price),
      priceMin: optionalNumber(form.priceMin),
      priceMax: optionalNumber(form.priceMax),
      durationMinutes: optionalNumber(form.durationMinutes),
      prepTimeMinutes: optionalNumber(form.prepTimeMinutes),
    };
    if (!form.categoryId) return setError("Choisis une catégorie.");
    if (form.name.trim().length < 2) return setError("Le nom doit contenir au moins 2 caractères.");
    if (Object.values(numbers).some((value) => value !== undefined && (!Number.isFinite(value) || value < 0))) {
      return setError("Les prix et durées doivent être des nombres positifs.");
    }
    if (numbers.priceMin !== undefined && numbers.priceMax !== undefined && numbers.priceMin > numbers.priceMax) {
      return setError("Le prix minimum doit être inférieur ou égal au prix maximum.");
    }
    if (selectedCategory?.domain === "ROOM_SERVICE" && numbers.price === undefined) {
      return setError("Un article de room service doit avoir un prix.");
    }
    setError("");
    setSaving(true);
    try {
      await onSubmit({
        categoryId: form.categoryId,
        name: form.name.trim(),
        ...(form.description.trim() ? { description: form.description.trim() } : {}),
        ...(numbers.price !== undefined ? { price: numbers.price } : {}),
        ...(numbers.priceMin !== undefined ? { priceMin: numbers.priceMin } : {}),
        ...(numbers.priceMax !== undefined ? { priceMax: numbers.priceMax } : {}),
        ...(numbers.durationMinutes ? { durationMinutes: Math.round(numbers.durationMinutes) } : {}),
        ...(numbers.prepTimeMinutes ? { prepTimeMinutes: Math.round(numbers.prepTimeMinutes) } : {}),
        allergens: form.allergens.split(",").map((value) => value.trim()).filter(Boolean).slice(0, 20),
        sortOrder: Number(form.sortOrder) || 0,
        isAvailable: form.isAvailable,
        ...(item ? { isActive: form.isActive } : {}),
      }, pendingFiles);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={item ? "Modifier la prestation" : "Nouvelle prestation"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Catégorie</label>
            <select className={selectClass} value={form.categoryId} onChange={(e) => update("categoryId", Number(e.target.value))}>
              {activeCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {DOMAIN_LABELS[category.domain]} — {category.name}
                </option>
              ))}
            </select>
          </div>
          <Input label="Nom" value={form.name} maxLength={120} onChange={(e) => update("name", e.target.value)} required />
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Description</label>
          <textarea className="min-h-[90px] w-full rounded-2xl border border-slate-200 p-4 text-[15px] outline-none focus:border-[#13234b]" maxLength={1000} value={form.description} onChange={(e) => update("description", e.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="Prix (TND)" inputMode="decimal" value={form.price} onChange={(e) => update("price", e.target.value)} />
          <Input label="Prix min" inputMode="decimal" value={form.priceMin} onChange={(e) => update("priceMin", e.target.value)} />
          <Input label="Prix max" inputMode="decimal" value={form.priceMax} onChange={(e) => update("priceMax", e.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="Durée (min)" inputMode="numeric" value={form.durationMinutes} onChange={(e) => update("durationMinutes", e.target.value)} />
          <Input label="Préparation (min)" inputMode="numeric" value={form.prepTimeMinutes} onChange={(e) => update("prepTimeMinutes", e.target.value)} />
          <Input label="Ordre" inputMode="numeric" value={form.sortOrder} onChange={(e) => update("sortOrder", e.target.value)} />
        </div>
        <ItemPhotosField
          itemId={item?.id}
          photos={photos}
          onPhotosChange={(next) => {
            setPhotos(next);
            onPhotosChanged?.();
          }}
          pendingFiles={pendingFiles}
          onPendingChange={setPendingFiles}
        />
        <Input label="Allergènes" value={form.allergens} onChange={(e) => update("allergens", e.target.value)} helperText="Séparés par des virgules (gluten, lait…)" />
        <div className="flex flex-wrap gap-6 text-sm text-slate-700">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.isAvailable} onChange={(e) => update("isAvailable", e.target.checked)} />
            Disponible maintenant
          </label>
          {item && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.isActive} onChange={(e) => update("isActive", e.target.checked)} />
              Active (visible dans l'app)
            </label>
          )}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer"}</Button>
        </div>
      </form>
    </Modal>
  );
};

export default ItemFormModal;
