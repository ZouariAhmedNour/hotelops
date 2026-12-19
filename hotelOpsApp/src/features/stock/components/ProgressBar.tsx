import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors } from "../../../theme/colors";

/** Barre d'avancement d'un inventaire : « 12 / 40 lignes comptées ». */
export default function ProgressBar({ done, total }: { done: number; total: number }) {
  const ratio = total > 0 ? Math.min(1, done / total) : 0;
  return (
    <View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(ratio * 100)}%` }, ratio === 1 && styles.complete]} />
      </View>
      <Text style={styles.label}>
        {done} / {total} ligne{total > 1 ? "s" : ""} comptée{done > 1 ? "s" : ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.info },
  complete: { backgroundColor: colors.success },
  label: { marginTop: 6, fontSize: 12, color: colors.muted, fontWeight: "600" },
});
