import { cleanup, fireEvent, render, screen } from "@testing-library/react-native";

import { AccountScreen } from "../screens/AccountScreen";

const mockSetThemePreference = jest.fn();
const mockShareCsvFile = jest.fn(async (_fileName: string, _content: string) => undefined);
let mockThemePreference: "system" | "light" | "dark" = "system";

jest.mock("../store/AppStore", () => ({
  useApp: () => ({
    currentUser: { id: "u1", name: "Rafael", email: "rafael@exemplo.com" },
    currentStore: { id: "s1", userId: "u1", name: "Ana Modas" },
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
      },
    ],
    sales: [],
    entries: [{ id: "e1" }, { id: "e2" }],
    customers: [],
    addStore: jest.fn(),
    updateStoreName: jest.fn(),
    updateStoreLogo: jest.fn(),
    switchStore: jest.fn(),
    logout: jest.fn(async () => undefined),
    isDark: mockThemePreference === "dark",
    themePreference: mockThemePreference,
    setThemePreference: mockSetThemePreference,
  }),
}));

jest.mock("../lib/shareExport", () => ({
  shareCsvFile: (fileName: string, content: string) => mockShareCsvFile(fileName, content),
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
});
