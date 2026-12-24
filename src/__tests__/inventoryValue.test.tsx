import { cleanup, render, screen } from "@testing-library/react-native";

import { HomeScreen } from "../screens/HomeScreen";
import { ProductsScreen } from "../screens/ProductsScreen";

/**
 * Total investido em mercadorias (pedido da esposa do Rafael):
 * card no Início e resumo no cabeçalho fixo de Produtos.
 * Vestido: custo 80 × (P5+M7) = 960 investidos, potencial 150×12.
 * Bolsa sem custo: fora do investido, entra no potencial.
 */

const products = [
  {
    id: "p1",
    name: "Vestido Midi",
    category: "Roupas",
    price: 150,
    cost: 80,
    stock: 12,
    lowStockAt: 3,
    color: null,
    size: null,
    variants: [
      { id: "v1", label: "P", stock: 5 },
      { id: "v2", label: "M", stock: 7 },
    ],
    photos: [],
    visibleInCatalog: true,
  },
  {
    id: "p2",
    name: "Bolsa",
    category: "Bolsas",
    price: 100,
    cost: 0,
    stock: 2,
    lowStockAt: 3,
    color: null,
    size: null,
    variants: [],
    photos: [],
    visibleInCatalog: true,
  },
];

function setMockApp() {
  (globalThis as { __mockApp?: Record<string, unknown> }).__mockApp = {
    products,
    sales: [],
    entries: [],
    customers: [],
    currentStore: { id: "loja1", userId: "u1", name: "Ana Modas" },
    isStoreDataReady: true,
    storeDataError: null,
    refreshCurrentStore: jest.fn(async () => undefined),
  };
}

afterEach(async () => {
  await cleanup();
  (globalThis as { __mockApp?: Record<string, unknown> }).__mockApp = {};
});

describe("investido em mercadorias", () => {
  it("Início mostra card com investido, potencial e aviso de sem custo", async () => {
    setMockApp();
    const navigation = { navigate: jest.fn() } as never;
    await render(<HomeScreen navigation={navigation} route={{} as never} />);
    expect(screen.getByText("Investido em mercadorias")).toBeTruthy();
    // Valor principal com o mesmo destaque dos outros cards da Home.
    const invested = screen.getByText(/R\$\s?960,00/);
    expect(invested.props.className).toContain("text-3xl");
    expect(invested.props.className).toContain("font-bold");
    // Cores diferentes para diferenciar: investido no violeta da marca,
    // potencial no verde de entrada (tokens do tema claro no mock).
    expect(invested.props.style.color).toBe("#5B21B6");
    const potential = screen.getByText(/R\$\s?2\.000,00/);
    expect(potential.props.style.color).toBe("#065F46");
    expect(potential.props.className).toContain("font-bold");
    expect(screen.getByText(/Potencial de venda:/)).toBeTruthy();
    expect(screen.getByText(/1 produto sem custo informado não entra/)).toBeTruthy();
    expect(
      screen.getByLabelText(/Investido em mercadorias: R\$\s?960,00 em 14 itens/),
    ).toBeTruthy();
  });

  it("Produtos mostra resumo no cabeçalho fixo", async () => {
    setMockApp();
    await render(<ProductsScreen />);
    expect(screen.getByText(/Investido em mercadorias:/)).toBeTruthy();
    expect(screen.getByText(/R\$\s?960,00/)).toBeTruthy();
    expect(screen.getByText(/Potencial de venda:/)).toBeTruthy();
    expect(screen.getByText(/R\$\s?2\.000,00/)).toBeTruthy();
  });
});
