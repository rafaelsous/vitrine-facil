import { act, cleanup, fireEvent, render, screen } from "@testing-library/react-native";

import { ProductsScreen } from "../screens/ProductsScreen";
import { CustomersScreen } from "../screens/CustomersScreen";
import { SalesScreen } from "../screens/SalesScreen";
import { FinanceScreen } from "../screens/FinanceScreen";

/**
 * Padrão das telas de lista (2026-12-23): cabeçalho fixo com
 * busca/filtros, só a lista rola com paginação incremental e ação
 * primária fixa inferior em todas — no formulário, a barra inferior
 * vira Salvar/Cancelar.
 */

const makeProducts = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: index === 0 ? "Vestido Midi" : `Produto ${index + 1}`,
    category: "Roupas",
    price: 100,
    cost: 50,
    stock: index === 1 ? 0 : 5,
    lowStockAt: 3,
    color: null,
    size: null,
    variants: [],
    photos: [],
  }));

const makeCustomers = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: `c${index + 1}`,
    name: index === 0 ? "Mariana Costa" : `Cliente ${index + 1}`,
    phone: null,
    notes: null,
  }));

const todayIso = new Date().toISOString();

const mockState = {
  products: makeProducts(25),
  customers: makeCustomers(25),
  sales: [
    {
      id: "s1",
      items: [
        {
          productId: "p1",
          variantId: null,
          variantLabel: "M",
          quantity: 1,
          unitPrice: 100,
          total: 100,
        },
      ],
      productId: "p1",
      variantId: null,
      variantLabel: "M",
      quantity: 1,
      total: 100,
      payment: "Pix",
      date: todayIso,
      customerId: "c1",
      dueDate: null,
      amountPaid: 100,
      payments: [],
    },
  ],
  entries: [
    {
      id: "e1",
      type: "income",
      description: "Venda Pix",
      amount: 100,
      date: todayIso,
      saleId: "s1",
    },
    { id: "e2", type: "expense", description: "Frete", amount: 30, date: todayIso, saleId: null },
  ],
};

jest.mock("../store/AppStore", () => ({
  useApp: () => ({
    ...mockState,
    currentStore: { id: "loja1", userId: "u1", name: "Ana Modas" },
    addProduct: jest.fn(async () => undefined),
    updateProduct: jest.fn(async () => undefined),
    deleteProduct: jest.fn(async () => undefined),
    addCustomer: jest.fn(async () => undefined),
    updateCustomer: jest.fn(async () => undefined),
    deleteCustomer: jest.fn(async () => undefined),
    deleteSale: jest.fn(async () => undefined),
    registerSalePayment: jest.fn(async () => ({ remaining: 0, pending: false })),
    addEntry: jest.fn(async () => undefined),
    updateEntry: jest.fn(async () => undefined),
    deleteEntry: jest.fn(async () => undefined),
    isDark: false,
    isRefreshing: false,
    refreshCurrentStore: jest.fn(async () => undefined),
    isStoreDataReady: true,
  }),
}));

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
});

describe("Produtos — cabeçalho fixo, lista rolando, ação inferior", () => {
  it("mostra busca, filtros com contagem, paginação 20 de 25 e Novo produto", async () => {
    await render(<ProductsScreen />);
    expect(screen.getByLabelText("Buscar produtos")).toBeTruthy();
    expect(screen.getByText("Todos (25)")).toBeTruthy();
    expect(screen.getByText("Esgotados (1)")).toBeTruthy();
    expect(screen.getByText(/Exibindo 20 de 25 produtos/)).toBeTruthy();
    expect(screen.getByLabelText("Novo produto")).toBeTruthy();
  });

  it("carregar mais completa a lista (paginação incremental preservada)", async () => {
    await render(<ProductsScreen />);
    await fireEvent.press(screen.getByLabelText("Carregar mais produtos"));
    expect(screen.getByText(/Exibindo 25 de 25 produtos/)).toBeTruthy();
  });

  it("busca e filtro de estoque continuam filtrando", async () => {
    await render(<ProductsScreen />);
    await fireEvent.changeText(screen.getByLabelText("Buscar produtos"), "vestido");
    expect(screen.getByText("Vestido Midi")).toBeTruthy();
    expect(screen.queryByText("Produto 3")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Limpar busca"));
    await fireEvent.press(screen.getByText("Esgotados (1)"));
    expect(screen.getByText(/Exibindo 1 de 1 produtos/)).toBeTruthy();
  });

  it("Novo produto abre formulário com Salvar/Cancelar na barra inferior", async () => {
    await render(<ProductsScreen />);
    await fireEvent.press(screen.getByLabelText("Novo produto"));
    expect(screen.getByText("Novo produto", { exact: false })).toBeTruthy();
    expect(screen.getByLabelText("Salvar produto")).toBeTruthy();
    expect(screen.getByLabelText("Cancelar")).toBeTruthy();
    expect(screen.queryByLabelText("Buscar produtos")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Cancelar"));
    expect(screen.getByLabelText("Buscar produtos")).toBeTruthy();
    expect(screen.getByLabelText("Novo produto")).toBeTruthy();
  });

  it("trocar de aba fecha o formulário e reseta busca e filtro (blur)", async () => {
    const blurCallbacks: (() => void)[] = [];
    const navigation = {
      addListener: (event: "blur" | "focus", callback: () => void) => {
        if (event === "blur") blurCallbacks.push(callback);
        return () => undefined;
      },
    };
    await render(<ProductsScreen navigation={navigation} />);
    await fireEvent.changeText(screen.getByLabelText("Buscar produtos"), "vestido");
    await fireEvent.press(screen.getByText("Esgotados (1)"));
    await fireEvent.press(screen.getByLabelText("Novo produto"));
    expect(screen.getByLabelText("Salvar produto")).toBeTruthy();
    await act(async () => blurCallbacks.forEach((callback) => callback()));
    expect(screen.queryByLabelText("Salvar produto")).toBeNull();
    expect(screen.getByLabelText("Buscar produtos").props.value).toBe("");
    expect(screen.getByText(/Exibindo 20 de 25 produtos/)).toBeTruthy();
    expect(screen.getByLabelText("Novo produto")).toBeTruthy();
  });
});

describe("Clientes — mesmo padrão", () => {
  it("mostra busca, paginação e Novo cliente; busca filtra", async () => {
    await render(<CustomersScreen />);
    expect(screen.getByLabelText("Buscar clientes")).toBeTruthy();
    expect(screen.getByText(/Exibindo 20 de 25 clientes/)).toBeTruthy();
    expect(screen.getByLabelText("Novo cliente")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Buscar clientes"), "mariana");
    expect(screen.getByText("Mariana Costa")).toBeTruthy();
    expect(screen.queryByText("Cliente 3")).toBeNull();
  });

  it("Novo cliente abre formulário com Salvar/Cancelar inferiores", async () => {
    await render(<CustomersScreen />);
    await fireEvent.press(screen.getByLabelText("Novo cliente"));
    expect(screen.getByLabelText("Salvar cliente")).toBeTruthy();
    expect(screen.getByLabelText("Cancelar")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Cancelar"));
    expect(screen.getByLabelText("Novo cliente")).toBeTruthy();
  });
});

describe("Vendas — selo de pendência sem abrir o detalhe", () => {
  it("pagamento a prazo pendente em venda online mostra o selo na lista", async () => {
    (mockState.sales[0] as { payments: unknown[] }).payments = [
      { id: "pg1", amount: 40, method: "Pix", paidAt: todayIso, pending: true },
    ];
    try {
      await render(<SalesScreen />);
      expect(screen.getByText("Pendente de sincronização")).toBeTruthy();
    } finally {
      (mockState.sales[0] as { payments: unknown[] }).payments = [];
    }
  });

  it("cliente com pagamento pendente mostra o selo na lista de clientes", async () => {
    (mockState.sales[0] as { payments: unknown[] }).payments = [
      { id: "pg1", amount: 40, method: "Pix", paidAt: todayIso, pending: true },
    ];
    try {
      await render(<CustomersScreen />);
      expect(screen.getByText("Pendente de sincronização")).toBeTruthy();
    } finally {
      (mockState.sales[0] as { payments: unknown[] }).payments = [];
    }
  });
});

describe("Vendas — busca fixa e Registrar nova venda inferior", () => {
  it("mostra busca no cabeçalho e ação primária inferior", async () => {
    await render(<SalesScreen />);
    expect(screen.getByLabelText("Buscar vendas")).toBeTruthy();
    expect(screen.getByLabelText("Registrar nova venda")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Buscar vendas"), "inexistente");
    expect(screen.getByText("Nada encontrado")).toBeTruthy();
    expect(screen.getByLabelText("Registrar nova venda")).toBeTruthy();
  });
});

describe("Financeiro — resumo e filtros fixos, resumo dos resultados visível", () => {
  it("mostra saldo do mês, filtros, resumo dos resultados e ações inferiores", async () => {
    await render(<FinanceScreen />);
    expect(screen.getByText("Saldo do mês")).toBeTruthy();
    expect(screen.getAllByText("Entradas").length).toBeGreaterThan(0);
    expect(screen.getByText(/Resumo dos resultados/)).toBeTruthy();
    expect(screen.getByText(/2 movimentações \(sem filtros\)/)).toBeTruthy();
    expect(screen.getByLabelText("+ Despesa")).toBeTruthy();
    expect(screen.getByLabelText("+ Entrada")).toBeTruthy();
  });

  it("filtro por tipo atualiza lista e resumo", async () => {
    await render(<FinanceScreen />);
    // Filtros vêm recolhidos: tocar no título exibe as opções.
    expect(screen.queryByLabelText("Saídas")).toBeNull();
    await fireEvent.press(screen.getByLabelText(/Filtros\. Toque para exibir/));
    await fireEvent.press(screen.getAllByLabelText("Saídas")[0]);
    expect(screen.getByText("Frete")).toBeTruthy();
    expect(screen.queryByText("Venda Pix")).toBeNull();
    expect(screen.getByText(/1 movimentação com os filtros atuais/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Limpar filtros"));
    expect(screen.getByText(/2 movimentações \(sem filtros\)/)).toBeTruthy();
  });

  it("+ Despesa abre formulário com Salvar/Cancelar inferiores", async () => {
    await render(<FinanceScreen />);
    await fireEvent.press(screen.getByLabelText("+ Despesa"));
    expect(screen.getByText("Nova despesa")).toBeTruthy();
    expect(screen.getByLabelText("Salvar")).toBeTruthy();
    expect(screen.getByLabelText("Cancelar")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Cancelar"));
    expect(screen.getByLabelText("+ Despesa")).toBeTruthy();
  });
});
