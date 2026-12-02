import { useState, type FormEvent } from "react";
import Button from "../../../shared/components/ui/Button";
import Input from "../../../shared/components/ui/Input";
import Modal from "./Modal";
import { SERVICE_DOMAINS, type CategoryPayload, type ServiceCategory } from "../types/services.types";
import { DOMAIN_LABELS } from "../utils/labels";

interface Props {
  category: ServiceCategory | null;
  onClose: () => void;
  onSubmit: (payload: CategoryPayload) => Promise<void>;
}

const selectClass =
  "h-[52px] w-full rounded-2xl border border-slate-200 bg-white px-4 text-[15px] outline-none focus:border-[#13234b]";

const CategoryFormModal = ({ category, onClose, onSubmit }: Props) => {
  const [form, setForm] = useState<CategoryPayload>(() => ({
    name: category?.name ?? "",
    code: category?.code ?? "",
    domain: category?.domain ?? "ROOM_SERVICE",
    icon: category?.icon ?? "",
    description: category?.description ?? "",
    sortOrder: category?.sortOrder ?? 0,
    isActive: category?.isActive ?? true,
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const update = <K extends keyof CategoryPayload>(key: K, value: CategoryPayload[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    // Validation locale = confort ; la vraie validation reste côté backend (Zod).
    if (form.name.trim().length < 2) return setError("Le nom doit contenir au moins 2 caractères.");
    if (!/^[A-Za-z0-9_-]{2,40}$/.test(form.code.trim())) {
      return setError("Code : 2 à 40 caractères (lettres, chiffres, - et _).");
    }
    setError("");
    setSaving(true);
    try {
      await onSubmit({
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        domain: form.domain,
        sortOrder: Number(form.sortOrder) || 0,
        ...(form.icon?.trim() ? { icon: form.icon.trim() } : {}),
        ...(form.description?.trim() ? { description: form.description.trim() } : {}),
        ...(category ? { isActive: form.isActive } : {}),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={category ? "Modifier la catégorie" : "Nouvelle catégorie"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Nom" value={form.name} maxLength={80} onChange={(e) => update("name", e.target.value)} required />
          <Input label="Code" value={form.code} maxLength={40} onChange={(e) => update("code", e.target.value)} helperText="Ex. RS_BREAKFAST" required />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Domaine</label>
            <select className={selectClass} value={form.domain} disabled={Boolean(category)} onChange={(e) => update("domain", e.target.value as CategoryPayload["domain"])}>
              {SERVICE_DOMAINS.map((domain) => (
                <option key={domain} value={domain}>{DOMAIN_LABELS[domain]}</option>
              ))}
            </select>
          </div>
          <Input label="Ordre d'affichage" type="number" min={0} max={9999} value={form.sortOrder ?? 0} onChange={(e) => update("sortOrder", Number(e.target.value))} />
        </div>
        <Input label="Icône (optionnel)" value={form.icon ?? ""} maxLength={60} onChange={(e) => update("icon", e.target.value)} />
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Description</label>
          <textarea className="min-h-[90px] w-full rounded-2xl border border-slate-200 p-4 text-[15px] outline-none focus:border-[#13234b]" maxLength={500} value={form.description ?? ""} onChange={(e) => update("description", e.target.value)} />
        </div>
        {category && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={form.isActive ?? true} onChange={(e) => update("isActive", e.target.checked)} />
            Catégorie active (visible dans l'app)
          </label>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer"}</Button>
        </div>
      </form>
    </Modal>
  );
};

export default CategoryFormModal;
