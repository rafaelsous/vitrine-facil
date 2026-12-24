import { Text, View } from "react-native";
import { NavigationContext } from "@react-navigation/native";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react-native";

import { CollapsibleSection } from "../components/CollapsibleSection";
import { ToggleRow } from "../components/ToggleRow";
import { themeColors } from "../theme";

afterEach(async () => {
  await cleanup();
});

type JsonNode = {
  type: string;
  props: Record<string, unknown>;
  children: (JsonNode | string)[] | null;
};

/** Acha um nó da árvore renderizada pelo estilo (ex.: painel tingido). */
function findByStyle(node: JsonNode | string | null, match: Record<string, unknown>): JsonNode {
  if (!node || typeof node === "string") throw new Error("nó não encontrado");
  const style = node.props.style as Record<string, unknown> | undefined;
  if (style && Object.entries(match).every(([key, value]) => style[key] === value)) return node;
  for (const child of node.children ?? []) {
    try {
      return findByStyle(child, match);
    } catch {
      // continua procurando nos irmãos
    }
  }
  throw new Error("nó não encontrado");
}

/** Navegação falsa que captura blur/focus como a troca de aba faz. */
function fakeNavigation() {
  const listeners: Record<"blur" | "focus", (() => void)[]> = { blur: [], focus: [] };
  const unsubscribe = jest.fn();
  const navigation = {
    addListener: (event: "blur" | "focus", callback: () => void) => {
      listeners[event].push(callback);
      return unsubscribe;
    },
  };
  return {
    navigation: navigation as never,
    unsubscribe,
    blur: async () => act(async () => listeners.blur.forEach((callback) => callback())),
    focus: async () => act(async () => listeners.focus.forEach((callback) => callback())),
  };
}

describe("CollapsibleSection", () => {
  it("vem recolhida: resumo visível, conteúdo oculto, toque abre e fecha", async () => {
    await render(
      <CollapsibleSection title="Filtros" summary="Saídas · este mês">
        <Text>Opção secreta</Text>
      </CollapsibleSection>,
    );
    const header = screen.getByLabelText("Filtros. Toque para exibir as opções.");
    expect(header.props.accessibilityState.expanded).toBe(false);
    expect(screen.getByText("Saídas · este mês")).toBeTruthy();
    expect(screen.queryByText("Opção secreta")).toBeNull();

    await fireEvent.press(header);
    expect(screen.getByText("Opção secreta")).toBeTruthy();
    // Resumo continua visível aberta (estado nunca some).
    expect(screen.getByText("Saídas · este mês")).toBeTruthy();
    const openHeader = screen.getByLabelText("Filtros. Toque para ocultar as opções.");
    expect(openHeader.props.accessibilityState.expanded).toBe(true);

    await fireEvent.press(openHeader);
    expect(screen.queryByText("Opção secreta")).toBeNull();
    expect(screen.getByLabelText("Filtros. Toque para exibir as opções.")).toBeTruthy();
  });

  it("defaultOpen abre de início e sem resumo o título ocupa a linha", async () => {
    await render(
      <CollapsibleSection title="Exportar dados" defaultOpen>
        <Text>Botão CSV</Text>
      </CollapsibleSection>,
    );
    expect(screen.getByText("Botão CSV")).toBeTruthy();
    expect(
      screen.getByLabelText("Exportar dados. Toque para ocultar as opções.").props
        .accessibilityState.expanded,
    ).toBe(true);
    expect(screen.getByText("Exportar dados").props.className).toContain("text-xl");
  });

  it("compact usa título e altura menores (cabeçalho de lista)", async () => {
    await render(
      <CollapsibleSection title="Filtros" compact>
        <Text>Opções</Text>
      </CollapsibleSection>,
    );
    expect(screen.getByText("Filtros").props.className).toContain("text-lg");
    expect(
      screen.getByLabelText("Filtros. Toque para exibir as opções.").props.className,
    ).toContain("min-h-[48px]");
  });

  it("highlighted tinge o painel, mostra ícone e resumo em cor de texto", async () => {
    const view = await render(
      <CollapsibleSection
        title="Filtros"
        summary="2 filtros ativos"
        highlighted
        icon={<View testID="icone-filtro" />}
      >
        <Text>Opções</Text>
      </CollapsibleSection>,
    );
    expect(screen.getByTestId("icone-filtro")).toBeTruthy();
    const panel = findByStyle(view.toJSON() as JsonNode, {
      backgroundColor: themeColors.light.selectedSurface,
      borderColor: themeColors.light.primaryText,
    });
    expect(panel.props.className).toContain("rounded-3xl");
    expect(screen.getByText("2 filtros ativos").props.style.color).toBe(themeColors.light.text);
  });

  it("sem highlighted, resumo usa cor secundária e não há painel tingido", async () => {
    const view = await render(
      <CollapsibleSection title="Catálogo por link" summary="Desligado">
        <Text>Configuração</Text>
      </CollapsibleSection>,
    );
    expect(screen.getByText("Desligado").props.style.color).toBe(themeColors.light.muted);
    expect(() =>
      findByStyle(view.toJSON() as JsonNode, {
        backgroundColor: themeColors.light.selectedSurface,
      }),
    ).toThrow();
  });

  it("sair da tela fecha a seção e voltar continua fechada", async () => {
    const nav = fakeNavigation();
    const onOpenChange = jest.fn();
    await render(
      <NavigationContext.Provider value={nav.navigation}>
        <CollapsibleSection title="Exportar dados da loja" onOpenChange={onOpenChange}>
          <Text>Arquivos</Text>
        </CollapsibleSection>
      </NavigationContext.Provider>,
    );

    await fireEvent.press(
      screen.getByLabelText("Exportar dados da loja. Toque para exibir as opções."),
    );
    expect(screen.getByText("Arquivos")).toBeTruthy();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    await nav.blur();
    expect(screen.queryByText("Arquivos")).toBeNull();
    expect(
      screen.getByLabelText("Exportar dados da loja. Toque para exibir as opções.").props
        .accessibilityState.expanded,
    ).toBe(false);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);

    // Voltar não reabre nem avisa fechamento de novo.
    await nav.focus();
    expect(screen.queryByText("Arquivos")).toBeNull();
    expect(onOpenChange).toHaveBeenCalledTimes(2);

    // E continua abrindo normalmente pelo título.
    await fireEvent.press(
      screen.getByLabelText("Exportar dados da loja. Toque para exibir as opções."),
    );
    expect(screen.getByText("Arquivos")).toBeTruthy();
  });

  it("fecha todas as seções abertas da tela no mesmo blur", async () => {
    const nav = fakeNavigation();
    await render(
      <NavigationContext.Provider value={nav.navigation}>
        <CollapsibleSection title="Catálogo por link">
          <Text>Configuração do catálogo</Text>
        </CollapsibleSection>
        <CollapsibleSection title="Filtros">
          <Text>Opções de filtro</Text>
        </CollapsibleSection>
      </NavigationContext.Provider>,
    );
    await fireEvent.press(screen.getByLabelText("Catálogo por link. Toque para exibir as opções."));
    await fireEvent.press(screen.getByLabelText("Filtros. Toque para exibir as opções."));
    expect(screen.getByText("Configuração do catálogo")).toBeTruthy();
    expect(screen.getByText("Opções de filtro")).toBeTruthy();

    await nav.blur();
    await nav.focus();
    expect(screen.queryByText("Configuração do catálogo")).toBeNull();
    expect(screen.queryByText("Opções de filtro")).toBeNull();
  });

  it("defaultOpen só fecha depois de sair, não no foco inicial", async () => {
    const nav = fakeNavigation();
    await render(
      <NavigationContext.Provider value={nav.navigation}>
        <CollapsibleSection title="Exportar dados" defaultOpen>
          <Text>Botão CSV</Text>
        </CollapsibleSection>
      </NavigationContext.Provider>,
    );
    await nav.focus();
    expect(screen.getByText("Botão CSV")).toBeTruthy();

    await nav.blur();
    await nav.focus();
    expect(screen.queryByText("Botão CSV")).toBeNull();
  });
});

describe("ToggleRow", () => {
  it("desligado anuncia checked=false e ligar chama onValueChange(true)", async () => {
    const onValueChange = jest.fn();
    await render(
      <ToggleRow
        label="Mostrar no catálogo"
        detail="Quem tem o link vê este produto."
        value={false}
        onValueChange={onValueChange}
      />,
    );
    expect(screen.getByText("Mostrar no catálogo")).toBeTruthy();
    expect(screen.getByText("Quem tem o link vê este produto.")).toBeTruthy();
    const toggle = screen.getByLabelText("Mostrar no catálogo");
    expect(toggle.props.value).toBe(false);
    expect(toggle.props.accessibilityState.checked).toBe(false);
    await fireEvent(toggle, "valueChange", true);
    expect(onValueChange).toHaveBeenCalledWith(true);
  });

  it("ligado anuncia checked=true e desligar chama onValueChange(false)", async () => {
    const onValueChange = jest.fn();
    await render(<ToggleRow label="Catálogo ligado" value onValueChange={onValueChange} />);
    const toggle = screen.getByLabelText("Catálogo ligado");
    expect(toggle.props.value).toBe(true);
    expect(toggle.props.accessibilityState.checked).toBe(true);
    await fireEvent(toggle, "valueChange", false);
    expect(onValueChange).toHaveBeenCalledWith(false);
  });

  it("accessibilityLabel próprio substitui o rótulo no interruptor", async () => {
    await render(
      <ToggleRow
        label="Catálogo ligado"
        value={false}
        onValueChange={jest.fn()}
        accessibilityLabel="Ligar ou desligar o catálogo por link"
      />,
    );
    expect(screen.getByLabelText("Ligar ou desligar o catálogo por link")).toBeTruthy();
    // O rótulo visível continua sendo o label.
    expect(screen.getByText("Catálogo ligado")).toBeTruthy();
  });
});
