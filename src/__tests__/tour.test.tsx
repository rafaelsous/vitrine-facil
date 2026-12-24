import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react-native";
import { Pressable, Text, View } from "react-native";

import { TourTarget, useScreenTour } from "../components/TourOverlay";
import {
  TOUR_SCREENS,
  TOUR_STEPS,
  initializeTourForNewAccount,
  loadTourState,
  resetTour,
  tourStorageKey,
} from "../lib/tour";

const storage = AsyncStorage as unknown as { __store: Map<string, string> };

function Probe({ blocked = false }: Readonly<{ blocked?: boolean }>) {
  const tour = useScreenTour("inicio", { blocked });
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

  it("conta nova nasce não vista; rever limpa as marcas", async () => {
    await initializeTourForNewAccount("u1");
    expect(await loadTourState("u1")).toEqual({});
    storage.__store.set(tourStorageKey("u1"), JSON.stringify({ inicio: "vista" }));
    await resetTour("u1");
    expect(await loadTourState("u1")).toEqual({});
    expect(await loadTourState("outro")).toBeNull();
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
});
