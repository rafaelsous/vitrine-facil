import { cleanup, fireEvent, render, screen } from "@testing-library/react-native";

import { ActionButtonPair, Button, OFFLINE_DISABLED_REASON } from "../components/Button";
import { ProductDetailModal } from "../components/DetailModals";
import { CatalogSection } from "../components/CatalogSection";
import { ProductsScreen } from "../screens/ProductsScreen";
import { FinanceScreen } from "../screens/FinanceScreen";
import { errorMessage } from "../lib/toast";
import type { Product, Store } from "../store/AppStore";

/**
 * Ações online-only offline (2026-12-24): desabilitadas com o motivo
 * escrito junto, em vez de abrir formulário que só falha ao salvar
 * com mensagem genérica. O que entra na fila (venda, cliente,
 * pagamento a prazo, movimentação) continua ativo.
 */

const product: Product = {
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
  barcode: null,
  visibleInCatalog: true,
};

const store: Store = {
  id: "s1",
  userId: "u1",
  name: "Ana Modas",
  slug: null,
  catalogEnabled: false,
  catalogWhatsapp: null,
  catalogStockDisplay: "low",
  catalogAvailable: true,
  plan: "pro" as const,
};

function setMockApp(extra: Record<string, unknown>) {
  (globalThis as { __mockApp?: Record<string, unknown> }).__mockApp = extra;
}

afterEach(async () => {
  await cleanup();
  setMockApp({});
  jest.clearAllMocks();
});

describe("botão desabilitado com motivo", () => {
  it("mostra o motivo visível e na dica acessível, sem chamar onPress", async () => {
    const onPress = jest.fn();
    await render(
      <Button
        label="Novo produto"
        onPress={onPress}
        disabled
        disabledReason={OFFLINE_DISABLED_REASON}
      />,
    );
    const button = screen.getByLabelText("Novo produto");
    expect(button.props.accessibilityState.disabled).toBe(true);
    expect(button.props.accessibilityHint).toBe("Precisa de conexão");
    expect(screen.getByText("Precisa de conexão")).toBeTruthy();
    fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("par desabilitado pelo mesmo motivo mostra o texto uma vez só", async () => {
    await render(
      <ActionButtonPair
        primary={{
          label: "Editar",
          onPress: jest.fn(),
          disabled: true,
          disabledReason: OFFLINE_DISABLED_REASON,
        }}
        secondary={{
          label: "Excluir",
          onPress: jest.fn(),
          disabled: true,
          disabledReason: OFFLINE_DISABLED_REASON,
        }}
      />,
    );
    expect(screen.getAllByText("Precisa de conexão")).toHaveLength(1);
    expect(screen.getByLabelText("Editar").props.accessibilityHint).toBe("Precisa de conexão");
  });
});

describe("detalhe de produto offline", () => {
  it("Editar/Excluir e gerar código interno desabilitados com motivo", async () => {
    setMockApp({ isOnline: false, products: [product], currentStore: store });
    const onEdit = jest.fn();
    const onDelete = jest.fn();
    await render(
      <ProductDetailModal
        product={product}
        isDark={false}
        onClose={jest.fn()}
        onEdit={onEdit}
        onDelete={onDelete}
      />,
    );
    expect(screen.getByLabelText("Editar produto").props.accessibilityState.disabled).toBe(true);
    expect(screen.getByLabelText("Excluir produto").props.accessibilityState.disabled).toBe(true);
    expect(
      screen.getByLabelText("Gerar código interno de Vestido Midi").props.accessibilityState
        .disabled,
    ).toBe(true);
    expect(screen.getAllByText("Precisa de conexão").length).toBeGreaterThanOrEqual(1);
    fireEvent.press(screen.getByLabelText("Editar produto"));
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("online, Editar continua ativo", async () => {
    setMockApp({ isOnline: true, products: [product], currentStore: store });
    const onEdit = jest.fn();
    await render(
      <ProductDetailModal
        product={product}
        isDark={false}
        onClose={jest.fn()}
        onEdit={onEdit}
        onDelete={jest.fn()}
      />,
    );
    fireEvent.press(screen.getByLabelText("Editar produto"));
    expect(onEdit).toHaveBeenCalledWith(product);
    expect(screen.queryByText("Precisa de conexão")).toBeNull();
  });
});

describe("telas de lista offline", () => {
  it("Produtos: Novo produto desabilitado com motivo", async () => {
    setMockApp({
      isOnline: false,
      products: [product],
      isStoreDataReady: true,
      isRefreshing: false,
      refreshCurrentStore: jest.fn(async () => undefined),
    });
    await render(<ProductsScreen />);
    expect(screen.getByLabelText("Novo produto").props.accessibilityState.disabled).toBe(true);
    expect(screen.getByText("Precisa de conexão")).toBeTruthy();
  });

  it("Financeiro: editar/excluir movimentação desabilitados, nova continua ativa", async () => {
    setMockApp({
      isOnline: false,
      entries: [
        {
          id: "e1",
          type: "expense",
          description: "Frete",
          amount: 30,
          date: new Date().toISOString(),
          saleId: null,
        },
      ],
      isStoreDataReady: true,
      isRefreshing: false,
      refreshCurrentStore: jest.fn(async () => undefined),
    });
    await render(<FinanceScreen />);
    expect(
      screen.getByLabelText("Editar movimentação Frete").props.accessibilityState.disabled,
    ).toBe(true);
    expect(
      screen.getByLabelText("Excluir movimentação Frete").props.accessibilityState.disabled,
    ).toBe(true);
    expect(screen.getByText(/Precisa de conexão para editar ou excluir/)).toBeTruthy();
    // Movimentação nova entra na fila offline: continua ativa.
    expect(screen.getByLabelText("+ Despesa").props.accessibilityState.disabled).toBe(false);
  });
});

describe("catálogo offline", () => {
  it("salvar e interruptor desabilitados com motivo", async () => {
    setMockApp({ isOnline: false });
    const onSave = jest.fn(async () => undefined);
    await render(<CatalogSection store={store} canEdit onSave={onSave} />);
    expect(
      screen.getByLabelText("Salvar configuração do catálogo").props.accessibilityState.disabled,
    ).toBe(true);
    expect(
      screen.getByLabelText("Ligar ou desligar o catálogo por link").props.accessibilityState
        .disabled,
    ).toBe(true);
    expect(screen.getByText("Precisa de conexão")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Salvar configuração do catálogo"));
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe("mensagem de erro de rede", () => {
  it("diz o motivo real em português, sem o erro cru em inglês", () => {
    expect(
      errorMessage(new Error("Network request failed"), "Não foi possível atualizar o produto."),
    ).toBe(
      "Não foi possível atualizar o produto: sem conexão com a internet. Conecte-se e tente novamente.",
    );
  });

  it("mensagem offline própria passa inteira, sem virar genérica", () => {
    const message =
      "Precisa de conexão para isso. Registrar venda, cliente, pagamento a prazo e movimentação funciona sem internet; o restante pede conexão.";
    expect(errorMessage(new Error(message), "Não foi possível atualizar o produto.")).toBe(message);
  });
});
