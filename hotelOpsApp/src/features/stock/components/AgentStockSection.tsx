import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { MaterialCommunityIcons } from "@expo/vector-icons";

import { colors } from "../../../theme/colors";
import { shadows } from "../../../theme/shadows";
import { stockMobileService } from "../api/stockMobile.service";
import type { StockCount } from "../types/stock.types";

/** Bloc « Magasin » de l'accueil agent : inventaires confiés et magasin de poche. */
export default function AgentStockSection({ navigation }: { navigation: any }) {
  const [counts, setCounts] = useState<StockCount[]>([]);

  useFocusEffect(
    useCallback(() => {
      stockMobileService
        .myCounts("OPEN")
        .then((page) => setCounts(page.items))
        .catch(() => setCounts([]));
    }, [])
  );

  return (
    <View style={styles.section}>
      <Text style={styles.title}>Magasin</Text>

      <View style={styles.tiles}>
        <Pressable style={({ pressed }) => [styles.tile, pressed && styles.pressed]} onPress={() => navigation.navigate("StockCounts")}>
          <MaterialCommunityIcons name="clipboard-list-outline" size={26} color={colors.primary} />
          <Text style={styles.tileText}>Mes inventaires</Text>
          {counts.length > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{counts.length}</Text>
            </View>
          )}
        </Pressable>

        <Pressable style={({ pressed }) => [styles.tile, pressed && styles.pressed]} onPress={() => navigation.navigate("StockLookup")}>
          <MaterialCommunityIcons name="barcode-scan" size={26} color={colors.primary} />
          <Text style={styles.tileText}>Trouver une pièce</Text>
        </Pressable>
      </View>

      {counts.slice(0, 3).map((count) => (
        <Pressable
          key={count.id}
          style={({ pressed }) => [styles.countRow, pressed && styles.pressed]}
          onPress={() => navigation.navigate("StockCountEntry", { countId: count.id, title: count.number })}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.countTitle} numberOfLines={1}>
              {count.number} · {count.title}
            </Text>
            <Text style={styles.countPlace}>{count.bin ? count.bin.label : count.warehouse.name}</Text>
          </View>
          <Text style={styles.countProgress}>
            {count.progress.counted}/{count.progress.lines}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 20, marginTop: 20, gap: 12 },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  tiles: { flexDirection: "row", gap: 12 },
  tile: { flex: 1, alignItems: "center", gap: 8, backgroundColor: colors.card, borderRadius: 20, paddingVertical: 18, ...shadows.soft },
  tileText: { fontSize: 14, fontWeight: "700", color: colors.text },
  pressed: { opacity: 0.85 },
  badge: { position: "absolute", top: 10, right: 12, minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  badgeText: { color: colors.white, fontSize: 12, fontWeight: "800" },
  countRow: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.infoBg, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 },
  countTitle: { fontSize: 14, fontWeight: "700", color: colors.info },
  countPlace: { fontSize: 12, color: colors.info, opacity: 0.8 },
  countProgress: { fontSize: 13, fontWeight: "800", color: colors.info },
});
