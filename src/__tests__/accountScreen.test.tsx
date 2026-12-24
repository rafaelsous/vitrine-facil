import { cleanup, fireEvent, render, screen } from "@testing-library/react-native";

import { AccountScreen } from "../screens/AccountScreen";

const mockSetThemePreference = jest.fn();
const mockShareCsvFile = jest.fn(async (_fileName: string, _content: string) => undefined);
const mockShareCsvBundle = jest.fn(
  async (_fileName: string, _files: { name: string; content: string }[]) => undefined,
);
let mockThemePreference: "system" | "light" | "dark" = "system";

jest.mock("../store/AppStore", () => ({
  useApp: () => ({
    currentUser: { id: "u1", name: "Rafael", email: "rafael@exemplo.com" },
    currentStore: {
      id: "s1",
      userId: "u1",
      name: "Ana Modas",
      slug: null,
      catalogEnabled: false,
      catalogWhatsapp: null,
      catalogStockDisplay: "low",
      catalogAvailable: true,
    },
    stores: [{ id: "s1", userId: "u1", name: "Ana Modas" }],
    products: [
      {
        id: "p1",
        name: "Vestido",
        category: "Roupas",
        price: 100,
        cost: 50,
        stock: 3,
        lowStockAt: 1,
        variants: [],
        photos: [],
        visibleInCatalog: true,
      },
    ],
    sales: [],
    entries: [
      { id: "e1", type: "income", description: "Venda", amount: 100, date: "2026-12-24" },
      { id: "e2", type: "expense", description: "Frete", amount: 20, date: "2026-12-24" },
    ],
    customers: [],
    addStore: jest.fn(),
    updateStoreName: jest.fn(),
    updateStoreLogo: jest.fn(async () => undefined),
    updateCatalogSettings: jest.fn(async () => undefined),
    switchStore: jest.fn(),
    logout: jest.fn(async () => undefined),
    isDark: mockThemePreference === "dark",
    themePreference: mockThemePreference,
    setThemePreference: mockSetThemePreference,
  }),
}));

jest.mock("../lib/shareExport", () => ({
  shareCsvFile: (fileName: string, content: string) => mockShareCsvFile(fileName, content),
  shareCsvBundle: (fileName: string, files: { name: string; content: string }[]) =>
    mockShareCsvBundle(fileName, files),
}));

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
  mockThemePreference = "system";
});

describe("aba Conta reorganizada", () => {
  it("mostra as seções Conta, Aparência, Lojas e Exportar", async () => {
    await render(<AccountScreen />);
    expect(screen.getByText("Conta")).toBeTruthy();
    expect(screen.getByText("Aparência")).toBeTruthy();
    expect(screen.getByText("Lojas vinculadas")).toBeTruthy();
    expect(screen.getByText("Catálogo por link")).toBeTruthy();
    expect(screen.getByText("Desligado")).toBeTruthy();
    expect(screen.getByText("Exportar dados da loja")).toBeTruthy();
    expect(screen.getByLabelText("Sair deste usuário")).toBeTruthy();
  });

  it("botão único de tema anuncia estado atual e próximo, e alterna", async () => {
    await render(<AccountScreen />);
    const button = screen.getByLabelText("Tema atual: Automático. Toque para mudar para claro.");
    expect(screen.getByText("Tema: Automático")).toBeTruthy();
    fireEvent.press(button);
    expect(mockSetThemePreference).toHaveBeenCalledWith("light");
  });

  it("no claro, o próximo é escuro", async () => {
    mockThemePreference = "light";
    await render(<AccountScreen />);
    fireEvent.press(screen.getByLabelText("Tema atual: Claro. Toque para mudar para escuro."));
    expect(mockSetThemePreference).toHaveBeenCalledWith("dark");
  });

  it("no escuro, o próximo é automático", async () => {
    mockThemePreference = "dark";
    await render(<AccountScreen />);
    fireEvent.press(screen.getByLabelText("Tema atual: Escuro. Toque para mudar para automático."));
    expect(mockSetThemePreference).toHaveBeenCalledWith("system");
  });

  it("exportação vem recolhida e expande pelo título", async () => {
    await render(<AccountScreen />);
    // Padrão oculto: título visível, opções escondidas.
    expect(screen.queryByLabelText("Exportar produtos, 1 registro")).toBeNull();
    await fireEvent.press(
      screen.getByLabelText("Exportar dados da loja. Toque para exibir as opções."),
    );
    expect(screen.getByText(/1 registro/)).toBeTruthy();
    expect(screen.getByText(/2 registros/)).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Exportar produtos, 1 registro"));
    expect(mockShareCsvFile).toHaveBeenCalledTimes(1);
    expect(mockShareCsvFile.mock.calls[0][0]).toContain("produtos");
  });

  it("seleciona tipos e exporta vários ou todos num ZIP", async () => {
    await render(<AccountScreen />);
    await fireEvent.press(
      screen.getByLabelText("Exportar dados da loja. Toque para exibir as opções."),
    );
    // Começa com os quatro selecionados; desmarca clientes e financeiro.
    expect(screen.getByText("4 tipos selecionados para o ZIP.")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Selecionar clientes para exportar junto"));
    await fireEvent.press(screen.getByLabelText("Selecionar financeiro para exportar junto"));
    expect(screen.getByText("2 tipos selecionados para o ZIP.")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("Exportar 2 tipos selecionados em um arquivo ZIP"));
    expect(mockShareCsvBundle).toHaveBeenCalledTimes(1);
    expect(mockShareCsvBundle.mock.calls[0][0]).toContain("dados");
    expect(mockShareCsvBundle.mock.calls[0][0]).toContain(".zip");
    expect(mockShareCsvBundle.mock.calls[0][1].map((file) => file.name)).toEqual([
      expect.stringContaining("produtos"),
      expect.stringContaining("vendas"),
    ]);
  });

  it("exporta todos os tipos num ZIP", async () => {
    await render(<AccountScreen />);
    await fireEvent.press(
      screen.getByLabelText("Exportar dados da loja. Toque para exibir as opções."),
    );
    await fireEvent.press(screen.getByLabelText("Exportar todos os tipos em um arquivo ZIP"));
    expect(mockShareCsvBundle).toHaveBeenCalledTimes(1);
    expect(mockShareCsvBundle.mock.calls[0][1]).toHaveLength(4);
  });

  it("catálogo vem recolhido e expande pelo título", async () => {
    await render(<AccountScreen />);
    expect(screen.queryByLabelText("Apelido da loja")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Catálogo por link. Toque para exibir as opções."));
    expect(screen.getByLabelText("Apelido da loja").props.value).toBe("ana-modas");
    expect(screen.getByLabelText("Ligar ou desligar o catálogo por link")).toBeTruthy();
  });
});
