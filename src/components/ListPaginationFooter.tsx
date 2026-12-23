import { Pressable, Text, View } from "react-native";

import { getThemeColors } from "../theme";

/**
 * Rodapé das listas paginadas: só o botão "Carregar mais", alternativa
 * ao carregamento por rolagem (útil com leitor de tela ou quando a
 * lista não enche a tela). A contagem "Exibindo X de Y" mora no
 * cabeçalho fixo (ListCountLabel), visível sem rolar até o fim.
 */
export function ListPaginationFooter({
  totalCount,
  hasMore,
  isDark,
  onLoadMore,
  itemLabel = "itens",
}: Readonly<{
  visibleCount: number;
  totalCount: number;
  hasMore: boolean;
  isDark: boolean;
  onLoadMore: () => void;
  itemLabel?: string;
}>) {
  const colors = getThemeColors(isDark);
  if (totalCount === 0 || !hasMore) return null;
  return (
    <View className="items-center pb-2 pt-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Carregar mais ${itemLabel}`}
        onPress={onLoadMore}
        android_ripple={{ color: colors.selectedSurface }}
        className="mt-1 min-h-[44px] justify-center rounded-full px-4"
      >
        <Text className="text-base font-semibold" style={{ color: colors.primaryText }}>
          Carregar mais
        </Text>
      </Pressable>
    </View>
  );
}
