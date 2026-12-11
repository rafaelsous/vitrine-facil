import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { remainingPhotoSlots } from "./photos";

/**
 * Redimensiona (largura máxima de 1600px) e converte para JPEG comprimido
 * antes do upload: foto de câmera moderna passa fácil de 5 MB e estouraria
 * o storage gratuito; assim cada foto fica em algumas centenas de KB.
 */
async function preparePhoto(uri: string): Promise<string> {
  const image = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1600 } }], {
    compress: 0.8,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return image.uri;
}

/** Abre a galeria permitindo selecionar até o limite restante de fotos. */
export async function pickProductPhotosFromGallery(currentCount: number): Promise<string[]> {
  const remaining = remainingPhotoSlots(currentCount);
  if (remaining === 0) return [];
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error("Permita o acesso às fotos para escolher imagens do produto.");
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    allowsMultipleSelection: true,
    selectionLimit: remaining,
    quality: 0.9,
  });
  if (result.canceled) return [];
  return Promise.all(result.assets.slice(0, remaining).map((asset) => preparePhoto(asset.uri)));
}

/** Abre a câmera para fotografar o produto. */
export async function takeProductPhoto(): Promise<string | undefined> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error("Permita o acesso à câmera para fotografar o produto.");
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    quality: 0.9,
  });
  if (result.canceled || !result.assets[0]?.uri) return undefined;
  return preparePhoto(result.assets[0].uri);
}
