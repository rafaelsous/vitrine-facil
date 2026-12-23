import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { ChevronDown, ChevronUp } from "lucide-react-native";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";

/**
 * Seção recolhível pelo título (2026-12-23): tocar no título exibe ou
 * oculta as opções, e o padrão é vir OCULTA — seção com muitas opções
 * (exportar dados, filtros) não ocupa a tela de quem só passou por
 * ela. O resumo ao lado do título mantém o estado visível mesmo
 * recolhida (ex.: filtro ativo), para nada ficar escondido em
 * silêncio. Ação primária e tema nunca moram aqui dentro.
 */
export function CollapsibleSection({
  title,
  summary,
  defaultOpen = false,
  compact = false,
  highlighted = false,
  icon,
  children,
}: Readonly<{
  title: string;
  /** Estado resumido ao lado do título, visível recolhida ou não. */
  summary?: string;
  defaultOpen?: boolean;
  /** Título menor, para cabeçalho de lista (ex.: Filtros). */
  compact?: boolean;
  /**
   * Painel tingido com borda da marca e ícone: para seção que precisa
   * se destacar dos cartões de conteúdo ao redor (filtros do
   * Financeiro, que expandidos se confundiam com os cards de
   * entrada/saída — relato de 2026-12-23).
   */
  highlighted?: boolean;
  /** Ícone exibido antes do título, dentro de círculo da marca. */
  icon?: ReactNode;
  children: ReactNode;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  const [open, setOpen] = useState(defaultOpen);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View
      className={highlighted ? "mb-3 rounded-3xl border-2 px-4 py-1" : undefined}
      style={
        highlighted
          ? { backgroundColor: colors.selectedSurface, borderColor: colors.primaryText }
          : undefined
      }
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${open ? "Toque para ocultar as opções." : "Toque para exibir as opções."}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
        android_ripple={{ color: colors.selectedSurface }}
        className={`${compact ? "min-h-[48px] py-1" : "min-h-[52px] py-2"} flex-row items-center gap-2`}
      >
        {icon ? (
          <View
            className="h-9 w-9 items-center justify-center rounded-full"
            style={{ backgroundColor: colors.primary }}
          >
            {icon}
          </View>
        ) : null}
        <Text
          accessibilityRole="header"
          className={compact ? "text-lg font-bold" : "text-xl font-bold"}
          style={{ color: colors.text }}
        >
          {title}
        </Text>
        {summary ? (
          <Text
            numberOfLines={1}
            className="flex-1 text-sm"
            style={{ color: highlighted ? colors.text : colors.muted }}
          >
            {summary}
          </Text>
        ) : (
          <View className="flex-1" />
        )}
        <Chevron color={highlighted ? colors.primaryText : colors.muted} size={24} />
      </Pressable>
      {open ? children : null}
    </View>
  );
}
