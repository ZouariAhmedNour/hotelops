import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";

import { getApiErrorMessage, resolvePhotoUrl, servicesApi } from "../api/servicesApi";

const MAX_PHOTOS = 10;
const MAX_SIZE = 10 * 1024 * 1024; // 10 Mo, comme le serveur
const ACCEPTED = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

interface Props {
  /** Prestation existante : les photos sont envoyées / supprimées immédiatement. */
  itemId?: number;
  photos: string[];
  onPhotosChange: (photos: string[]) => void;
  /** Nouvelle prestation : photos gardées en attente, envoyées après la création. */
  pendingFiles: File[];
  onPendingChange: (files: File[]) => void;
}

/**
 * Photos d'une prestation (plats, soins, activités…) : ce sont elles que
 * l'application mobile affiche dans le catalogue client.
 */
const ItemPhotosField = ({ itemId, photos, onPhotosChange, pendingFiles, onPendingChange }: Props) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const previews = useMemo(
    () => pendingFiles.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [pendingFiles],
  );
  useEffect(() => () => previews.forEach((preview) => URL.revokeObjectURL(preview.url)), [previews]);

  const total = photos.length + pendingFiles.length;

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    setError("");

    const invalid = selected.find((file) => !ACCEPTED.includes(file.type) || file.size > MAX_SIZE);
    if (invalid) {
      setError(`« ${invalid.name} » refusée : image JPEG, PNG, WebP ou HEIC de 10 Mo maximum.`);
      return;
    }
    const room = MAX_PHOTOS - total;
    if (selected.length > room) {
      setError(`${MAX_PHOTOS} photos maximum par prestation (encore ${Math.max(0, room)} possible(s)).`);
      return;
    }

    if (!itemId) {
      onPendingChange([...pendingFiles, ...selected]);
      return;
    }

    setBusy(true);
    try {
      let latest = photos;
      for (const file of selected) {
        latest = await servicesApi.uploadItemPhoto(itemId, file);
      }
      onPhotosChange(latest);
    } catch (err) {
      setError(getApiErrorMessage(err, "Envoi de la photo impossible."));
    } finally {
      setBusy(false);
    }
  };

  const removeSaved = async (url: string) => {
    if (!itemId || !window.confirm("Supprimer cette photo ?")) return;
    setBusy(true);
    setError("");
    try {
      onPhotosChange(await servicesApi.removeItemPhoto(itemId, url));
    } catch (err) {
      setError(getApiErrorMessage(err, "Suppression impossible."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <label className="block text-sm font-medium text-slate-700">Photos ({total}/{MAX_PHOTOS})</label>
        <span className="text-xs text-slate-400">Affichées dans l’application mobile · la 1re sert de couverture</span>
      </div>

      <div className="flex flex-wrap gap-3">
        {photos.map((url, index) => (
          <div key={url} className="group relative h-24 w-24 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
            <img src={resolvePhotoUrl(url)} alt={`Photo ${index + 1}`} className="h-full w-full object-cover" />
            {index === 0 && (
              <span className="absolute bottom-1 left-1 rounded-full bg-[#13234b] px-2 py-0.5 text-[10px] font-semibold text-white">
                Couverture
              </span>
            )}
            <button
              type="button"
              onClick={() => void removeSaved(url)}
              disabled={busy}
              className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-slate-600 shadow hover:text-red-600"
              aria-label="Supprimer la photo"
            >
              <X size={14} />
            </button>
          </div>
        ))}

        {previews.map(({ file, url }) => (
          <div key={url} className="relative h-24 w-24 overflow-hidden rounded-2xl border border-dashed border-slate-300">
            <img src={url} alt={file.name} className="h-full w-full object-cover opacity-80" />
            <span className="absolute bottom-1 left-1 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-semibold text-white">
              En attente
            </span>
            <button
              type="button"
              onClick={() => onPendingChange(pendingFiles.filter((pending) => pending !== file))}
              className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-slate-600 shadow hover:text-red-600"
              aria-label="Retirer la photo"
            >
              <X size={14} />
            </button>
          </div>
        ))}

        {total < MAX_PHOTOS && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-slate-300 text-xs text-slate-500 hover:border-[#13234b] hover:text-[#13234b] disabled:opacity-60"
          >
            {busy ? <Loader2 size={20} className="animate-spin" /> : <ImagePlus size={20} />}
            {busy ? "Envoi…" : "Ajouter"}
          </button>
        )}
      </div>

      <input ref={inputRef} type="file" accept={ACCEPTED.join(",")} multiple hidden onChange={(e) => void handleFiles(e)} />
      {!itemId && pendingFiles.length > 0 && (
        <p className="mt-2 text-xs text-slate-500">Les photos seront envoyées à l’enregistrement de la prestation.</p>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
};

export default ItemPhotosField;
