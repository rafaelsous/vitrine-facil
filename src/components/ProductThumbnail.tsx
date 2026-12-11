import { Image, View } from "react-native";
import { ImageIcon } from "lucide-react-native";

import { coverPhoto, type ProductPhoto } from "../lib/photos";
import { getThemeColors } from "../theme";

type Props = {
  photos: ProductPhoto[];
  isDark: boolean;
  size?: number;
  productName: string;
};

/** Miniatura da foto principal do produto, ou um ícone quando não há foto. */
export function ProductThumbnail({ photos, isDark, size = 56, productName }: Readonly<Props>) {
  const colors = getThemeColors(isDark);
  const cover = coverPhoto(photos);
  if (cover?.url) {
    return (
      <Image
        source={{ uri: cover.url }}
        accessibilityLabel={`Foto de ${productName}`}
        style={{ width: size, height: size, borderRadius: 12 }}
        resizeMode="cover"
      />
    );
  }
  return (
    <View
      accessibilityLabel={`Produto ${productName} sem foto`}
      style={{
        width: size,
        height: size,
        borderRadius: 12,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.selectedSurface,
      }}
    >
      <ImageIcon color={colors.muted} size={Math.round(size / 2.4)} />
    </View>
  );
}
