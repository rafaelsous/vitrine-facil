import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { NavigationContext } from "@react-navigation/native";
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
 *
 * Regra geral (2026-12-24): seção deixada aberta não sobrevive à
 * troca de tela. Ao perder o foco da aba ela fecha — exportar,
 * catálogo, filtros do Financeiro e qualquer seção futura — e ao
 * voltar aparece fechada, no padrão. Modal filho (calendário,
 * compartilhamento) não tira o foco da aba, então não fecha a
 * seção no meio do uso. Sem contexto de navegação (testes/preview),
 * só abre e fecha pelo título.
 */
function sectionSummary(
  summary: string | undefined,
  highlighted: boolean,
  colors: ReturnType<typeof getThemeColors>,
) {
  if (!summary) return <View className="flex-1" />;
  return (
    <Text
      numberOfLines={1}
      className="flex-1 text-sm"
      style={{ color: highlighted ? colors.text : colors.muted }}
    >
      {summary}
    </Text>
  );
}

function sectionHeaderLabel(title: string, open: boolean, locked: boolean) {
  if (locked) return `${title}. Recurso do plano Pro.`;
  return `${title}. ${open ? "Toque para ocultar as opções." : "Toque para exibir as opções."}`;
}

export function CollapsibleSection({
  title,
  summary,
  defaultOpen = false,
  compact = false,
  highlighted = false,
  icon,
  badge,
  onLockedPress,
  onOpenChange,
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
  /** Selo ao lado do título (ex.: PRO). */
  badge?: ReactNode;
  /** Seção travada (ex.: Pro): toque no título chama isto em vez de abrir. */
  onLockedPress?: () => void;
  /** Avisa abertura/fechamento (ex.: resetar seleção ao fechar). */
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  const navigation = useContext(NavigationContext);
  const [open, setOpen] = useState(defaultOpen);
  const openRef = useRef(open);
  const onOpenChangeRef = useRef(onOpenChange);
  const leftScreenRef = useRef(false);

  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);

  const changeOpen = (next: boolean) => {
    if (openRef.current === next) return;
    openRef.current = next;
    setOpen(next);
    onOpenChangeRef.current?.(next);
  };

  // Fecha ao sair da tela e garante fechada ao voltar. O foco
  // inicial não fecha um defaultOpen: só o retorno depois de um
  // blur conta como "saiu e voltou".
  useEffect(() => {
    if (!navigation) return undefined;
    const closeAfterLeaving = () => {
      if (!openRef.current) return;
      openRef.current = false;
      setOpen(false);
      onOpenChangeRef.current?.(false);
    };
    const offBlur = navigation.addListener("blur", () => {
      leftScreenRef.current = true;
      closeAfterLeaving();
    });
    const offFocus = navigation.addListener("focus", () => {
      if (!leftScreenRef.current) return;
      leftScreenRef.current = false;
      closeAfterLeaving();
    });
    return () => {
      offBlur();
      offFocus();
    };
  }, [navigation]);

  const Chevron = open ? ChevronUp : ChevronDown;
  const headerPress = onLockedPress ?? (() => changeOpen(!openRef.current));
  const summaryNode = sectionSummary(summary, highlighted, colors);
  const chevron = onLockedPress ? null : (
    <Chevron color={highlighted ? colors.primaryText : colors.muted} size={24} />
  );
  const headerLabel = sectionHeaderLabel(title, open, Boolean(onLockedPress));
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
        accessibilityLabel={headerLabel}
        accessibilityHint={onLockedPress ? "Toque para ver o que o plano Pro libera" : undefined}
        accessibilityState={onLockedPress ? undefined : { expanded: open }}
        onPress={headerPress}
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
          className={`${compact ? "text-lg" : "text-xl"} shrink font-bold`}
          style={{ color: colors.text }}
        >
          {title}
        </Text>
        {badge}
        {summaryNode}
        {chevron}
      </Pressable>
      {open && !onLockedPress ? children : null}
    </View>
  );
}
