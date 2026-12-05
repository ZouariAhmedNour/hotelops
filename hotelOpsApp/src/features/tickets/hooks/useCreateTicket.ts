import { useState } from "react";
import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";

import {
  ticketService,
  type CreateTicketPayload,
} from "../api/ticketService";
import type { MaintenanceTicket } from "../../../types/ticket";

const MIN_DESCRIPTION_LENGTH = 10;

export function useCreateTicket() {
  const [details, setDetails] = useState("");
  const [photos, setPhotos] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [loading, setLoading] = useState(false);

  const pickFromCamera = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      Alert.alert("Permission refusée", "Accorde l’accès à la caméra.");
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      quality: 0.8,
      allowsEditing: true,
    });

    if (!result.canceled) {
      setPhotos((previousPhotos) => [
        ...previousPhotos,
        ...result.assets,
      ]);
    }
  };

  const pickFromGallery = async () => {
    const permission =
      await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert("Permission refusée", "Accorde l’accès à la galerie.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      quality: 0.8,
      allowsEditing: false,
      allowsMultipleSelection: true,
    });

    if (!result.canceled) {
      setPhotos((previousPhotos) => [
        ...previousPhotos,
        ...result.assets,
      ]);
    }
  };

  const removePhoto = (uri: string) => {
    setPhotos((previousPhotos) =>
      previousPhotos.filter((item) => item.uri !== uri)
    );
  };

  const submitTicket = async (
    payload: Omit<CreateTicketPayload, "description" | "files">
  ): Promise<MaintenanceTicket | null> => {
    // L'agent IA classe le ticket à partir de la description : elle doit
    // être assez précise (quoi, où, depuis quand).
    if (details.trim().length < MIN_DESCRIPTION_LENGTH) {
      Alert.alert(
        "Description trop courte",
        "Décris le problème en quelques mots : ce qui ne marche pas, depuis quand, s’il y a un danger (fumée, fuite…)."
      );
      return null;
    }

    try {
      setLoading(true);

      const ticket = await ticketService.createTicket({
        ...payload,
        description: details.trim(),
        assetIds: [...new Set(payload.assetIds ?? [])],
        files: photos,
      });

      setDetails("");
      setPhotos([]);

      return ticket;
    } catch (error: any) {
      console.log(
        "CREATE TICKET ERROR =",
        error?.response?.data || error?.message || error
      );

      const backendMessage =
        error?.response?.data?.message ||
        "Impossible de créer le ticket.";

      Alert.alert("Erreur", backendMessage);

      return null;
    } finally {
      setLoading(false);
    }
  };

  return {
    details,
    setDetails,

    photos,
    pickFromCamera,
    pickFromGallery,
    removePhoto,

    loading,
    submitTicket,
  };
}