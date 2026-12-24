import AsyncStorage from "@react-native-async-storage/async-storage";
import { cleanup, fireEvent, render, screen } from "@testing-library/react-native";

import { HomeScreen } from "../screens/HomeScreen";

const storage = AsyncStorage as unknown as { __store: Map<string, string> };

function setMockApp() {
  (globalThis as { __mockApp?: Record<string, unknown> }).__mockApp = {
    products: [
      {
        id: "p1",
        name: "Vestido",
        category: "Roupas",
        price: 150,
        cost: 80,
        stock: 2,
        lowStockAt: 3,
        variants: [],
        photos: [],
        visibleInCatalog: true,
      },
    ],
    sales: [],
    entries: [
      {
        id: "e1",
        type: "income",
        amount: 500,
        date: new Date().toISOString(),
        description: "Venda",
      },
    ],
    customers: [],
    currentStore: { id: "loja1", userId: "u1", name: "Ana Modas" },
    isStoreDataReady: true,
    storeDataError: null,
    isOnline: true,
    refreshCurrentStore: jest.fn(async () => undefined),
  };
}

afterEach(async () => {
  await cleanup();
  storage.__store.clear();
  (globalThis as { __mockApp?: Record<string, unknown> }).__mockApp = {};
});

describe("ocultar valores monetários da Home", () => {
  it("olho oculta saldo, entradas, investido e potencial, e persiste", async () => {
    setMockApp();
    const navigation = { navigate: jest.fn() } as never;
    await render(<HomeScreen navigation={navigation} route={{} as never} />);
    expect(screen.getAllByText(/R\$\s?500,00/).length).toBeGreaterThanOrEqual(1);

    await fireEvent.press(screen.getByLabelText("Ocultar valores monetários"));

    expect(screen.queryByText(/500,00/)).toBeNull();
    expect(screen.queryByText(/160,00/)).toBeNull();
    expect(screen.queryByText(/300,00/)).toBeNull();
    expect(screen.getAllByText(/R\$ ••••/).length).toBeGreaterThanOrEqual(4);
    expect(screen.getByLabelText("Saldo do mês: valor oculto")).toBeTruthy();
    expect(screen.getByLabelText("Mostrar valores monetários")).toBeTruthy();
    expect(storage.__store.get("vitrine-facil-home-values-hidden")).toBe("1");

    await fireEvent.press(screen.getByLabelText("Mostrar valores monetários"));
    expect(screen.getAllByText(/R\$\s?500,00/).length).toBeGreaterThanOrEqual(1);
    expect(storage.__store.get("vitrine-facil-home-values-hidden")).toBe("0");
  });

  it("preferência salva já abre com valores ocultos", async () => {
    storage.__store.set("vitrine-facil-home-values-hidden", "1");
    setMockApp();
    const navigation = { navigate: jest.fn() } as never;
    await render(<HomeScreen navigation={navigation} route={{} as never} />);
    expect(await screen.findByLabelText("Mostrar valores monetários")).toBeTruthy();
    expect(screen.queryByText(/500,00/)).toBeNull();
  });
});
