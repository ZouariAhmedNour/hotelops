import { useEffect, useState } from "react";

import Input from "../../../shared/components/ui/Input";
import { stockApi } from "../api/stockApi";
import { UNIT_LABELS } from "../utils/labels";
import type { StockItemSummary } from "../types/stock.types";

/** Recherche d'un article du catalogue (nom, référence, code-barres). */
const ItemPicker = ({
  label = "Article *",
  value,
  onChange,
}: {
  label?: string;
  value: StockItemSummary | null;
  onChange: (item: StockItemSummary | null) => void;
}) => {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<StockItemSummary[]>([]);
  /** Terme pour lequel la recherche a répondu (pour afficher « aucun article »). */
  const [searched, setSearched] = useState("");

  useEffect(() => {
    const term = search.trim();
    if (value || term.length < 2) return;
    let ignore = false;
    const timer = window.setTimeout(() => {
      stockApi
        .listItems({ search: term, limit: 8 })
        .then((page) => {
          if (ignore) return;
          setResults(page.items.filter((item) => !item.archivedAt));
          setSearched(term);
        })
        .catch(() => undefined);
    }, 350);
    return () => {
      ignore = true;
      window.clearTimeout(timer);
    };
  }, [search, value]);

  if (value) {
    return (
      <div>
        <p className="mb-2 block text-sm font-medium text-slate-700">{label}</p>
        <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
          <div>
            <p className="font-medium text-[#13234b]">{value.name}</p>
            <p className="text-xs text-slate-500">{value.sku} · {UNIT_LABELS[value.unit] ?? value.unit}</p>
          </div>
          <button type="button" className="text-xs font-semibold text-[#13234b] hover:underline" onClick={() => { onChange(null); setSearch(""); setResults([]); }}>
            Changer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      <Input
        label={label}
        placeholder="Nom, référence, code-barres…"
        maxLength={80}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => {
          // Entrée (ou douchette) : s'il n'y a qu'un résultat, il est choisi directement.
          if (e.key === "Enter" && results.length === 1 && search.trim().length >= 2) {
            e.preventDefault();
            onChange(results[0]);
            setResults([]);
          }
        }}
      />
      <p className="mt-1 text-xs text-slate-400">
        {search.trim().length < 2
          ? "Tapez au moins 2 caractères, puis choisissez l’article dans la liste."
          : results.length === 0 && searched === search.trim()
            ? "Aucun article trouvé : vérifiez le nom ou la référence."
            : "Cliquez sur l’article dans la liste pour le sélectionner."}
      </p>
      {search.trim().length >= 2 && results.length > 0 && (
        <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
          {results.map((item) => (
            <li key={item.id}>
              <button type="button" className="w-full px-4 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { onChange(item); setResults([]); }}>
                <span className="font-medium text-slate-800">{item.name}</span> <span className="text-xs text-slate-400">{item.sku}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default ItemPicker;
