import React, { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { MaterialCommunityIcons } from "@expo/vector-icons";

import { colors } from "../../../theme/colors";
import { shadows } from "../../../theme/shadows";
import { getErrorMessage } from "../../../utils/errorHandler";
import { stockMobileService } from "../api/stockMobile.service";
import ProgressBar from "../components/ProgressBar";
import type { StockCount } from "../types/stock.types";

/** Inventaires confiés à l'agent (créés et assignés depuis le dashboard par un responsable). */
export default function StockCountListScreen({ navigation }: any) {
  const [counts, setCounts] = useState<StockCount[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const page = await stockMobileService.myCounts("OPEN");
      setCounts(page.items);
      setError("");
    } catch (err) {
      setError(getErrorMessage(err, "Impossible de charger vos inventaires."));
      setCounts((current) => current ?? []);
    }
  }, []);

  // Rechargé à chaque retour sur l'écran (après un comptage terminé, par exemple).
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (!counts) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={counts}
      keyExtractor={(count) => String(count.id)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={
        <View>
          <Text style={styles.intro}>Comptez article par article, puis terminez le comptage : votre responsable validera les écarts.</Text>
          {!!error && <Text style={styles.error}>{error}</Text>}
        </View>
      }
      ListEmptyComponent={
        <View style={styles.empty}>
          <MaterialCommunityIcons name="clipboard-check-outline" size={40} color={colors.mutedLight} />
          <Text style={styles.emptyText}>Aucun inventaire à faire pour le moment.</Text>
        </View>
      }
      renderItem={({ item: count }) => (
        <Pressable
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}
          onPress={() => navigation.navigate("StockCountEntry", { countId: count.id, title: count.number })}
        >
          <View style={styles.cardHeader}>
            <Text style={styles.number}>{count.number}</Text>
            {count.isBlind && <Text style={styles.badge}>À l’aveugle</Text>}
          </View>
          <Text style={styles.title}>{count.title}</Text>
          <Text style={styles.place}>
            {count.bin ? count.bin.label : count.warehouse.name}
            {count.category ? ` · ${count.category.name}` : ""}
          </Text>
          <View style={{ marginTop: 12 }}>
            <ProgressBar done={count.progress.counted} total={count.progress.lines} />
          </View>
          {!!count.notes && <Text style={styles.notes}>Consignes : {count.notes}</Text>}
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  intro: { color: colors.muted, fontSize: 14, marginBottom: 4 },
  error: { color: colors.danger, backgroundColor: colors.dangerBg, padding: 12, borderRadius: 14, marginTop: 8 },
  empty: { alignItems: "center", paddingVertical: 48, gap: 10 },
  emptyText: { color: colors.muted, fontSize: 15 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16, ...shadows.soft },
  pressed: { opacity: 0.9 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  number: { fontSize: 12, fontWeight: "800", color: colors.mutedLight, letterSpacing: 0.5 },
  badge: { fontSize: 11, fontWeight: "700", color: colors.info, backgroundColor: colors.infoBg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: "hidden" },
  title: { marginTop: 4, fontSize: 17, fontWeight: "800", color: colors.text },
  place: { marginTop: 2, fontSize: 13, color: colors.muted },
  notes: { marginTop: 10, fontSize: 13, color: colors.text, fontStyle: "italic" },
});
