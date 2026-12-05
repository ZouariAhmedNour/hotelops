import React, { useMemo, useState } from "react";
import {
  Alert,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";

import AppButton from "../../../components/ui/AppButton";

import AssetSelector from "../components/AssetSelector";
import PhotoUploader from "../components/PhotoUploader";

import { colors } from "../../../theme/colors";
import {
  type CreatePublicTicketPayload,
  type PublicQrInfo,
} from "../api/publicQrService";
import { usePublicCreateTicket } from "../hooks/usePublicCreateTicket";
import { styles } from "../styles/publicCreateTicket.styles";

const MIN_DESCRIPTION_LENGTH = 10;

type ReporterType = CreatePublicTicketPayload["reporterType"];

type PublicForm = {
  reporterType: ReporterType;
  fullName: string;
  phone: string;
  email: string;
  roomNumber: string;
  reservationCode: string;
  description: string;
};

const reporterOptions: Array<{
  label: string;
  value: ReporterType;
}> = [
  { label: "Client", value: "CLIENT" },
  { label: "Personnel", value: "STAFF" },
  { label: "Visiteur", value: "VISITOR" },
  { label: "Autre", value: "OTHER" },
  { label: "Anonyme", value: "ANONYMOUS" },
];

export default function PublicCreateTicketScreen({ route, navigation }: any) {
  const { token, qrInfo } = route.params as {
    token: string;
    qrInfo: PublicQrInfo;
  };

  const [selectedAssetIds, setSelectedAssetIds] = useState<number[]>([]);

  const {
    photos,
    pickFromCamera,
    pickFromGallery,
    removePhoto,
    submitting,
    submitPublicTicket,
  } = usePublicCreateTicket();

  const [form, setForm] = useState<PublicForm>({
    reporterType: "CLIENT",
    fullName: "",
    phone: "",
    email: "",
    roomNumber: qrInfo.location.roomNumber ?? "",
    reservationCode: "",
    description: "",
  });

  const locationAssets = useMemo(() => {
    return (qrInfo.location.assets ?? []).filter(
      (asset) => asset.isActive !== false
    );
  }, [qrInfo.location.assets]);

  const updateForm = <K extends keyof PublicForm>(
    key: K,
    value: PublicForm[K]
  ) => {
    setForm((currentForm) => ({
      ...currentForm,
      [key]: value,
    }));
  };

  const toggleAsset = (assetId: number) => {
    setSelectedAssetIds((currentIds) => {
      if (currentIds.includes(assetId)) {
        return currentIds.filter((id) => id !== assetId);
      }

      return [...currentIds, assetId];
    });
  };

  const handleSubmit = async () => {
    // Catégorie et priorité sont déterminées par l'agent IA du serveur :
    // la description doit donc être suffisamment précise.
    if (form.description.trim().length < MIN_DESCRIPTION_LENGTH) {
      Alert.alert(
        "Description trop courte",
        "Décrivez le problème en quelques mots : ce qui ne marche pas, depuis quand, s’il y a un danger."
      );
      return;
    }

    const ticket = await submitPublicTicket({
      token,
      reporterType: form.reporterType,
      fullName: form.fullName || undefined,
      phone: form.phone || undefined,
      email: form.email || undefined,
      roomNumber: form.roomNumber || undefined,
      reservationCode: form.reservationCode || undefined,
      description: form.description.trim(),
      assetIds: selectedAssetIds,
    });

    if (!ticket) {
      return;
    }

    Alert.alert(
      "Succès",
      [
        `Référence : ${ticket.ticketNumber}`,
        ticket.category?.name ? `Service concerné : ${ticket.category.name}` : null,
        ticket.priority?.name ? `Priorité : ${ticket.priority.name}` : null,
        "L’équipe maintenance a été prévenue.",
      ]
        .filter(Boolean)
        .join("\n"),
      [
        {
          text: "OK",
          onPress: () => navigation.popToTop(),
        },
      ]
    );
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.kicker}>QR CODE DÉTECTÉ</Text>

      <Text style={styles.title}>Créer un ticket</Text>

      <View style={styles.locationCard}>
        <View style={styles.locationIcon}>
          <Feather name="map-pin" size={24} color={colors.primary} />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.locationLabel}>Localisation détectée</Text>

          <Text style={styles.locationName}>{qrInfo.location.name}</Text>

          <Text style={styles.locationMeta}>
            {qrInfo.location.code}
            {qrInfo.location.floor
              ? ` · Étage ${qrInfo.location.floor}`
              : ""}
            {qrInfo.location.zone ? ` · ${qrInfo.location.zone}` : ""}
          </Text>
        </View>
      </View>

      <Text style={styles.sectionLabel}>VOS INFORMATIONS</Text>

      <View style={styles.selectBox}>
        <Text style={styles.inputLabel}>Je suis</Text>

        <View style={styles.reporterGrid}>
          {reporterOptions.map((item) => {
            const active = form.reporterType === item.value;

            return (
              <Text
                key={item.value}
                onPress={() => updateForm("reporterType", item.value)}
                style={[
                  styles.reporterPill,
                  active && styles.reporterPillActive,
                ]}
              >
                {item.label}
              </Text>
            );
          })}
        </View>
      </View>

      {form.reporterType !== "ANONYMOUS" && (
        <>
          <TextInput
            value={form.fullName}
            onChangeText={(value) => updateForm("fullName", value)}
            placeholder="Nom et prénom"
            placeholderTextColor="#A9B1C7"
            style={styles.input}
          />

          <TextInput
            value={form.phone}
            onChangeText={(value) => updateForm("phone", value)}
            placeholder="Téléphone"
            placeholderTextColor="#A9B1C7"
            keyboardType="phone-pad"
            style={styles.input}
          />

          <TextInput
            value={form.email}
            onChangeText={(value) => updateForm("email", value)}
            placeholder="Email"
            placeholderTextColor="#A9B1C7"
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />
        </>
      )}

      {form.reporterType === "CLIENT" && (
        <>
          <TextInput
            value={form.roomNumber}
            onChangeText={(value) => updateForm("roomNumber", value)}
            placeholder="Numéro de chambre"
            placeholderTextColor="#A9B1C7"
            style={styles.input}
          />

          <TextInput
            value={form.reservationCode}
            onChangeText={(value) => updateForm("reservationCode", value)}
            placeholder="Code réservation"
            placeholderTextColor="#A9B1C7"
            style={styles.input}
          />
        </>
      )}

      <Text style={styles.sectionLabel}>ÉQUIPEMENT(S) CONCERNÉ(S)</Text>

      <AssetSelector
        assets={locationAssets}
        selectedIds={selectedAssetIds}
        onToggle={toggleAsset}
      />

      <Text style={styles.sectionLabel}>DESCRIPTION DU PROBLÈME</Text>

      <TextInput
        value={form.description}
        onChangeText={(value) => updateForm("description", value)}
        placeholder="Ex. : la climatisation ne refroidit plus et fait un bruit fort."
        placeholderTextColor="#A9B1C7"
        multiline
        maxLength={3000}
        style={styles.textArea}
      />

      <View style={styles.noteBox}>
        <Text style={styles.noteText}>
          Pas besoin de choisir le type d’incident ni l’urgence : notre
          assistant les détermine à partir de votre description et de
          l’équipement. Signalez tout danger (fumée, gaz, fuite importante).
        </Text>
      </View>

      <Text style={styles.sectionLabel}>PREUVE VISUELLE</Text>

      <PhotoUploader
        photos={photos}
        onAddFromCamera={pickFromCamera}
        onAddFromGallery={pickFromGallery}
        onRemove={removePhoto}
      />

      <View style={styles.noteBox}>
        <Text style={styles.noteText}>
          Ce ticket restera lié au QR code, à la localisation et aux
          équipements sélectionnés.
        </Text>
      </View>

      <View style={styles.buttonWrapper}>
        <AppButton
          title={submitting ? "Analyse et envoi..." : "Envoyer le signalement"}
          onPress={handleSubmit}
          loading={submitting}
        />
      </View>
    </ScrollView>
  );
}