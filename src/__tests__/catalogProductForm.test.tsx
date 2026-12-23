import { cleanup, fireEvent, render, screen } from "@testing-library/react-native";

import { ProductsScreen } from "../screens/ProductsScreen";

const mockAddProduct = jest.fn(async (_product: unknown) => undefined);
const mockUpdateProduct = jest.fn(async (_id: string, _product: unknown) => undefined);

jest.mock("../store/AppStore", () => ({
  useApp: () => ({
    products: [
      {
        id: "p1",
        name: "Vestido Midi",
        category: "Roupas",
        price: 100,
        cost: 50,
        stock: 5,
        lowStockAt: 3,
        color: null,
        size: null,
        variants: [],
        photos: [],
        visibleInCatalog: false,
      },
    ],
    currentStore: { id: "s1", userId: "u1", name: "Ana Modas", catalogEnabled: true },
    addProduct: mockAddProduct,
    updateProduct: mockUpdateProduct,
    deleteProduct: jest.fn(async () => undefined),
    isDark: false,
    isStoreDataReady: true,
  }),
}));

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
});

describe("interruptor Mostrar no catálogo no produto", () => {
  it("produto novo nasce visível; desligar salva visibleInCatalog=false", async () => {
    await render(<ProductsScreen />);
    await fireEvent.press(screen.getByLabelText("Novo produto"));
    const toggle = screen.getByLabelText("Mostrar produto no catálogo por link");
    expect(toggle.props.accessibilityState.checked).toBe(true);
    await fireEvent(toggle, "valueChange", false);
    await fireEvent.changeText(screen.getByLabelText("Nome do produto"), "Blusa canelada");
    await fireEvent.changeText(screen.getByLabelText("Preço de venda (R$)"), "4990");
    await fireEvent.changeText(screen.getByLabelText("Quantidade em estoque"), "10");
    await fireEvent.press(screen.getByLabelText("Salvar produto"));
    expect(mockAddProduct).toHaveBeenCalledTimes(1);
    expect(mockAddProduct.mock.calls[0][0]).toMatchObject({
      name: "Blusa canelada",
      visibleInCatalog: false,
    });
  });

  it("produto oculto mostra Oculto no detalhe e o interruptor desligado ao editar", async () => {
    await render(<ProductsScreen />);
    await fireEvent.press(screen.getByLabelText("Ver detalhes de Vestido Midi"));
    expect(screen.getByText("Catálogo por link")).toBeTruthy();
    expect(screen.getByText("Oculto")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Editar produto"));
    expect(
      screen.getByLabelText("Mostrar produto no catálogo por link").props.accessibilityState
        .checked,
    ).toBe(false);
  });
});
