import { useEffect, useRef } from "react";
import { Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import { Search } from "lucide-react-native";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";
import { notifyError } from "../lib/toast";

/**
 * Peças do padrão das telas de lista (Produtos, Vendas, Clientes e
 * Financeiro), padronizado em 2026-12-23:
 *
 * - Cabeçalho fixo no topo: título, busca e filtros nunca rolam para
 *   fora da tela — quem rola é só a lista (FlatList), com a paginação
 *   incremental de 20 em 20 ao chegar perto do fim.
 * - Ação primária de criar sempre no mesmo lugar: barra fixa inferior,
 *   no fluxo acima da tab bar (não cobre itens da lista) e alcançável
 *   com o polegar, como Vendas já fazia. No formulário, a mesma barra
 *   vira Salvar/Cancelar.
 * - No cabeçalho só ficam busca/filtros/visualização; criar/editar
 *   nunca mora no topo.
 * - A contagem "Exibindo X de Y" fica no cabeçalho fixo, visível sem
 *   rolar; no fim da lista só resta o botão "Carregar mais".
 * - Formulário aberto não sobrevive à troca de aba: ao perder o foco,
 *   a tela fecha o formulário (useCloseOnBlur) e volta para a lista.
 * - Busca e filtros também não sobrevivem à troca de aba: ao perder
 *   o foco, voltam ao padrão limpo (useResetOnBlur), para a tela
 *   reabrir mostrando tudo, sem filtro esquecido escondendo itens.
 */

/** Navegação mínima para ouvir a perda de foco da aba. */
export type BlurNavigation = {
  addListener: (event: "blur" | "focus", callback: () => void) => () => void;
};

/**
 * Reseta estado do momento (busca, filtros, seleções) quando a tela
 * perde o foco (troca de aba): ao voltar, tudo está no padrão limpo.
 * Modal filho não tira o foco da aba, então abrir/fechar modal dentro
 * da mesma tela não reseta nada. Sem navigation (testes), não faz nada.
 * Formulário em edição não entra aqui: quem fecha formulário é o
 * useCloseOnBlur, na regra que já existia.
 */

/**
 * Fecha o formulário quando a tela perde o foco (troca de aba): ao
 * voltar, a tela aparece na lista, sem formulário aberto pela metade.
 * Modal filho (detalhe, calendário, seletor) não tira o foco da aba,
 * então abrir/fechar modal dentro da mesma tela não fecha o
 * formulário. Sem navigation (testes), não faz nada.
 */
export function useResetOnBlur(navigation: BlurNavigation | undefined, reset: () => void) {
  const resetRef = useRef(reset);
  useEffect(() => {
    resetRef.current = reset;
  });
  useEffect(() => {
    if (!navigation) return undefined;
    return navigation.addListener("blur", () => resetRef.current());
  }, [navigation]);
}

export function useCloseOnBlur(navigation: BlurNavigation | undefined, close: () => void) {
  useResetOnBlur(navigation, close);
}

/** Contagem da paginação no cabeçalho fixo: "Exibindo 20 de 137 produtos". */
export function ListCountLabel({
  visibleCount,
  totalCount,
  itemLabel,
}: Readonly<{ visibleCount: number; totalCount: number; itemLabel: string }>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  if (totalCount === 0) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      className="mb-3 text-sm font-medium"
      style={{ color: colors.muted }}
    >
      Exibindo {visibleCount} de {totalCount} {itemLabel}
      {visibleCount < totalCount ? " · role para carregar mais" : ""}
    </Text>
  );
}

/** Campo de busca padrão das listas, com limpar embutido. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
}: Readonly<{
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  accessibilityLabel: string;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <View
      className="mb-3 min-h-[56px] flex-row items-center rounded-3xl border px-4"
      style={{ backgroundColor: colors.surface, borderColor: colors.inputBorder }}
    >
      <Search color={colors.muted} size={20} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        accessibilityLabel={accessibilityLabel}
        returnKeyType="search"
        autoCorrect={false}
        className="min-h-[56px] flex-1 px-3 py-3 text-base"
        style={{ color: colors.text }}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Limpar busca"
          onPress={() => onChangeText("")}
          className="min-h-[44px] justify-center px-2"
        >
          <Text className="text-base font-semibold" style={{ color: colors.primaryText }}>
            Limpar
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Barra fixa inferior das telas de lista: fica no fluxo (a lista rola
 * no espaço restante, sem item escondido atrás), acima da tab bar.
 * Com o teclado aberto, o redimensionamento da tela (Android
 * adjustResize / iOS KeyboardAvoidingView do Screen) mantém a barra
 * visível logo acima do teclado.
 */
export function BottomActionBar({ children }: Readonly<{ children: React.ReactNode }>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <View
      className="-mx-5 border-t px-5 pb-4 pt-3"
      style={{ backgroundColor: colors.surface, borderColor: colors.border, flexShrink: 0 }}
    >
      {children}
    </View>
  );
}

/** Pull-to-refresh padrão das listas, com erro em português. */
export function useListRefreshControl(errorMessage: string) {
  const { isDark, isOnline, isRefreshing, refreshCurrentStore } = useApp();
  const colors = getThemeColors(isDark);
  const refresh = async () => {
    // Offline o gesto nem dispara (enabled=false abaixo): puxar para
    // atualizar sem conexão só estourava "falha ao carregar dados da
    // loja" — a faixa global já diz que está sem conexão e os dados
    // em cache continuam na tela (2026-12-24).
    if (!isOnline) return;
    try {
      await refreshCurrentStore();
    } catch (error) {
      notifyError(error instanceof Error ? error.message : errorMessage);
    }
  };
  return (
    <RefreshControl
      enabled={isOnline}
      refreshing={isOnline && isRefreshing}
      onRefresh={refresh}
      tintColor={colors.primaryText}
      colors={[colors.primary]}
    />
  );
}
