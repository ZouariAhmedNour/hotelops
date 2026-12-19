import React, { useRef } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { Feather } from "@expo/vector-icons";

import { colors } from "../../../theme/colors";

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Code lu (code-barres de l'article, n° de série…) */
  onScanned: (code: string) => void;
};

/** Lecture d'un code-barres avec la caméra du téléphone (remplace la douchette). */
export default function BarcodeScanModal({ visible, onClose, onScanned }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);

  const handleScan = (result: BarcodeScanningResult) => {
    if (handled.current || !result.data) return;
    handled.current = true;
    onScanned(result.data.trim());
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      onShow={() => {
        handled.current = false;
      }}
    >
      <View style={styles.screen}>
        {!permission ? (
          <ActivityIndicator size="large" color={colors.white} />
        ) : !permission.granted ? (
          <View style={styles.permission}>
            <Feather name="camera" size={34} color={colors.white} />
            <Text style={styles.permissionText}>L’accès à la caméra est nécessaire pour lire les codes-barres.</Text>
            <Pressable style={styles.allowButton} onPress={requestPermission}>
              <Text style={styles.allowText}>Autoriser la caméra</Text>
            </Pressable>
          </View>
        ) : (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{
              barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "code93", "itf14", "qr", "datamatrix"],
            }}
            onBarcodeScanned={handleScan}
          />
        )}

        {permission?.granted && (
          <View style={styles.frame} pointerEvents="none">
            <Text style={styles.hint}>Visez le code-barres de l’article</Text>
          </View>
        )}

        <Pressable style={styles.close} onPress={onClose} accessibilityLabel="Fermer le scanner">
          <Feather name="x" size={26} color={colors.white} />
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.black, alignItems: "center", justifyContent: "center" },
  permission: { alignItems: "center", paddingHorizontal: 32, gap: 16 },
  permissionText: { color: colors.white, fontSize: 16, textAlign: "center" },
  allowButton: { backgroundColor: colors.white, borderRadius: 16, paddingHorizontal: 20, paddingVertical: 12 },
  allowText: { color: colors.primary, fontWeight: "700", fontSize: 15 },
  frame: {
    width: "78%",
    height: 200,
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.9)",
    borderRadius: 24,
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 12,
  },
  hint: { color: colors.white, fontWeight: "700", fontSize: 14 },
  close: {
    position: "absolute",
    top: 52,
    right: 20,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
});
