import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";

export async function pickStoreLogo() {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.85,
    selectionLimit: 1,
  });

  if (result.canceled || !result.assets[0]?.uri) return undefined;

  const image = await ImageManipulator.manipulateAsync(
    result.assets[0].uri,
    [{ resize: { width: 512, height: 512 } }],
    { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG },
  );
  return image.uri;
}

export async function uploadStoreLogo(userId: string, storeId: string, uri: string) {
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const body = decode(base64);
  return { body, path: `${userId}/${storeId}/logo-${Date.now()}.jpg` };
}
