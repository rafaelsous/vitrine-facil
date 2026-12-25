import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { Camera, Images, X } from "lucide-react-native";

import { MAX_PRODUCT_PHOTOS } from "../lib/photos";
import { getThemeColors } from "../theme";
import { Button } from "./Button";
import { CachedImage } from "./CachedImage";

export type PhotoDraft = {
  key: string;
  uri: string;
  /** Foto já salva no Supabase; ausente nas fotos recém-escolhidas. */
  existingId?: string;
  existingPath?: string;
};

type Props = {
  photos: PhotoDraft[];
  isDark: boolean;
  /** Offline: foto sobe para o servidor, então adicionar/remover espera conexão. */
  disabled?: boolean;
  onAddFromGallery: () => void;
  onAddFromCamera: () => void;
  onRemove: (photo: PhotoDraft) => void;
  maxPhotos?: number;
};

/** Seção "Fotos do produto" do formulário: miniaturas, capa e remoção. */
export function ProductPhotosField({
  photos,
  isDark,
  disabled = false,
  onAddFromGallery,
  onAddFromCamera,
  onRemove,
  maxPhotos = MAX_PRODUCT_PHOTOS,
}: Readonly<Props>) {
  const colors = getThemeColors(isDark);
  const atLimit = photos.length >= maxPhotos;
  let footerText = `${photos.length} de ${maxPhotos} fotos`;
  if (disabled) footerText = "Precisa de conexão para adicionar ou remover fotos.";
  else if (atLimit) footerText = "Limite de fotos atingido. Remova uma para trocar.";
  return (
    <View className="mb-4">
      <Text className="mb-1 text-base font-semibold" style={{ color: colors.text }}>
        Fotos do produto
      </Text>
      <Text className="mb-3 text-sm" style={{ color: colors.muted }}>
        Até {maxPhotos} fotos. A primeira é a foto principal, exibida nas listas.
      </Text>
      {photos.length > 0 && (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10, paddingBottom: 4 }}
          className="mb-3"
        >
          {photos.map((photo, index) => (
            <View key={photo.key}>
              {photo.existingPath ? (
                <CachedImage
                  bucket="product-photos"
                  path={photo.existingPath}
                  remoteUrl={photo.uri || undefined}
                  accessibilityLabel={
                    index === 0 ? "Foto principal do produto" : `Foto ${index + 1} do produto`
                  }
                  style={{ width: 88, height: 88, borderRadius: 14 }}
                  resizeMode="cover"
                />
              ) : (
                <Image
                  source={{ uri: photo.uri }}
                  accessibilityLabel={
                    index === 0 ? "Foto principal do produto" : `Foto ${index + 1} do produto`
                  }
                  style={{ width: 88, height: 88, borderRadius: 14 }}
                  resizeMode="cover"
                />
              )}
              {index === 0 && (
                <View
                  className="absolute bottom-1 left-1 rounded-full px-2 py-0.5"
                  style={{ backgroundColor: colors.primary }}
                >
                  <Text className="text-xs font-bold" style={{ color: colors.onPrimary }}>
                    Principal
                  </Text>
                </View>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remover foto ${index + 1} do produto`}
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={() => onRemove(photo)}
                className="absolute -right-1 -top-1 min-h-[36px] min-w-[36px] items-center justify-center rounded-full"
                style={{ backgroundColor: colors.dangerBackground }}
              >
                <X color={colors.onDanger} size={18} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      )}
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Button
            label="Galeria"
            secondary
            disabled={atLimit || disabled}
            onPress={onAddFromGallery}
          />
        </View>
        <View className="flex-1">
          <Button
            label="Câmera"
            secondary
            disabled={atLimit || disabled}
            onPress={onAddFromCamera}
          />
        </View>
      </View>
      <View className="mt-2 flex-row items-center gap-2">
        <Images color={colors.muted} size={16} />
        <Camera color={colors.muted} size={16} />
        <Text className="text-sm" style={{ color: colors.muted }}>
          {footerText}
        </Text>
      </View>
    </View>
  );
}
