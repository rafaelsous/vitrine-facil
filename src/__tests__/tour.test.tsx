import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react-native";
import { Pressable, Text, View } from "react-native";

import {
  TourTarget,
  isTourTargetFullyVisible,
  tourHighlightRect,
  useScreenTour,
  type TourNavigation,
} from "../components/TourOverlay";
import {
  TOUR_SCREENS,
  TOUR_STEPS,
  initializeTourForNewAccount,
  loadTourReplayScreen,
  loadTourState,
  nextTourScreen,
  resetTour,
  tourStorageKey,
  type TourScreen,
} from "../lib/tour";

const storage = AsyncStorage as unknown as { __store: Map<string, string> };

function Probe({
  blocked = false,
  screen: tourScreen = "inicio",
  navigation,
  onBeforeShow,
}: Readonly<{
  blocked?: boolean;
  screen?: TourScreen;
  navigation?: TourNavigation;
  onBeforeShow?: () => void;
}>) {
  const tour = useScreenTour(tourScreen, { blocked, navigation, onBeforeShow });
  return (
    <View>
      <TourTarget tour={tour} step={0}>
        <Text>Saldo do mês</Text>
      </TourTarget>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Rever o tour das telas"
        onPress={() => void tour.restart()}
      >
        <Text>Rever</Text>
      </Pressable>
      {tour.element}
    </View>
  );
}

async function advanceTourDelay() {
  await act(async () => {
    jest.advanceTimersByTime(700);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  storage.__store.clear();
  (globalThis as { __mockApp?: Record<string, unknown> }).__mockApp = {
    currentUser: { id: "u1", name: "Ana", email: "ana@exemplo.com" },
  };
});

afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
  (globalThis as { __mockApp?: Record<string, unknown> }).__mockApp = {};
});

describe("conteúdo e persistência do tour", () => {
  it("máx. 4 passos por tela, sem 'fiado' visível", () => {
    for (const tourScreen of TOUR_SCREENS) {
      expect(TOUR_STEPS[tourScreen].length).toBeLessThanOrEqual(4);
      expect(TOUR_STEPS[tourScreen].length).toBeGreaterThanOrEqual(3);
      for (const step of TOUR_STEPS[tourScreen]) {
        expect(`${step.title} ${step.text}`.toLowerCase()).not.toContain("fiado");
      }
    }
  });

  it("ordem da revisão é a ordem das abas, terminando na Conta", () => {
    expect(TOUR_SCREENS.map((tourScreen) => nextTourScreen(tourScreen))).toEqual([
      "produtos",
      "vendas",
      "clientes",
      "financeiro",
      "conta",
      null,
    ]);
  });

  it("conta nova nasce não vista; rever limpa as marcas", async () => {
    await initializeTourForNewAccount("u1");
    expect(await loadTourState("u1")).toEqual({});
    storage.__store.set(tourStorageKey("u1"), JSON.stringify({ inicio: "vista" }));
    await resetTour("u1");
    expect(await loadTourState("u1")).toEqual({});
    expect(await loadTourState("outro")).toBeNull();
  });
});

describe("destaque do tour", () => {
  it("no Android soma a barra de status ao y medido; no iOS não mexe", () => {
    const rect = { x: 20, y: 100, width: 300, height: 80 };
    // measureInWindow sem a barra + Modal translúcido com a barra:
    // sem somar, o anel nasce deslocado para cima (prints do Rafael).
    expect(tourHighlightRect(rect, "android", 24)).toEqual({ ...rect, y: 124 });
    expect(tourHighlightRect(rect, "android", undefined)).toEqual(rect);
    expect(tourHighlightRect(rect, "ios", 24)).toEqual(rect);
  });

  it("alvo parcialmente fora da tela não ganha anel cortado", () => {
    // Home rolada: card de saldo cortado no topo (print do Rafael).
    expect(isTourTargetFullyVisible({ x: 20, y: -60, width: 300, height: 120 }, 800)).toBe(false);
    expect(isTourTargetFullyVisible({ x: 20, y: 720, width: 300, height: 120 }, 800)).toBe(false);
    expect(isTourTargetFullyVisible({ x: 20, y: 100, width: 300, height: 120 }, 800)).toBe(true);
    expect(isTourTargetFullyVisible({ x: 20, y: 100, width: 0, height: 120 }, 800)).toBe(false);
  });
});

describe("tour na tela", () => {
  it("conta nova vê na primeira visita, avança e conclui como vista", async () => {
    await initializeTourForNewAccount("u1");
    await render(<Probe />);
    await advanceTourDelay();
    expect(screen.getByText("Seu mês num olhar")).toBeTruthy();
    expect(screen.getByText("Dica 1 de 4")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText(/Próximo passo/));
    expect(screen.getByText("Esconda os valores")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/Próximo passo/));
    await fireEvent.press(screen.getByLabelText(/Próximo passo/));
    expect(screen.getByText("Dinheiro parado em estoque")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/Entendi/));

    expect(screen.queryByText("Dinheiro parado em estoque")).toBeNull();
    expect(await loadTourState("u1")).toEqual({ inicio: "vista" });

    // Regressão: Entendi não reabre o tour uma segunda vez.
    await advanceTourDelay();
    await advanceTourDelay();
    expect(screen.queryByText("Seu mês num olhar")).toBeNull();
  });

  it("pular não reabre o tour uma segunda vez", async () => {
    await initializeTourForNewAccount("u1");
    await render(<Probe />);
    await advanceTourDelay();
    await fireEvent.press(screen.getByLabelText("Pular dicas desta tela"));
    expect(screen.queryByText("Seu mês num olhar")).toBeNull();

    await advanceTourDelay();
    await advanceTourDelay();
    expect(screen.queryByText("Seu mês num olhar")).toBeNull();
    expect(await loadTourState("u1")).toEqual({ inicio: "pulada" });
  });

  it("pular marca só a tela; pular tudo marca todas", async () => {
    await initializeTourForNewAccount("u1");
    await render(<Probe />);
    await advanceTourDelay();
    await fireEvent.press(screen.getByLabelText("Pular dicas desta tela"));
    expect(await loadTourState("u1")).toEqual({ inicio: "pulada" });

    await resetTour("u1");
    await fireEvent.press(screen.getByLabelText("Rever o tour das telas"));
    expect(screen.getByText("Seu mês num olhar")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Pular todas as dicas de todas as telas"));
    const state = await loadTourState("u1");
    expect(Object.values(state ?? {})).toEqual(TOUR_SCREENS.map(() => "pulada"));
  });

  it("rever a partir da Conta vai para o Início, sem abrir sobre a Conta", async () => {
    const navigate = jest.fn();
    const navigation: TourNavigation = {
      addListener: () => () => undefined,
      navigate,
    };
    storage.__store.set(
      tourStorageKey("u1"),
      JSON.stringify(Object.fromEntries(TOUR_SCREENS.map((tourScreen) => [tourScreen, "vista"]))),
    );
    await render(<Probe screen="conta" navigation={navigation} />);
    await advanceTourDelay();
    await fireEvent.press(screen.getByLabelText("Rever o tour das telas"));

    expect(navigate).toHaveBeenCalledWith("Início");
    expect(screen.queryByText("Mais de uma loja")).toBeNull();
    expect(await loadTourState("u1")).toEqual({});
    expect(await loadTourReplayScreen("u1")).toBe("inicio");
  });

  it("na revisão, concluir ou pular uma tela abre a próxima aba", async () => {
    const navigate = jest.fn();
    const navigation: TourNavigation = {
      addListener: () => () => undefined,
      navigate,
    };
    await initializeTourForNewAccount("u1");
    const view = await render(<Probe navigation={navigation} />);
    await advanceTourDelay();
    await fireEvent.press(screen.getByLabelText("Rever o tour das telas"));
    expect(screen.getByText("Seu mês num olhar")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("Pular dicas desta tela"));
    expect(navigate).toHaveBeenCalledWith("Produtos");
    expect(await loadTourReplayScreen("u1")).toBe("produtos");

    await view.rerender(<Probe screen="produtos" navigation={navigation} />);
    await advanceTourDelay();
    expect(screen.getByText("Cadastre com tamanhos e fotos")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/Próximo passo/));
    await fireEvent.press(screen.getByLabelText(/Próximo passo/));
    await fireEvent.press(screen.getByLabelText(/Próximo passo/));
    await fireEvent.press(screen.getByLabelText(/Entendi/));
    expect(navigate).toHaveBeenLastCalledWith("Vendas");
    expect(await loadTourReplayScreen("u1")).toBe("vendas");
  });

  it("conta existente sem registro é marcada vista em silêncio, sem tour", async () => {
    await render(<Probe />);
    await advanceTourDelay();
    expect(screen.queryByText("Seu mês num olhar")).toBeNull();
    const state = await loadTourState("u1");
    expect(Object.values(state ?? {})).toEqual(TOUR_SCREENS.map(() => "vista"));
  });

  it("bloqueado (formulário/modal) não mostra; liberou, mostra", async () => {
    await initializeTourForNewAccount("u1");
    const view = await render(<Probe blocked />);
    await advanceTourDelay();
    expect(screen.queryByText("Seu mês num olhar")).toBeNull();

    await view.rerender(<Probe />);
    await advanceTourDelay();
    expect(screen.getByText("Seu mês num olhar")).toBeTruthy();
  });

  it("preparação (rolar ao topo) roda antes de abrir e espera assentar", async () => {
    const onBeforeShow = jest.fn();
    await initializeTourForNewAccount("u1");
    await render(<Probe onBeforeShow={onBeforeShow} />);
    await advanceTourDelay();
    // Preparou, mas ainda não abriu: espera a rolagem terminar.
    expect(onBeforeShow).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Seu mês num olhar")).toBeNull();

    await advanceTourDelay();
    expect(screen.getByText("Seu mês num olhar")).toBeTruthy();
  });
});
