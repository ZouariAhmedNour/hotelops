import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert } from "react-native";

import { locationService } from "../../../services/locationService";

import type { LocationItem, SelectableAssetItem } from "../types";

/**
 * Données du formulaire de signalement.
 * Catégorie et priorité ne sont plus demandées à l'utilisateur : c'est
 * l'agent IA du serveur qui les déduit de la description et de l'équipement.
 */
export function useTicketFormData() {
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [locationId, setLocationId] = useState<number | null>(null);
  const [loadingData, setLoadingData] = useState(true);

  const selectedLocation = useMemo(
    () => locations.find((item) => item.id === locationId) || null,
    [locations, locationId]
  );

  const selectedLocationAssets = useMemo<SelectableAssetItem[]>(() => {
    const locationAssets = selectedLocation?.locationAssets ?? [];

    return locationAssets
      .filter((locationAsset) => {
        return (
          locationAsset.isActive !== false &&
          locationAsset.asset?.isActive !== false
        );
      })
      .map((locationAsset) => ({
        ...locationAsset.asset,
        locationAssetId: locationAsset.id,
        label: locationAsset.label,
        quantity: locationAsset.quantity,
      }));
  }, [selectedLocation]);

  const loadInitialData = useCallback(async () => {
    try {
      setLoadingData(true);

      const locationsData = await locationService.getAll();

      const activeLocations = locationsData.filter(
        (item) => item.isActive !== false
      );

      setLocations(activeLocations);

      if (activeLocations.length > 0) {
        setLocationId(activeLocations[0].id);
      }
    } catch (error: any) {
      console.log("LOAD TICKET FORM ERROR =", error?.response?.data || error);

      Alert.alert("Erreur", "Impossible de charger les données du formulaire.");
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  return {
    locations,
    locationId,
    selectedLocation,
    selectedLocationAssets,
    setLocationId,

    loadingData,
    reload: loadInitialData,
  };
}