import { View } from "react-native";
import { ImageIcon } from "lucide-react-native";

import { coverPhoto, type ProductPhoto } from "../lib/photos";
import { getThemeColors } from "../theme";
import { CachedImage } from "./CachedImage";

type Props = {
  photos: ProductPhoto[];
  isDark: boolean;
  size?: number;
  productName: string;
};

/**
 * Miniatura da foto principal do produto, ou um ícone quando não há
 * foto. A foto vem do cache local do aparelho quando já baixada —
 * aparece offline e sem depender de URL assinada válida.
 */
export function ProductThumbnail({ photos, isDark, size = 56, productName }: Readonly<Props>) {
  const colors = getThemeColors(isDark);
  const cover = coverPhoto(photos);
  if (cover?.path) {
    return (
      <CachedImage
        bucket="product-photos"
        path={cover.path}
        remoteUrl={cover.url}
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
