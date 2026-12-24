import { useEffect, useState } from "react";
import { RefreshControl, Text } from "react-native";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react-native";

import {
  BottomActionBar,
  ListCountLabel,
  SearchField,
  useCloseOnBlur,
  useResetOnBlur,
  useListRefreshControl,
  type BlurNavigation,
} from "../components/ListScreen";
import { ToastViewport } from "../components/Toast";
import { themeColors } from "../theme";

/**
 * Peças do padrão das telas de lista isoladas (o comportamento nas
 * telas inteiras está em listScreens.test.tsx): busca com limpar,
 * contagem, barra inferior, fechar formulário ao trocar de aba e
 * pull-to-refresh com erro em português.
 */
const mockRefreshCurrentStore = jest.fn(async () => undefined);
const mockAppState = { isDark: false, isOnline: true, isRefreshing: false };

jest.mock("../store/AppStore", () => ({
  useApp: () => ({
    ...mockAppState,
    refreshCurrentStore: mockRefreshCurrentStore,
  }),
}));

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
  mockAppState.isRefreshing = false;
  mockAppState.isOnline = true;
  mockRefreshCurrentStore.mockResolvedValue(undefined);
});

describe("SearchField", () => {
  it("sem texto não mostra Limpar; digitar chama onChangeText", async () => {
    const onChangeText = jest.fn();
    await render(
      <SearchField
        value=""
        onChangeText={onChangeText}
        placeholder="Buscar produto"
        accessibilityLabel="Buscar produtos"
      />,
    );
    const field = screen.getByLabelText("Buscar produtos");
    expect(field.props.placeholder).toBe("Buscar produto");
    expect(screen.queryByLabelText("Limpar busca")).toBeNull();
    await fireEvent.changeText(field, "vestido");
    expect(onChangeText).toHaveBeenCalledWith("vestido");
  });

  it("com texto, Limpar apaga a busca de uma vez", async () => {
    const onChangeText = jest.fn();
    await render(
      <SearchField
        value="vestido"
        onChangeText={onChangeText}
        placeholder="Buscar produto"
        accessibilityLabel="Buscar produtos"
      />,
    );
    await fireEvent.press(screen.getByLabelText("Limpar busca"));
    expect(onChangeText).toHaveBeenCalledWith("");
  });
});

describe("ListCountLabel", () => {
  it("lista vazia não mostra contagem", async () => {
    await render(<ListCountLabel visibleCount={0} totalCount={0} itemLabel="produtos" />);
    expect(screen.queryByText(/Exibindo/)).toBeNull();
  });

  it("paginação parcial avisa que rolar carrega mais", async () => {
    await render(<ListCountLabel visibleCount={20} totalCount={25} itemLabel="produtos" />);
    expect(screen.getByText(/Exibindo 20 de 25 produtos · role para carregar mais/)).toBeTruthy();
  });

  it("tudo exibido não promete mais itens", async () => {
    await render(<ListCountLabel visibleCount={25} totalCount={25} itemLabel="clientes" />);
    expect(screen.getByText(/Exibindo 25 de 25 clientes$/)).toBeTruthy();
    expect(screen.queryByText(/role para carregar mais/)).toBeNull();
  });
});

describe("BottomActionBar", () => {
  it("renderiza a ação sobre superfície com borda superior, sem encolher", async () => {
    const view = await render(
      <BottomActionBar>
        <Text>Novo produto</Text>
      </BottomActionBar>,
    );
    expect(screen.getByText("Novo produto")).toBeTruthy();
    const json = view.toJSON() as unknown as {
      props: { style: Record<string, unknown>; className: string };
    };
    expect(json.props.style).toMatchObject({
      backgroundColor: themeColors.light.surface,
      borderColor: themeColors.light.border,
      flexShrink: 0,
    });
    expect(json.props.className).toContain("border-t");
  });
});

function CloseOnBlurProbe({
  navigation,
  close,
}: Readonly<{ navigation?: BlurNavigation; close: () => void }>) {
  useCloseOnBlur(navigation, close);
  return <Text>formulário</Text>;
}

describe("useCloseOnBlur", () => {
  it("blur fecha com o close mais recente e desmontar cancela a escuta", async () => {
    let blur: (() => void) | undefined;
    const unsubscribe = jest.fn();
    const navigation: BlurNavigation = {
      addListener: (event, callback) => {
        expect(event).toBe("blur");
        blur = callback;
        return unsubscribe;
      },
    };
    const closeAntigo = jest.fn();
    const closeNovo = jest.fn();
    const view = await render(<CloseOnBlurProbe navigation={navigation} close={closeAntigo} />);
    await view.rerender(<CloseOnBlurProbe navigation={navigation} close={closeNovo} />);
    await act(async () => blur?.());
    expect(closeNovo).toHaveBeenCalledTimes(1);
    expect(closeAntigo).not.toHaveBeenCalled();
    await view.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("sem navigation (testes/preview) não faz nada e não quebra", async () => {
    const close = jest.fn();
    await render(<CloseOnBlurProbe close={close} />);
    expect(screen.getByText("formulário")).toBeTruthy();
    expect(close).not.toHaveBeenCalled();
  });
});

function FilterProbe({ navigation }: Readonly<{ navigation: BlurNavigation }>) {
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState("all");
  useResetOnBlur(navigation, () => {
    setQuery("");
    setChip("all");
  });
  return (
    <>
      <Text>{`busca:${query || "limpa"} filtro:${chip}`}</Text>
      <Text
        onPress={() => {
          setQuery("vestido");
          setChip("low");
        }}
      >
        filtrar
      </Text>
    </>
  );
}

describe("useResetOnBlur", () => {
  it("blur reseta busca e filtro; focus sozinho não reseta nem reabre filtro", async () => {
    const listeners: Record<"blur" | "focus", (() => void)[]> = { blur: [], focus: [] };
    const navigation: BlurNavigation = {
      addListener: (event, callback) => {
        listeners[event].push(callback);
        return () => undefined;
      },
    };
    await render(<FilterProbe navigation={navigation} />);
    await fireEvent.press(screen.getByText("filtrar"));
    expect(screen.getByText("busca:vestido filtro:low")).toBeTruthy();
    // Voltar para a tela (focus) sem ter saído não mexe no filtro.
    await act(async () => listeners.focus.forEach((callback) => callback()));
    expect(screen.getByText("busca:vestido filtro:low")).toBeTruthy();
    // Sair da aba reseta; voltar encontra o padrão limpo.
    await act(async () => listeners.blur.forEach((callback) => callback()));
    await act(async () => listeners.focus.forEach((callback) => callback()));
    expect(screen.getByText("busca:limpa filtro:all")).toBeTruthy();
  });
});

type CapturedControl = React.ReactElement<{
  enabled: boolean;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  tintColor: string;
  colors: string[];
}>;

function RefreshProbe({ onCapture }: Readonly<{ onCapture: (control: CapturedControl) => void }>) {
  // O host do RefreshControl não expõe onRefresh/refreshing nos
  // testes; captura o elemento que o hook devolveu.
  const control = useListRefreshControl("Não foi possível atualizar a lista.");
  useEffect(() => {
    onCapture(control);
  });
  return (
    <>
      {control}
      <ToastViewport isDark={false} />
    </>
  );
}

async function renderRefreshProbe(): Promise<CapturedControl> {
  let captured: CapturedControl | undefined;
  await render(
    <RefreshProbe
      onCapture={(control) => {
        captured = control;
      }}
    />,
  );
  if (!captured) throw new Error("RefreshControl não capturado");
  return captured;
}

describe("useListRefreshControl", () => {
  it("puxar atualiza a loja e reflete o estado de atualização", async () => {
    mockAppState.isRefreshing = true;
    const control = await renderRefreshProbe();
    expect(control.type).toBe(RefreshControl);
    expect(control.props.refreshing).toBe(true);
    expect(control.props.tintColor).toBe(themeColors.light.primaryText);
    expect(control.props.colors).toEqual([themeColors.light.primary]);
    await act(async () => control.props.onRefresh());
    expect(mockRefreshCurrentStore).toHaveBeenCalledTimes(1);
  });

  it("falha com mensagem mostra o motivo em português no toast", async () => {
    mockRefreshCurrentStore.mockRejectedValueOnce(new Error("Sem conexão com a internet."));
    const control = await renderRefreshProbe();
    expect(control.type).toBe(RefreshControl);
    await act(async () => control.props.onRefresh());
    expect(screen.getByLabelText("Erro: Sem conexão com a internet.")).toBeTruthy();
  });

  it("falha sem mensagem usa o texto reserva da tela", async () => {
    mockRefreshCurrentStore.mockRejectedValueOnce("falha qualquer");
    const control = await renderRefreshProbe();
    expect(control.type).toBe(RefreshControl);
    await act(async () => control.props.onRefresh());
    expect(screen.getByLabelText("Erro: Não foi possível atualizar a lista.")).toBeTruthy();
  });

  it("offline o gesto fica desligado: sem disparo, sem spinner e sem erro", async () => {
    mockAppState.isOnline = false;
    mockAppState.isRefreshing = true;
    const control = await renderRefreshProbe();
    expect(control.props.enabled).toBe(false);
    expect(control.props.refreshing).toBe(false);
    await act(async () => control.props.onRefresh());
    expect(mockRefreshCurrentStore).not.toHaveBeenCalled();
  });
});
