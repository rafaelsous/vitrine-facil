import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";

import { CachedImage } from "./CachedImage";
import { Image as PhotoIcon, Store as StoreIcon } from "lucide-react-native";

import { pickStoreLogo } from "../lib/storeLogo";
import { getThemeColors } from "../theme";

import { useApp } from "../store/AppStore";
import { notifyError } from "../lib/toast";

export function StoreLogoPicker({
  uri,
  cachePath,
  onChange,
  compact = false,
  optional = false,
  disabled = false,
}: Readonly<{
  uri?: string;
  /**
   * Caminho da logo já salva no Storage, quando uri é a logo atual da
   * loja: exibe do cache local do aparelho. Logo recém-escolhida não
   * tem cachePath e exibe do arquivo escolhido.
   */
  cachePath?: string;
  onChange: (uri?: string) => void;
  compact?: boolean;
  optional?: boolean;
  /** Offline: logo sobe para o servidor ao salvar a loja. */
  disabled?: boolean;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  const [imageFailed, setImageFailed] = useState(false);
  const sizeClassName = compact ? "h-20 w-20 rounded-2xl" : "h-32 w-32 rounded-3xl";
  const showImage = Boolean(uri) && !imageFailed;
  const iconSize = compact ? 30 : 44;

  let logoContent: React.ReactNode;
  if (showImage && cachePath) {
    logoContent = (
      <CachedImage
        bucket="store-logos"
        path={cachePath}
        remoteUrl={uri}
        style={{ width: "100%", height: "100%" }}
        resizeMode="cover"
        onError={() => setImageFailed(true)}
      />
    );
  } else if (showImage) {
    logoContent = (
      <Image
        source={{ uri }}
        className="h-full w-full"
        resizeMode="cover"
        onError={() => setImageFailed(true)}
      />
    );
  } else if (uri) {
    logoContent = <StoreIcon color={colors.primaryText} size={iconSize} />;
  } else {
    logoContent = <PhotoIcon color={colors.primaryText} size={iconSize} />;
  }

  const selectLogo = async () => {
    try {
      const selectedUri = await pickStoreLogo();
      if (selectedUri) {
        setImageFailed(false);
        onChange(selectedUri);
      }
    } catch (error) {
      notifyError(error instanceof Error ? error.message : "Não foi possível selecionar a imagem.");
    }
  };

  return (
    <View className="mb-4 items-center">
      <Text className="mb-2 text-base font-semibold" style={{ color: colors.text }}>
        Logo da loja{optional ? " (opcional)" : ""}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={showImage ? "Trocar logo da loja" : "Selecionar logo da loja"}
        accessibilityHint={disabled ? "Precisa de conexão" : undefined}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => void selectLogo()}
        className={`${sizeClassName} items-center justify-center overflow-hidden border-2`}
        android_ripple={{ color: colors.selectedSurface }}
        style={{ backgroundColor: colors.surface, borderColor: colors.primaryText }}
      >
        {logoContent}
      </Pressable>
      <Text className="mt-2 text-center text-sm" style={{ color: colors.muted }}>
        {disabled
          ? "Precisa de conexão para trocar a logo"
          : "Toque para escolher, mover, ampliar e recortar"}
      </Text>
      {uri ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Remover logo selecionada"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={() => onChange(undefined)}
          className="mt-1 min-h-[44px] justify-center px-3"
        >
          <Text className="text-base font-semibold" style={{ color: colors.danger }}>
            Remover logo
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
