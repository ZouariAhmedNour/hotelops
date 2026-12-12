import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ClipboardList, PackageSearch, ScanLine, ShoppingCart, Ticket, Wrench, X } from "lucide-react";

import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback } from "../components/Pills";
import ItemStockCard from "../components/ItemStockCard";
import { UNIT_LABELS } from "../utils/labels";
import type { StockCount, StockItemDetail, StockItemSummary } from "../types/stock.types";

const Shortcut = ({ to, icon, label }: { to: string; icon: ReactNode; label: string }) => (
  <Link to={to} className="flex flex-col items-center justify-center gap-2 rounded-3xl bg-white p-4 text-center text-sm font-semibold text-[#13234b] shadow-sm active:scale-95">
    {icon}
    {label}
  </Link>
);

/**
 * Magasin de poche : écran pensé pour le téléphone du technicien.
 * Scanner ou chercher un article, voir où il est rangé, le sortir ou le retourner.
 */
const StockMobilePage = () => {
  const { meta, can } = useStockMeta();
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<StockItemSummary[] | null>(null);
  const [item, setItem] = useState<StockItemDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [counts, setCounts] = useState<StockCount[]>([]);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!can("COUNT_STOCK")) return;
    stockApi.listCounts({ status: "OPEN", limit: 5 }).then((page) => setCounts(page.items)).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta]);

  const open = async (id: number) => {
    setLoading(true);
    setMessage(null);
    try {
      setItem(await stockApi.getItem(id));
      setResults(null);
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Article introuvable.") });
    } finally {
      setLoading(false);
    }
  };

  /** Une douchette envoie le code puis « Entrée » : un seul résultat ouvre directement la fiche. */
  const find = async (event: FormEvent) => {
    event.preventDefault();
    const term = search.trim();
    if (term.length < 2) return;
    setLoading(true);
    setMessage(null);
    setItem(null);
    try {
      const page = await stockApi.listItems({ search: term, limit: 15 });
      if (page.items.length === 1) {
        await open(page.items[0].id);
        return;
      }
      setResults(page.items);
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Recherche impossible.") });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-16">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">Magasin de poche</p>
        <h1 className="mt-1 text-3xl font-semibold text-[#13234b]">Trouver une pièce</h1>
      </div>

      <form onSubmit={find} className="flex items-center gap-2 rounded-3xl bg-white p-2 shadow-sm">
        <ScanLine size={22} className="ml-2 shrink-0 text-slate-400" />
        <input
          className="h-12 w-full bg-transparent text-base outline-none"
          placeholder="Scanner un code-barres ou taper un nom"
          value={search}
          enterKeyHint="search"
          autoFocus
          onChange={(e) => setSearch(e.target.value)}
        />
        {search && (
          <button type="button" aria-label="Effacer" className="p-2 text-slate-400" onClick={() => { setSearch(""); setResults(null); setItem(null); }}>
            <X size={18} />
          </button>
        )}
        <button type="submit" className="h-12 rounded-2xl bg-[#13234b] px-5 text-sm font-semibold text-white">Chercher</button>
      </form>
      <Feedback message={message} />

      {loading && <div className="grid min-h-[16vh] place-items-center"><Spinner className="h-6 w-6" /></div>}

      {results && !loading && (
        <Card className="divide-y divide-slate-100 p-2">
          {results.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">Aucun article trouvé.</p>
          ) : (
            results.map((result) => (
              <button key={result.id} type="button" className="flex w-full items-center justify-between gap-3 p-3 text-left active:bg-slate-50" onClick={() => void open(result.id)}>
                <span className="min-w-0">
                  <span className="block font-medium text-[#13234b]">{result.name}</span>
                  <span className="text-xs text-slate-400">{result.sku} · {result.defaultBinLabel ?? "sans emplacement habituel"}</span>
                </span>
                <span className="whitespace-nowrap text-sm font-semibold text-slate-700">
                  {result.stock ? `${result.stock.available.toLocaleString("fr-FR")} ${UNIT_LABELS[result.unit] ?? result.unit}` : ""}
                </span>
              </button>
            ))
          )}
        </Card>
      )}

      {item && !loading && (
        <div className="space-y-3">
          <Card className="p-4">
            <p className="text-lg font-semibold text-[#13234b]">{item.name}</p>
            <p className="text-xs text-slate-500">{item.sku}{item.defaultBinLabel ? ` · rangé : ${item.defaultBinLabel}` : ""}</p>
            <Link to={`/stocks/items/${item.id}`} className="mt-2 inline-block text-sm font-semibold text-[#13234b] underline">Fiche complète</Link>
          </Card>
          <ItemStockCard item={item} meta={meta} can={can} onMessage={setMessage} />
        </div>
      )}

      {!item && !results && !loading && (
        <>
          {counts.length > 0 && (
            <Card className="p-4">
              <p className="mb-2 text-sm font-semibold text-[#13234b]">Inventaires à compter</p>
              <ul className="space-y-2">
                {counts.map((count) => (
                  <li key={count.id}>
                    <Link to={`/stocks/counts/${count.id}/count`} className="flex items-center justify-between rounded-2xl bg-sky-50 px-4 py-3 text-sm">
                      <span className="font-medium text-sky-900">{count.number} · {count.title}</span>
                      <span className="text-xs text-sky-700">{count.progress.counted}/{count.progress.lines}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Shortcut to="/stocks/work-orders" icon={<Ticket size={26} />} label="Pièces d’un ticket" />
            <Shortcut to="/stocks/tools" icon={<Wrench size={26} />} label="Outillage" />
            {can("COUNT_STOCK") && <Shortcut to="/stocks/counts" icon={<ClipboardList size={26} />} label="Inventaires" />}
            {can("REQUEST_PURCHASES") && <Shortcut to="/stocks/replenishment" icon={<ShoppingCart size={26} />} label="Demande d’achat" />}
            <Shortcut to="/stocks" icon={<PackageSearch size={26} />} label="Catalogue" />
          </div>
        </>
      )}
    </div>
  );
};

export default StockMobilePage;
