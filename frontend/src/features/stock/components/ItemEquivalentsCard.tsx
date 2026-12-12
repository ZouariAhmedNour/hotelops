import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Trash2 } from "lucide-react";

import Card from "../../../shared/components/ui/Card";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { formatQty, personName } from "../utils/labels";
import type { StockEquivalent, StockItemDetail, StockItemSummary } from "../types/stock.types";

interface Props {
  item: StockItemDetail;
  canEdit: boolean;
  onError: (message: string) => void;
}

/** Articles validés pouvant remplacer celui-ci (proposés quand le stock manque). */
const ItemEquivalentsCard = ({ item, canEdit, onError }: Props) => {
  const [links, setLinks] = useState<StockEquivalent[]>([]);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<StockItemSummary[]>([]);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    stockApi.listEquivalents(item.id).then(setLinks).catch(() => undefined);
  }, [item.id]);

  useEffect(() => {
    const term = search.trim();
    if (term.length < 2) return;
    const timer = window.setTimeout(() => {
      stockApi.listItems({ search: term, limit: 8 }).then((page) => setResults(page.items)).catch(() => undefined);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const linked = new Set(links.map((link) => link.equivalent.id));
  const candidates = results.filter((result) => result.id !== item.id && !linked.has(result.id) && result.unit === item.unit);

  const add = async (candidate: StockItemSummary) => {
    try {
      setLinks(await stockApi.addEquivalent(item.id, candidate.id, notes.trim() || undefined));
      setSearch("");
      setResults([]);
      setNotes("");
    } catch (err) {
      onError(stockErrorMessage(err, "Ajout impossible."));
    }
  };

  const remove = async (link: StockEquivalent) => {
    if (!window.confirm(`Retirer l’équivalence avec « ${link.equivalent.name} » ?`)) return;
    try {
      setLinks(await stockApi.removeEquivalent(item.id, link.equivalent.id));
    } catch (err) {
      onError(stockErrorMessage(err, "Suppression impossible."));
    }
  };

  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold text-[#13234b]">Articles équivalents</h2>
      <p className="mt-1 text-sm text-slate-500">Articles validés pouvant remplacer celui-ci quand il manque.</p>
      {links.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">Aucun équivalent enregistré.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {links.map((link) => (
            <li key={link.id} className="flex items-start justify-between gap-3 rounded-2xl bg-slate-50 px-3 py-2">
              <div>
                <Link to={`/stocks/items/${link.equivalent.id}`} className="text-sm font-medium text-[#13234b] hover:underline">
                  {link.equivalent.name}
                </Link>{" "}
                <span className="text-xs text-slate-400">({link.equivalent.sku})</span>
                <p className="text-xs text-slate-500">
                  Libre : {formatQty(link.free, link.equivalent.unit)}
                  {link.notes ? ` · ${link.notes}` : ""} · validé par {personName(link.validatedBy)}
                </p>
              </div>
              {canEdit && (
                <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => void remove(link)} aria-label="Retirer">
                  <Trash2 size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="mt-4 space-y-2">
          <input
            className="h-[52px] w-full rounded-2xl border border-slate-200 px-4 text-[15px] outline-none focus:border-[#13234b]"
            placeholder="Rechercher un article de même unité…"
            maxLength={80}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <input
            className="h-[52px] w-full rounded-2xl border border-slate-200 px-4 text-[15px] outline-none focus:border-[#13234b]"
            placeholder="Remarque (ex. même filetage, autre marque)"
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          {search.trim().length >= 2 && candidates.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
              {candidates.map((candidate) => (
                <li key={candidate.id} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span>{candidate.name} <span className="text-xs text-slate-400">{candidate.sku}</span></span>
                  <button type="button" className="text-xs font-semibold text-[#13234b] hover:underline" onClick={() => void add(candidate)}>Ajouter</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
};

export default ItemEquivalentsCard;
