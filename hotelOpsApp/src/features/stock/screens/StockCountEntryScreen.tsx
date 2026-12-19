import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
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
import ProgressBar from "../components/ProgressBar";
import { UNIT_LABELS, formatQty, lotLabel, parseQty } from "../utils/format";
import type { ItemLot, StockCountDetail, StockCountLine, StockItemSummary } from "../types/stock.types";

/* ------------------------------ Une ligne ------------------------------ */

type LineProps = {
  line: StockCountLine;
  saving: boolean;
  onSave: (line: StockCountLine, quantity: number) => Promise<boolean>;
};

function CountLineCard({ line, saving, onSave }: LineProps) {
  const [editing, setEditing] = useState(line.countedQty === null);
  const [value, setValue] = useState("");
  const done = line.countedQty !== null && !editing;

  const save = async () => {
    const quantity = parseQty(value);
    if (!Number.isFinite(quantity) || quantity < 0) {
      Alert.alert("Quantité invalide", "Saisissez la quantité trouvée (0 si l’article est absent).");
      return;
    }
    if (await onSave(line, quantity)) {
      setEditing(false);
      setValue("");
    }
  };

  return (
    <View style={[styles.lineCard, done && styles.lineDone]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.lineName}>{line.item.name}</Text>
        <Text style={styles.lineMeta}>
          {line.item.sku}
          {line.lot ? ` · ${lotLabel(line.lot)}` : ""}
          {line.status === "QUARANTINE" ? " · quarantaine" : ""}
        </Text>
        <Text style={styles.lineBin}>{line.bin.label}</Text>
        {line.expectedQty !== null && <Text style={styles.lineExpected}>Attendu : {formatQty(line.expectedQty, line.item.unit)}</Text>}
      </View>

      {done ? (
        <View style={styles.doneBox}>
          <View style={styles.doneRow}>
            <Feather name="check" size={18} color={colors.success} />
            <Text style={styles.doneQty}>{formatQty(line.countedQty, line.item.unit)}</Text>
          </View>
          <Pressable
            onPress={() => {
              setValue(String(Number(line.countedQty)));
              setEditing(true);
            }}
          >
            <Text style={styles.fixLink}>Corriger</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.inputRow}>
          <TextInput
            style={styles.qtyInput}
            keyboardType="decimal-pad"
            placeholder={UNIT_LABELS[line.item.unit] ?? line.item.unit}
            placeholderTextColor={colors.mutedLight}
            value={value}
            onChangeText={setValue}
            onSubmitEditing={save}
            returnKeyType="done"
            accessibilityLabel={`Quantité comptée pour ${line.item.name}`}
          />
          <Pressable style={[styles.saveButton, saving && { opacity: 0.6 }]} disabled={saving} onPress={save} accessibilityLabel="Enregistrer">
            {saving ? <ActivityIndicator color={colors.white} /> : <Feather name="check" size={22} color={colors.white} />}
          </Pressable>
        </View>
      )}
    </View>
  );
}

/* ------------------------------ Écran ------------------------------ */

/**
 * Saisie d'un inventaire sur le téléphone de l'agent : un emplacement à la fois,
 * recherche ou lecture du code-barres avec la caméra, validation ligne par ligne.
 */
export default function StockCountEntryScreen({ route, navigation }: any) {
  const countId: number = route.params.countId;
  const [count, setCount] = useState<StockCountDetail | null>(null);
  const [lines, setLines] = useState<StockCountLine[] | null>(null);
  const [error, setError] = useState("");
  const [binId, setBinId] = useState<number | null>(null);
  const [onlyPending, setOnlyPending] = useState(true);
  const [search, setSearch] = useState("");
  const [savingId, setSavingId] = useState<number | null>(null);
  const [scanFor, setScanFor] = useState<"search" | "extra" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showExtra, setShowExtra] = useState(false);

  const load = useCallback(async () => {
    try {
      const [detail, rows] = await Promise.all([stockMobileService.getCount(countId), stockMobileService.countLines(countId)]);
      setCount(detail);
      setLines(rows);
      setError("");
    } catch (err) {
      setError(getErrorMessage(err, "Inventaire introuvable."));
    }
  }, [countId]);

  useEffect(() => {
    void load();
  }, [load]);

  const term = search.trim().toLowerCase();
  const visible = useMemo(
    () =>
      (lines ?? []).filter(
        (line) =>
          (binId === null || line.bin.id === binId) &&
          (!onlyPending || line.countedQty === null) &&
          (!term ||
            line.item.name.toLowerCase().includes(term) ||
            line.item.sku.toLowerCase().includes(term) ||
            (line.item.barcode ?? "").toLowerCase() === term ||
            (line.lot?.serialNumber ?? "").toLowerCase() === term)
      ),
    [lines, binId, onlyPending, term]
  );

  const counted = (lines ?? []).filter((line) => line.countedQty !== null).length;
  const total = lines?.length ?? 0;

  const saveLine = async (line: StockCountLine, quantity: number) => {
    setSavingId(line.id);
    try {
      await stockMobileService.enterCount(countId, line.id, quantity);
      setLines((current) =>
        (current ?? []).map((row) => (row.id === line.id ? { ...row, countedQty: quantity, countedAt: new Date().toISOString() } : row))
      );
      setSearch("");
      return true;
    } catch (err) {
      Alert.alert("Enregistrement impossible", getErrorMessage(err));
      return false;
    } finally {
      setSavingId(null);
    }
  };

  const finish = () => {
    if (!count) return;
    const pending = total - counted;
    if (pending > 0) {
      Alert.alert("Comptage incomplet", `${pending} ligne(s) restent à compter. Saisissez 0 si l’article est absent.`);
      return;
    }
    Alert.alert("Terminer le comptage ?", "Vous ne pourrez plus modifier les quantités. Votre responsable validera les écarts.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Terminer",
        onPress: async () => {
          setSubmitting(true);
          try {
            await stockMobileService.submitCount(count.id, count.version);
            Alert.alert("Comptage terminé", "Merci ! L’inventaire a été transmis à votre responsable.");
            navigation.goBack();
          } catch (err) {
            Alert.alert("Impossible de terminer", getErrorMessage(err));
            void load();
          } finally {
            setSubmitting(false);
          }
        },
      },
    ]);
  };

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }
  if (!count || !lines) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  if (count.status !== "OPEN") {
    return (
      <View style={styles.center}>
        <MaterialCommunityIcons name="clipboard-check-outline" size={42} color={colors.success} />
        <Text style={styles.closedText}>Le comptage de cet inventaire est terminé.</Text>
      </View>
    );
  }

  const header = (
    <View style={{ gap: 12 }}>
      <View style={styles.headerCard}>
        <Text style={styles.headerTitle}>{count.title}</Text>
        <Text style={styles.headerPlace}>{count.bin ? count.bin.label : count.warehouse.name}</Text>
        <View style={{ marginTop: 12 }}>
          <ProgressBar done={counted} total={total} />
        </View>
        {!!count.notes && <Text style={styles.headerNotes}>Consignes : {count.notes}</Text>}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Pressable style={[styles.chip, binId === null && styles.chipActive]} onPress={() => setBinId(null)}>
          <Text style={[styles.chipText, binId === null && styles.chipTextActive]}>Tous</Text>
        </Pressable>
        {count.bins.map((bin) => (
          <Pressable key={bin.id} style={[styles.chip, binId === bin.id && styles.chipActive]} onPress={() => setBinId(bin.id)}>
            <Text style={[styles.chipText, binId === bin.id && styles.chipTextActive]}>{bin.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.searchRow}>
        <Feather name="search" size={18} color={colors.mutedLight} />
        <TextInput
          style={styles.searchInput}
          placeholder="Nom, référence ou code-barres"
          placeholderTextColor={colors.mutedLight}
          value={search}
          onChangeText={setSearch}
          autoCorrect={false}
          returnKeyType="search"
        />
        {!!search && (
          <Pressable onPress={() => setSearch("")} accessibilityLabel="Effacer">
            <Feather name="x" size={18} color={colors.mutedLight} />
          </Pressable>
        )}
        <Pressable style={styles.scanButton} onPress={() => setScanFor("search")} accessibilityLabel="Scanner un code-barres">
          <MaterialCommunityIcons name="barcode-scan" size={22} color={colors.white} />
        </Pressable>
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Seulement ce qui reste à compter</Text>
        <Switch value={onlyPending} onValueChange={setOnlyPending} />
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
      <FlatList
        style={styles.container}
        contentContainerStyle={styles.content}
        data={visible}
        keyExtractor={(line) => String(line.id)}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              {term
                ? "Aucune ligne pour cette recherche. Si l’article est bien là, ajoutez-le avec « Article trouvé »."
                : onlyPending
                  ? "Tout est compté ici. Changez d’emplacement ou désactivez le filtre pour corriger une saisie."
                  : "Aucune ligne."}
            </Text>
          </View>
        }
        renderItem={({ item: line }) => <CountLineCard line={line} saving={savingId === line.id} onSave={saveLine} />}
        ListFooterComponent={
          <View style={{ gap: 12, marginTop: 8 }}>
            <Pressable style={styles.extraButton} onPress={() => setShowExtra(true)}>
              <MaterialCommunityIcons name="package-variant-plus" size={20} color={colors.primary} />
              <Text style={styles.extraText}>Article trouvé qui n’est pas dans la liste</Text>
            </Pressable>
            <AppButton title={counted === total ? "Terminer le comptage" : `Terminer (${total - counted} restante(s))`} onPress={finish} loading={submitting} />
          </View>
        }
      />

      <BarcodeScanModal
        visible={scanFor === "search"}
        onClose={() => setScanFor(null)}
        onScanned={(code) => {
          setBinId(null);
          setOnlyPending(false);
          setSearch(code);
        }}
      />

      <ExtraItemModal
        visible={showExtra}
        count={count}
        onClose={() => setShowExtra(false)}
        onAdded={() => {
          setShowExtra(false);
          void load();
        }}
      />
    </KeyboardAvoidingView>
  );
}

/* ------------------------- Article trouvé sur place ------------------------- */

type ExtraProps = {
  visible: boolean;
  count: StockCountDetail;
  onClose: () => void;
  onAdded: () => void;
};

function ExtraItemModal({ visible, count, onClose, onAdded }: ExtraProps) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<StockItemSummary[]>([]);
  const [item, setItem] = useState<StockItemSummary | null>(null);
  const [bins, setBins] = useState<{ id: number; label: string }[]>([]);
  const [binId, setBinId] = useState<number | null>(null);
  const [lots, setLots] = useState<ItemLot[]>([]);
  const [lotId, setLotId] = useState<number | null>(null);
  const [qty, setQty] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSearch("");
    setResults([]);
    setItem(null);
    setBinId(count.bin?.id ?? null);
    setLotId(null);
    setQty("");
    stockMobileService
      .warehouses()
      .then((warehouses) =>
        setBins(
          warehouses
            .filter((w) => w.id === count.warehouse.id)
            .flatMap((w) => w.bins.filter((b) => b.isActive))
            .filter((b) => !count.bin || b.id === count.bin.id)
            .map((b) => ({ id: b.id, label: b.label }))
        )
      )
      .catch(() => setBins(count.bins));
  }, [visible, count]);

  const find = async (term: string) => {
    if (term.trim().length < 2) return;
    setBusy(true);
    try {
      const page = await stockMobileService.searchItems(term.trim(), 10);
      const active = page.items.filter((row) => !row.archivedAt);
      setResults(active);
      if (active.length === 1) choose(active[0]);
    } catch (err) {
      Alert.alert("Recherche impossible", getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const choose = (row: StockItemSummary) => {
    setItem(row);
    setResults([]);
    setLotId(null);
    setLots([]);
    if (row.isLotTracked || row.isSerialized) stockMobileService.itemLots(row.id).then(setLots).catch(() => undefined);
  };

  const add = async () => {
    if (!item) return Alert.alert("Article", "Choisissez l’article trouvé.");
    if (!binId) return Alert.alert("Emplacement", "Choisissez l’emplacement où il se trouve.");
    if ((item.isLotTracked || item.isSerialized) && !lotId) return Alert.alert("Lot", "Choisissez le lot ou le numéro de série.");
    const quantity = parseQty(qty);
    if (!Number.isFinite(quantity) || quantity < 0) return Alert.alert("Quantité", "Quantité invalide.");
    setBusy(true);
    try {
      await stockMobileService.addCountLine(count.id, { itemId: item.id, binId, lotId, countedQty: quantity });
      Alert.alert("Ajouté", `${item.name} a été ajouté à l’inventaire.`);
      onAdded();
    } catch (err) {
      Alert.alert("Ajout impossible", getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingTop: 24 }]} keyboardShouldPersistTaps="handled">
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Article trouvé sur place</Text>
            <Pressable onPress={onClose} accessibilityLabel="Fermer">
              <Feather name="x" size={24} color={colors.text} />
            </Pressable>
          </View>

          {item ? (
            <View style={styles.headerCard}>
              <Text style={styles.lineName}>{item.name}</Text>
              <Text style={styles.lineMeta}>{item.sku}</Text>
              <Pressable onPress={() => setItem(null)}>
                <Text style={styles.fixLink}>Changer d’article</Text>
              </Pressable>
            </View>
          ) : (
            <>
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
                <Pressable style={styles.scanButton} onPress={() => setScanning(true)} accessibilityLabel="Scanner">
                  <MaterialCommunityIcons name="barcode-scan" size={22} color={colors.white} />
                </Pressable>
              </View>
              {busy && <ActivityIndicator color={colors.primary} />}
              {results.map((row) => (
                <Pressable key={row.id} style={styles.resultRow} onPress={() => choose(row)}>
                  <Text style={styles.lineName}>{row.name}</Text>
                  <Text style={styles.lineMeta}>{row.sku}</Text>
                </Pressable>
              ))}
            </>
          )}

          <Text style={styles.fieldLabel}>Emplacement</Text>
          <View style={styles.wrapChips}>
            {bins.map((bin) => (
              <Pressable key={bin.id} style={[styles.chip, binId === bin.id && styles.chipActive]} onPress={() => setBinId(bin.id)}>
                <Text style={[styles.chipText, binId === bin.id && styles.chipTextActive]}>{bin.label}</Text>
              </Pressable>
            ))}
          </View>

          {item && (item.isLotTracked || item.isSerialized) && (
            <>
              <Text style={styles.fieldLabel}>{item.isSerialized ? "N° de série" : "Lot"}</Text>
              <View style={styles.wrapChips}>
                {lots.length === 0 && <Text style={styles.lineMeta}>Aucun lot connu pour cet article.</Text>}
                {lots.map((lot) => (
                  <Pressable key={lot.id} style={[styles.chip, lotId === lot.id && styles.chipActive]} onPress={() => setLotId(lot.id)}>
                    <Text style={[styles.chipText, lotId === lot.id && styles.chipTextActive]}>{lotLabel(lot)}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          <Text style={styles.fieldLabel}>Quantité trouvée</Text>
          <TextInput
            style={[styles.qtyInput, { width: 140 }]}
            keyboardType="decimal-pad"
            value={qty}
            onChangeText={setQty}
            placeholder={item ? UNIT_LABELS[item.unit] ?? item.unit : "Qté"}
            placeholderTextColor={colors.mutedLight}
          />

          <AppButton title="Ajouter à l’inventaire" onPress={add} loading={busy && !!item} style={{ marginTop: 16 }} />
        </ScrollView>
      </KeyboardAvoidingView>

      <BarcodeScanModal
        visible={scanning}
        onClose={() => setScanning(false)}
        onScanned={(code) => {
          setSearch(code);
          void find(code);
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12, backgroundColor: colors.background },
  errorText: { color: colors.danger, fontSize: 15, textAlign: "center" },
  closedText: { color: colors.text, fontSize: 16, fontWeight: "700", textAlign: "center" },

  headerCard: { backgroundColor: colors.card, borderRadius: 20, padding: 16, ...shadows.soft },
  headerTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
  headerPlace: { marginTop: 2, fontSize: 13, color: colors.muted },
  headerNotes: { marginTop: 10, fontSize: 13, color: colors.text, fontStyle: "italic" },

  chips: { gap: 8, paddingVertical: 2 },
  wrapChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, fontWeight: "700", color: colors.text },
  chipTextActive: { color: colors.white },

  searchRow: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.card, borderRadius: 18, paddingLeft: 14, padding: 6, ...shadows.soft },
  searchInput: { flex: 1, height: 44, fontSize: 15, color: colors.text },
  scanButton: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },

  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 },
  switchLabel: { fontSize: 14, color: colors.text, fontWeight: "600" },

  emptyCard: { backgroundColor: colors.card, borderRadius: 20, padding: 20 },
  emptyText: { color: colors.muted, fontSize: 14, textAlign: "center" },

  lineCard: { flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: colors.card, borderRadius: 20, padding: 14, ...shadows.soft },
  lineDone: { backgroundColor: colors.successBg },
  lineName: { fontSize: 15, fontWeight: "800", color: colors.text },
  lineMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  lineBin: { fontSize: 12, color: colors.mutedLight, marginTop: 2 },
  lineExpected: { fontSize: 12, color: colors.info, marginTop: 4, fontWeight: "600" },

  inputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  qtyInput: {
    width: 86,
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
  saveButton: { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },

  doneBox: { alignItems: "flex-end" },
  doneRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  doneQty: { fontSize: 17, fontWeight: "800", color: colors.success },
  fixLink: { marginTop: 4, fontSize: 13, fontWeight: "700", color: colors.primary },

  extraButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderStyle: "dashed" },
  extraText: { fontSize: 14, fontWeight: "700", color: colors.primary },

  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  modalTitle: { fontSize: 20, fontWeight: "800", color: colors.text },
  resultRow: { backgroundColor: colors.card, borderRadius: 16, padding: 14 },
  fieldLabel: { marginTop: 8, fontSize: 13, fontWeight: "700", color: colors.muted },
});
