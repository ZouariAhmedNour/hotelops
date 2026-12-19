import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";

import { colors } from "../../../theme/colors";
import { shadows } from "../../../theme/shadows";
import { getErrorMessage } from "../../../utils/errorHandler";
import AppButton from "../../../components/ui/AppButton";
import { stockMobileService } from "../api/stockMobile.service";
import BarcodeScanModal from "../components/BarcodeScanModal";
import { ISSUE_REASON_LABELS, UNIT_LABELS, formatQty, lotLabel, parseQty } from "../utils/format";
import type { ItemLot, ItemStock, StockItemSummary, StockMeta, Warehouse } from "../types/stock.types";

type MoveKind = "issue" | "return";

/**
 * Magasin de poche : scanner ou chercher une pièce, voir où elle est rangée
 * et combien il en reste, puis la sortir ou la retourner au magasin.
 */
export default function StockLookupScreen() {
  const [meta, setMeta] = useState<StockMeta | null>(null);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<StockItemSummary[] | null>(null);
  const [item, setItem] = useState<StockItemSummary | null>(null);
  const [stock, setStock] = useState<ItemStock | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [move, setMove] = useState<MoveKind | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    stockMobileService.meta().then(setMeta).catch(() => undefined);
  }, []);

  const can = (capability: string) => !!meta?.capabilities.includes(capability);

  const loadStock = useCallback(async (row: StockItemSummary) => {
    setLoading(true);
    try {
      setStock(await stockMobileService.itemStock(row.id));
    } catch (err) {
      setMessage({ type: "error", text: getErrorMessage(err, "Impossible de charger le stock.") });
    } finally {
      setLoading(false);
    }
  }, []);

  const open = (row: StockItemSummary) => {
    setItem(row);
    setResults(null);
    setStock(null);
    void loadStock(row);
  };

  /** Un seul résultat (code-barres) ouvre directement la fiche. */
  const find = async (term: string) => {
    const value = term.trim();
    if (value.length < 2) return;
    setLoading(true);
    setMessage(null);
    setItem(null);
    setStock(null);
    try {
      const page = await stockMobileService.searchItems(value);
      if (page.items.length === 1) {
        setLoading(false);
        open(page.items[0]);
        return;
      }
      setResults(page.items);
    } catch (err) {
      setMessage({ type: "error", text: getErrorMessage(err, "Recherche impossible.") });
    } finally {
      setLoading(false);
    }
  };

  const archived = Boolean(item?.archivedAt);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.searchRow}>
          <Feather name="search" size={18} color={colors.mutedLight} />
          <TextInput
            style={styles.searchInput}
            placeholder="Nom, référence ou code-barres"
            placeholderTextColor={colors.mutedLight}
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={() => void find(search)}
            autoCorrect={false}
            returnKeyType="search"
          />
          {!!search && (
            <Pressable
              onPress={() => {
                setSearch("");
                setResults(null);
                setItem(null);
              }}
              accessibilityLabel="Effacer"
            >
              <Feather name="x" size={18} color={colors.mutedLight} />
            </Pressable>
          )}
          <Pressable style={styles.scanButton} onPress={() => setScanning(true)} accessibilityLabel="Scanner un code-barres">
            <MaterialCommunityIcons name="barcode-scan" size={22} color={colors.white} />
          </Pressable>
        </View>

        {message && <Text style={message.type === "ok" ? styles.ok : styles.error}>{message.text}</Text>}
        {loading && <ActivityIndicator color={colors.primary} style={{ marginTop: 16 }} />}

        {results && !loading && (
          <View style={styles.card}>
            {results.length === 0 ? (
              <Text style={styles.muted}>Aucun article trouvé.</Text>
            ) : (
              results.map((row) => (
                <Pressable key={row.id} style={styles.resultRow} onPress={() => open(row)}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>{row.name}</Text>
                    <Text style={styles.muted}>
                      {row.sku} · {row.defaultBinLabel ?? "sans emplacement habituel"}
                    </Text>
                  </View>
                  {row.stock && <Text style={styles.resultQty}>{formatQty(row.stock.available, row.unit)}</Text>}
                </Pressable>
              ))
            )}
          </View>
        )}

        {item && (
          <View style={{ gap: 12 }}>
            <View style={styles.card}>
              <Text style={styles.itemTitle}>{item.name}</Text>
              <Text style={styles.muted}>
                {item.sku}
                {item.defaultBinLabel ? ` · rangé : ${item.defaultBinLabel}` : ""}
              </Text>
              {archived && <Text style={styles.error}>Article archivé : plus de mouvement possible.</Text>}
            </View>

            {stock && (
              <>
                <View style={styles.totals}>
                  <View style={styles.totalBox}>
                    <Text style={styles.totalLabel}>Disponible</Text>
                    <Text style={styles.totalValue}>{formatQty(stock.totals.available, item.unit)}</Text>
                  </View>
                  {stock.totals.reserved > 0 && (
                    <View style={styles.totalBox}>
                      <Text style={styles.totalLabel}>Réservé</Text>
                      <Text style={[styles.totalValue, { color: colors.info }]}>{formatQty(stock.totals.reserved, item.unit)}</Text>
                    </View>
                  )}
                  {stock.totals.quarantine > 0 && (
                    <View style={styles.totalBox}>
                      <Text style={styles.totalLabel}>Quarantaine</Text>
                      <Text style={[styles.totalValue, { color: colors.warning }]}>{formatQty(stock.totals.quarantine, item.unit)}</Text>
                    </View>
                  )}
                </View>

                {(stock.alerts.belowMin || stock.alerts.belowReorderPoint) && (
                  <Text style={styles.warning}>Stock bas : pensez à faire une demande d’achat.</Text>
                )}

                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Où le trouver</Text>
                  {stock.balances.length === 0 ? (
                    <Text style={styles.muted}>Aucun stock.</Text>
                  ) : (
                    stock.balances.map((row) => (
                      <View key={row.id} style={styles.balanceRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.binLabel}>{row.bin.label}</Text>
                          <Text style={[styles.muted, row.lot?.isExpired && { color: colors.danger }]}>
                            {row.lot ? lotLabel(row.lot) : ""}
                            {row.lot?.isExpired ? " · périmé" : ""}
                            {row.status === "QUARANTINE" ? `${row.lot ? " · " : ""}quarantaine` : ""}
                          </Text>
                        </View>
                        <Text style={styles.balanceQty}>{formatQty(row.quantity, item.unit)}</Text>
                      </View>
                    ))
                  )}
                </View>

                {!archived && can("ISSUE_STOCK") && (
                  <View style={styles.actions}>
                    <AppButton title="Sortir" onPress={() => setMove("issue")} disabled={stock.totals.available <= 0} style={{ flex: 1 }} />
                    <AppButton title="Retourner" variant="secondary" onPress={() => setMove("return")} style={{ flex: 1 }} />
                  </View>
                )}
              </>
            )}
          </View>
        )}

        {!item && !results && !loading && (
          <View style={styles.help}>
            <MaterialCommunityIcons name="barcode-scan" size={44} color={colors.mutedLight} />
            <Text style={styles.helpText}>Scannez le code-barres d’une pièce ou tapez son nom pour savoir où elle est rangée.</Text>
          </View>
        )}
      </ScrollView>

      <BarcodeScanModal
        visible={scanning}
        onClose={() => setScanning(false)}
        onScanned={(code) => {
          setSearch(code);
          void find(code);
        }}
      />

      {item && stock && move && (
        <MovementModal
          kind={move}
          item={item}
          stock={stock}
          meta={meta}
          onClose={() => setMove(null)}
          onDone={(text) => {
            setMove(null);
            setMessage({ type: "ok", text });
            void loadStock(item);
          }}
        />
      )}
    </View>
  );
}

/* ------------------------------ Sortie / retour ------------------------------ */

type MoveProps = {
  kind: MoveKind;
  item: StockItemSummary;
  stock: ItemStock;
  meta: StockMeta | null;
  onClose: () => void;
  onDone: (text: string) => void;
};

function MovementModal({ kind, item, stock, meta, onClose, onDone }: MoveProps) {
  const tracked = item.isLotTracked || item.isSerialized;
  const [sourceId, setSourceId] = useState<number | null>(null);
  const [binId, setBinId] = useState<number | null>(null);
  const [lotId, setLotId] = useState<number | null>(null);
  const [lots, setLots] = useState<ItemLot[]>([]);
  const [bins, setBins] = useState<{ id: number; label: string }[]>([]);
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("WORK_ORDER");
  const [condition, setCondition] = useState<"GOOD" | "DEFECTIVE">("GOOD");
  const [ticketNumber, setTicketNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Sortie : uniquement le stock disponible et non périmé.
  const sources = useMemo(
    () => stock.balances.filter((row) => row.status === "AVAILABLE" && !row.lot?.isExpired),
    [stock.balances]
  );

  useEffect(() => {
    if (kind !== "return") return;
    stockMobileService
      .warehouses()
      .then((warehouses: Warehouse[]) =>
        setBins(warehouses.filter((w) => w.isActive).flatMap((w) => w.bins.filter((b) => b.isActive).map((b) => ({ id: b.id, label: b.label }))))
      )
      .catch(() => undefined);
    if (tracked) stockMobileService.itemLots(item.id).then(setLots).catch(() => undefined);
  }, [kind, item.id, tracked]);

  const reasons = meta?.issueReasons ?? Object.keys(ISSUE_REASON_LABELS);
  const source = sources.find((row) => row.id === sourceId);

  const submit = async () => {
    const quantity = parseQty(qty);
    if (!Number.isFinite(quantity) || quantity <= 0) return Alert.alert("Quantité", "Quantité positive attendue.");
    setSaving(true);
    try {
      if (kind === "issue") {
        if (!source) throw new Error("Choisissez l’emplacement d’où vous prenez la pièce.");
        if (quantity > Number(source.quantity)) throw new Error(`Il n’y a que ${formatQty(source.quantity, item.unit)} à cet emplacement.`);
        if (reason === "WORK_ORDER" && !ticketNumber.trim()) throw new Error("Indiquez le numéro du ticket.");
        await stockMobileService.issue({
          itemId: item.id,
          binId: source.bin.id,
          lotId: source.lot?.id ?? null,
          quantity,
          reason,
          ticketNumber: ticketNumber.trim() || null,
          notes: notes.trim() || null,
        });
        onDone("Sortie enregistrée.");
      } else {
        if (!binId) throw new Error("Choisissez l’emplacement de retour.");
        if (tracked && !lotId) throw new Error(`Choisissez le ${item.isSerialized ? "numéro de série" : "lot"}.`);
        await stockMobileService.returnToStock({
          itemId: item.id,
          binId,
          lotId,
          quantity,
          condition,
          ticketNumber: ticketNumber.trim() || null,
          notes: notes.trim() || null,
        });
        onDone(condition === "GOOD" ? "Retour enregistré : pièce remise en stock." : "Retour enregistré : pièce mise en quarantaine.");
      }
    } catch (err: any) {
      Alert.alert("Enregistrement impossible", err?.response ? getErrorMessage(err) : err?.message ?? "Erreur");
    } finally {
      setSaving(false);
    }
  };

  const Chip = ({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) => (
    <Pressable style={[styles.chip, active && styles.chipActive]} onPress={onPress}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingTop: 24 }]} keyboardShouldPersistTaps="handled">
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{kind === "issue" ? "Sortir une pièce" : "Retourner au magasin"}</Text>
            <Pressable onPress={onClose} accessibilityLabel="Fermer">
              <Feather name="x" size={24} color={colors.text} />
            </Pressable>
          </View>
          <Text style={styles.itemName}>{item.name}</Text>

          {kind === "issue" ? (
            <>
              <Text style={styles.fieldLabel}>Prendre à</Text>
              <View style={styles.wrapChips}>
                {sources.map((row) => (
                  <Chip
                    key={row.id}
                    active={sourceId === row.id}
                    label={`${row.bin.label}${row.lot ? ` · ${lotLabel(row.lot)}` : ""} (${formatQty(row.quantity)})`}
                    onPress={() => setSourceId(row.id)}
                  />
                ))}
              </View>
              <Text style={styles.fieldLabel}>Motif</Text>
              <View style={styles.wrapChips}>
                {reasons.map((value) => (
                  <Chip key={value} active={reason === value} label={ISSUE_REASON_LABELS[value] ?? value} onPress={() => setReason(value)} />
                ))}
              </View>
            </>
          ) : (
            <>
              <Text style={styles.fieldLabel}>Ranger à</Text>
              <View style={styles.wrapChips}>
                {bins.map((bin) => (
                  <Chip key={bin.id} active={binId === bin.id} label={bin.label} onPress={() => setBinId(bin.id)} />
                ))}
              </View>
              {tracked && (
                <>
                  <Text style={styles.fieldLabel}>{item.isSerialized ? "N° de série" : "Lot"}</Text>
                  <View style={styles.wrapChips}>
                    {lots.length === 0 && <Text style={styles.muted}>Aucun lot connu : demandez une réception à votre responsable.</Text>}
                    {lots
                      .filter((lot) => (item.isSerialized ? lot.inStock === 0 : true))
                      .map((lot) => (
                        <Chip key={lot.id} active={lotId === lot.id} label={lotLabel(lot)} onPress={() => setLotId(lot.id)} />
                      ))}
                  </View>
                </>
              )}
              <Text style={styles.fieldLabel}>État de la pièce</Text>
              <View style={styles.wrapChips}>
                <Chip active={condition === "GOOD"} label="Bon état" onPress={() => setCondition("GOOD")} />
                <Chip active={condition === "DEFECTIVE"} label="Défectueuse (quarantaine)" onPress={() => setCondition("DEFECTIVE")} />
              </View>
            </>
          )}

          <Text style={styles.fieldLabel}>Quantité ({UNIT_LABELS[item.unit] ?? item.unit})</Text>
          <TextInput style={styles.qtyInput} keyboardType="decimal-pad" value={qty} onChangeText={setQty} placeholder="0" placeholderTextColor={colors.mutedLight} />

          <Text style={styles.fieldLabel}>N° de ticket{kind === "issue" && reason === "WORK_ORDER" ? " *" : ""}</Text>
          <TextInput
            style={styles.textInput}
            value={ticketNumber}
            onChangeText={setTicketNumber}
            placeholder="TCK-…"
            placeholderTextColor={colors.mutedLight}
            autoCapitalize="characters"
            autoCorrect={false}
          />

          <Text style={styles.fieldLabel}>Commentaire</Text>
          <TextInput style={[styles.textInput, { height: 80 }]} value={notes} onChangeText={setNotes} multiline maxLength={1000} />

          <AppButton title="Enregistrer" onPress={submit} loading={saving} style={{ marginTop: 16 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16, ...shadows.soft },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.card, borderRadius: 18, paddingLeft: 14, padding: 6, ...shadows.soft },
  searchInput: { flex: 1, height: 44, fontSize: 15, color: colors.text },
  scanButton: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  ok: { color: colors.success, backgroundColor: colors.successBg, padding: 12, borderRadius: 14, overflow: "hidden" },
  error: { color: colors.danger, backgroundColor: colors.dangerBg, padding: 12, borderRadius: 14, marginTop: 8, overflow: "hidden" },
  warning: { color: colors.warning, backgroundColor: colors.warningBg, padding: 12, borderRadius: 14, overflow: "hidden" },
  muted: { fontSize: 12, color: colors.muted, marginTop: 2 },
  resultRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  resultQty: { fontSize: 14, fontWeight: "800", color: colors.text },
  itemName: { fontSize: 15, fontWeight: "800", color: colors.text },
  itemTitle: { fontSize: 19, fontWeight: "800", color: colors.text },
  totals: { flexDirection: "row", gap: 10 },
  totalBox: { flex: 1, backgroundColor: colors.card, borderRadius: 18, padding: 14, ...shadows.soft },
  totalLabel: { fontSize: 11, fontWeight: "700", color: colors.mutedLight, textTransform: "uppercase" },
  totalValue: { marginTop: 4, fontSize: 20, fontWeight: "800", color: colors.text },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: colors.text, marginBottom: 4 },
  balanceRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  binLabel: { fontSize: 14, fontWeight: "700", color: colors.text },
  balanceQty: { fontSize: 15, fontWeight: "800", color: colors.text },
  actions: { flexDirection: "row", gap: 12 },
  help: { alignItems: "center", paddingVertical: 48, gap: 12, paddingHorizontal: 24 },
  helpText: { fontSize: 15, color: colors.muted, textAlign: "center" },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  modalTitle: { fontSize: 20, fontWeight: "800", color: colors.text },
  fieldLabel: { marginTop: 8, fontSize: 13, fontWeight: "700", color: colors.muted },
  wrapChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, fontWeight: "700", color: colors.text },
  chipTextActive: { color: colors.white },
  qtyInput: {
    width: 140,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#D5DBE7",
    backgroundColor: colors.inputBackground,
    textAlign: "center",
    fontSize: 20,
    fontWeight: "800",
    color: colors.text,
  },
  textInput: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#D5DBE7",
    backgroundColor: colors.inputBackground,
    paddingHorizontal: 14,
    fontSize: 15,
    color: colors.text,
  },
});
