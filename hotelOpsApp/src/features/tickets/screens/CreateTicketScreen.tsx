import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import AppButton from "../../../components/ui/AppButton";

import AssetSelector from "../components/AssetSelector";
import LocationSelector from "../components/LocationSelector";
import PhotoUploader from "../components/PhotoUploader";

import { useCreateTicket } from "../hooks/useCreateTicket";
import { useTicketFormData } from "../hooks/useTicketFromData";
import { styles } from "../styles/createTicket.styles";

/**
 * Signalement simplifié : l'utilisateur indique OÙ (lieu), QUOI (équipement)
 * et décrit le problème. Catégorie (plomberie, électricité…), priorité et
 * urgence sont déterminées par l'agent IA du serveur.
 */
export default function CreateTicketScreen({ navigation }: any) {
  const {
    locations,
    locationId,
    selectedLocationAssets,
    setLocationId,
    loadingData,
  } = useTicketFormData();

  const {
    details,
    setDetails,

    photos,
    pickFromCamera,
    pickFromGallery,
    removePhoto,

    loading,
    submitTicket,
  } = useCreateTicket();

  const [selectedAssetIds, setSelectedAssetIds] = useState<number[]>([]);

  useEffect(() => {
    setSelectedAssetIds([]);
  }, [locationId]);

  const toggleAsset = (assetId: number) => {
    setSelectedAssetIds((currentIds) => {
      if (currentIds.includes(assetId)) {
        return currentIds.filter((id) => id !== assetId);
      }

      return [...currentIds, assetId];
    });
  };

  const handleSubmit = async () => {
    if (!locationId) {
      Alert.alert("Erreur", "Choisis le lieu concerné.");
      return;
    }

    const ticket = await submitTicket({
      locationId,
      reportedFrom: "mobile",
      assetIds: selectedAssetIds,
    });

    if (ticket) {
      const priority = ticket.priority?.name;
      const category = ticket.category?.name;

      Alert.alert(
        "Signalement envoyé",
        [
          `Ticket ${ticket.ticketNumber ?? ""} créé.`,
          category ? `Service concerné : ${category}` : null,
          priority ? `Priorité : ${priority}` : null,
          "L’équipe maintenance a été prévenue.",
        ]
          .filter(Boolean)
          .join("\n"),
        [{ text: "OK", onPress: () => navigation.goBack() }]
      );
    }
  };

  if (loadingData) {
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator size="large" color="#1C2D5A" />

        <Text style={styles.loadingText}>Chargement des données...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.kicker}>SERVICE MAINTENANCE</Text>

      <Text style={styles.title}>Signaler un incident</Text>

      <View style={styles.aiInfo}>
        <Text style={styles.aiInfoTitle}>Classement automatique</Text>
        <Text style={styles.aiInfoText}>
          Indiquez le lieu, l’équipement et décrivez le problème : notre
          assistant détermine le service concerné et le degré d’urgence.
        </Text>
      </View>

      <Text style={styles.sectionLabel}>1. LOCALISATION</Text>

      <LocationSelector
        locations={locations}
        selectedId={locationId}
        onSelect={setLocationId}
      />

      <Text style={styles.sectionLabel}>2. ÉQUIPEMENT CONCERNÉ</Text>

      <AssetSelector
        assets={selectedLocationAssets}
        selectedIds={selectedAssetIds}
        onToggle={toggleAsset}
      />

      <Text style={styles.sectionLabel}>3. DESCRIPTION DU PROBLÈME</Text>

      <TextInput
        value={details}
        onChangeText={setDetails}
        placeholder="Ex. : la douche fuit depuis ce matin, l’eau coule sous la porte de la salle de bain."
        placeholderTextColor="#A9B1C7"
        multiline
        maxLength={3000}
        style={styles.textArea}
      />

      <Text style={styles.hint}>
        Précisez s’il y a un danger (fumée, odeur de gaz, fuite importante,
        personne bloquée) : le ticket sera traité en priorité.
      </Text>

      <Text style={styles.sectionLabel}>4. PHOTO (FACULTATIF)</Text>

      <PhotoUploader
        photos={photos}
        onAddFromCamera={pickFromCamera}
        onAddFromGallery={pickFromGallery}
        onRemove={removePhoto}
      />

      <View style={styles.buttonWrapper}>
        <AppButton
          title={loading ? "Analyse et envoi..." : "Envoyer le signalement"}
          onPress={handleSubmit}
          loading={loading}
        />
      </View>
    </ScrollView>
  );
}
