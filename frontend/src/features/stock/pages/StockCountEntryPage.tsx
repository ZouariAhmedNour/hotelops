import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check, PackagePlus, ScanLine } from "lucide-react";

import Button from "../../../shared/components/ui/Button";
import Card from "../../../shared/components/ui/Card";
import Spinner from "../../../shared/components/ui/Spinner";
import ErrorState from "../../../shared/components/feedback/ErrorState";

import { stockApi, stockErrorMessage } from "../api/stockApi";
import { useStockMeta } from "../hooks/useStockMeta";
import { Feedback } from "../components/Pills";
import { ProgressBar } from "../components/CountStatusPill";
import ItemPicker from "../components/ItemPicker";
import { selectClass } from "../utils/formStyles";
import { UNIT_LABELS, formatQty, lotLabel } from "../utils/labels";
import type { ItemLot, StockCountDetail, StockCountLine, StockItemSummary, Warehouse } from "../types/stock.types";

const toNumber = (value: string) => (value.trim() === "" ? NaN : Number(value.replace(",", ".")));
const bigInput = "h-14 w-28 rounded-2xl border border-slate-300 px-3 text-center text-xl font-semibold outline-none focus:border-[#13234b]";

/**
 * Saisie de comptage pensée pour le téléphone : un emplacement à la fois,
 * recherche ou lecture de code-barres, grande zone de saisie, validation ligne par ligne.
 */
const StockCountEntryPage = () => {
  const { id } = useParams();
  const countId = Number(id);
  const { meta, can } = useStockMeta();
  const [count, setCount] = useState<StockCountDetail | null>(null);
  const [lines, setLines] = useState<StockCountLine[] | null>(null);
  const [error, setError] = useState("");
  const [binId, setBinId] = useState("");
  const [onlyPending, setOnlyPending] = useState(true);
  const [search, setSearch] = useState("");
  const [values, setValues] = useState<Record<number, string>>({});
  const [editing, setEditing] = useState<Record<number, boolean>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const inputs = useRef<Record<number, HTMLInputElement | null>>({});

  // Article trouvé sur place
  const [showExtra, setShowExtra] = useState(false);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [extraItem, setExtraItem] = useState<StockItemSummary | null>(null);
  const [extraBin, setExtraBin] = useState("");
  const [extraLots, setExtraLots] = useState<ItemLot[]>([]);
  const [extraLot, setExtraLot] = useState("");
  const [extraQty, setExtraQty] = useState("");

  const load = useCallback(async () => {
    try {
      const [detail, rows] = await Promise.all([stockApi.getCount(countId), stockApi.countLines(countId)]);
      setCount(detail);
      setLines(rows);
    } catch (err) {
      setError(stockErrorMessage(err, "Inventaire introuvable."));
    }
  }, [countId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (showExtra && warehouses.length === 0) stockApi.listWarehouses().then(setWarehouses).catch(() => undefined);
  }, [showExtra, warehouses.length]);

  const chooseExtraItem = (item: StockItemSummary | null) => {
    setExtraItem(item);
    setExtraLot("");
    setExtraLots([]);
    if (item && (item.isLotTracked || item.isSerialized)) stockApi.itemLots(item.id).then(setExtraLots).catch(() => undefined);
  };

  const term = search.trim().toLowerCase();
  const visible = useMemo(
    () =>
      (lines ?? []).filter(
        (line) =>
          (!binId || String(line.bin.id) === binId) &&
          (!onlyPending || line.countedQty === null || editing[line.id]) &&
          (!term ||
            line.item.name.toLowerCase().includes(term) ||
            line.item.sku.toLowerCase().includes(term) ||
            (line.item.barcode ?? "").toLowerCase() === term ||
            (line.lot?.serialNumber ?? "").toLowerCase() === term),
      ),
    [lines, binId, onlyPending, term, editing],
  );

  const counted = (lines ?? []).filter((line) => line.countedQty !== null).length;

  /** Lecture d'un code-barres (la douchette envoie « Entrée ») : on place le curseur sur la ligne trouvée. */
  const onScan = (event: FormEvent) => {
    event.preventDefault();
    if (visible.length === 1) {
      inputs.current[visible[0].id]?.focus();
    } else if (visible.length === 0) {
      setMessage({ type: "error", text: "Aucune ligne pour ce code : si l’article est bien là, ajoutez-le avec « Article trouvé »." });
    }
  };

  const save = async (line: StockCountLine) => {
    const quantity = toNumber(values[line.id] ?? "");
    if (!Number.isFinite(quantity) || quantity < 0) return setMessage({ type: "error", text: `${line.item.name} : quantité invalide (0 si absent).` });
    setSavingId(line.id);
    setMessage(null);
    try {
      await stockApi.enterCount(countId, line.id, quantity);
      setLines((current) =>
        (current ?? []).map((row) => (row.id === line.id ? { ...row, countedQty: quantity, countedAt: new Date().toISOString() } : row)),
      );
      setEditing((current) => ({ ...current, [line.id]: false }));
      setSearch("");
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Enregistrement impossible.") });
    } finally {
      setSavingId(null);
    }
  };

  const addExtra = async (event: FormEvent) => {
    event.preventDefault();
    if (!extraItem) return setMessage({ type: "error", text: "Choisissez l’article trouvé." });
    if (!extraBin) return setMessage({ type: "error", text: "Choisissez l’emplacement." });
    if ((extraItem.isLotTracked || extraItem.isSerialized) && !extraLot) return setMessage({ type: "error", text: "Choisissez le lot ou le n° de série." });
    const quantity = toNumber(extraQty);
    if (!Number.isFinite(quantity) || quantity < 0) return setMessage({ type: "error", text: "Quantité invalide." });
    try {
      await stockApi.addCountLine(countId, { itemId: extraItem.id, binId: Number(extraBin), lotId: extraLot ? Number(extraLot) : null, countedQty: quantity });
      setMessage({ type: "ok", text: `${extraItem.name} ajouté à l’inventaire.` });
      setExtraItem(null);
      setExtraQty("");
      setShowExtra(false);
      void load();
    } catch (err) {
      setMessage({ type: "error", text: stockErrorMessage(err, "Ajout impossible.") });
    }
  };

  if (meta && !can("COUNT_STOCK")) return <ErrorState title="Accès refusé" message="Les inventaires sont réservés à l’équipe de maintenance." />;
  if (error) return <ErrorState title="Inventaire" message={error} />;
  if (!count || !lines) return <div className="grid min-h-[40vh] place-items-center"><Spinner className="h-8 w-8" /></div>;
  if (count.status !== "OPEN") {
    return <ErrorState title={count.number} message="Le comptage de cet inventaire est terminé : plus aucune saisie n’est possible." />;
  }

  const extraBins = warehouses
    .filter((w) => w.id === count.warehouse.id)
    .flatMap((w) => w.bins)
    .filter((bin) => !count.bin || bin.id === count.bin.id);

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-24">
      <Link to={`/stocks/counts/${count.id}`} className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-[#13234b]">
        <ArrowLeft size={14} /> {count.number}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold text-[#13234b]">{count.title}</h1>
        <div className="mt-2"><ProgressBar done={counted} total={lines.length} /></div>
      </div>
      <Feedback message={message} />

      <Card className="sticky top-0 z-10 space-y-3 p-4">
        <select className={selectClass} value={binId} onChange={(e) => setBinId(e.target.value)} aria-label="Emplacement">
          <option value="">Tous les emplacements</option>
          {count.bins.map((bin) => <option key={bin.id} value={bin.id}>{bin.label}</option>)}
        </select>
        <form onSubmit={onScan} className="flex items-center gap-2">
          <ScanLine size={20} className="shrink-0 text-slate-400" />
          <input
            className="h-12 w-full rounded-2xl border border-slate-200 px-4 text-[15px] outline-none focus:border-[#13234b]"
            placeholder="Scanner ou chercher (nom, référence, code-barres)"
            value={search}
            enterKeyHint="search"
            onChange={(e) => setSearch(e.target.value)}
          />
        </form>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} /> Afficher seulement ce qui reste à compter
        </label>
      </Card>

      {visible.length === 0 && (
        <Card className="p-6 text-center text-sm text-slate-500">
          {onlyPending && !term ? "Tout est compté ici. Changez d’emplacement ou décochez le filtre pour corriger une saisie." : "Aucune ligne ne correspond."}
        </Card>
      )}

      <ul className="space-y-3">
        {visible.map((line) => {
          const done = line.countedQty !== null && !editing[line.id];
          return (
            <li key={line.id}>
              <Card className={`p-4 ${done ? "bg-emerald-50/60" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#13234b]">{line.item.name}</p>
                    <p className="text-xs text-slate-500">
                      {line.item.sku}
                      {line.lot ? ` · ${lotLabel(line.lot)}` : ""}
                      {line.status === "QUARANTINE" ? " · quarantaine" : ""}
                    </p>
                    <p className="text-xs text-slate-400">{line.bin.label}</p>
                    {line.expectedQty !== null && <p className="mt-1 text-xs text-slate-500">Attendu : {formatQty(line.expectedQty, line.item.unit)}</p>}
                  </div>
                  {done ? (
                    <div className="text-right">
                      <p className="flex items-center gap-1 text-lg font-semibold text-emerald-700"><Check size={18} /> {formatQty(line.countedQty, line.item.unit)}</p>
                      <button
                        type="button"
                        className="text-xs font-semibold text-[#13234b] hover:underline"
                        onClick={() => {
                          setValues((current) => ({ ...current, [line.id]: String(Number(line.countedQty)) }));
                          setEditing((current) => ({ ...current, [line.id]: true }));
                        }}
                      >
                        Corriger
                      </button>
                    </div>
                  ) : (
                    <form
                      className="flex shrink-0 items-center gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void save(line);
                      }}
                    >
                      <input
                        ref={(element) => {
                          inputs.current[line.id] = element;
                        }}
                        className={bigInput}
                        inputMode="decimal"
                        enterKeyHint="done"
                        aria-label={`Quantité comptée pour ${line.item.name}`}
                        placeholder={UNIT_LABELS[line.item.unit] ?? line.item.unit}
                        value={values[line.id] ?? ""}
                        onChange={(e) => setValues((current) => ({ ...current, [line.id]: e.target.value }))}
                      />
                      <Button type="submit" className="h-14 w-14 rounded-2xl" disabled={savingId === line.id} aria-label="Enregistrer">
                        {savingId === line.id ? <Spinner className="h-4 w-4" /> : <Check size={22} />}
                      </Button>
                    </form>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>

      <Card className="p-4">
        {!showExtra ? (
          <button type="button" className="flex w-full items-center justify-center gap-2 py-2 text-sm font-semibold text-[#13234b]" onClick={() => setShowExtra(true)}>
            <PackagePlus size={18} /> Article trouvé qui n’est pas dans la liste
          </button>
        ) : (
          <form onSubmit={addExtra} className="space-y-3">
            <h2 className="font-semibold text-[#13234b]">Article trouvé sur place</h2>
            <ItemPicker value={extraItem} onChange={chooseExtraItem} />
            <select className={selectClass} value={extraBin} onChange={(e) => setExtraBin(e.target.value)} aria-label="Emplacement de l’article trouvé">
              <option value="">Emplacement…</option>
              {extraBins.map((bin) => <option key={bin.id} value={bin.id}>{bin.label}</option>)}
            </select>
            {extraItem && (extraItem.isLotTracked || extraItem.isSerialized) && (
              <select className={selectClass} value={extraLot} onChange={(e) => setExtraLot(e.target.value)} aria-label="Lot">
                <option value="">{extraItem.isSerialized ? "N° de série…" : "Lot…"}</option>
                {extraLots.map((lot) => <option key={lot.id} value={lot.id}>{lotLabel(lot)}</option>)}
              </select>
            )}
            <div className="flex items-center gap-3">
              <input className={bigInput} inputMode="decimal" placeholder="Qté" value={extraQty} onChange={(e) => setExtraQty(e.target.value)} aria-label="Quantité trouvée" />
              <Button type="submit" className="h-14 flex-1 rounded-2xl">Ajouter</Button>
              <Button type="button" variant="secondary" className="h-14 rounded-2xl" onClick={() => setShowExtra(false)}>Fermer</Button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
};

export default StockCountEntryPage;
