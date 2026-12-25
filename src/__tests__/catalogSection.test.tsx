import { Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { CatalogSection } from "../components/CatalogSection";
import type { Store } from "../store/AppStore";

// QR e clipboard são mocks em jest/mocks (moduleNameMapper).
const mockSetStringAsync = Clipboard.setStringAsync as jest.Mock;

const baseStore: Store = {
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

const enabledStore: Store = {
  ...baseStore,
  slug: "ana-modas",
  catalogEnabled: true,
  catalogWhatsapp: "5511987654321",
};

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

describe("seção Catálogo por link", () => {
  it("desligado por padrão, sugere apelido do nome e avisa do telefone público", async () => {
    const onSave = jest.fn(async () => undefined);
    await render(<CatalogSection store={baseStore} canEdit onSave={onSave} />);
    const toggle = screen.getByLabelText("Ligar ou desligar o catálogo por link");
    expect(toggle.props.accessibilityState.checked).toBe(false);
    expect(screen.getByLabelText("Apelido da loja").props.value).toBe("ana-modas");
    expect(
      screen.getByText(
        "Seu link fica: https://rafaelsous.github.io/vitrine-facil/loja.html?loja=ana-modas",
      ),
    ).toBeTruthy();
    expect(screen.getByText(/fica visível para qualquer pessoa com o link/)).toBeTruthy();
    expect(screen.getByText(/Ligue o catálogo e salve para copiar/)).toBeTruthy();
  });

  it("ligar e salvar chama onSave com a configuração", async () => {
    const onSave = jest.fn(async () => undefined);
    await render(<CatalogSection store={baseStore} canEdit onSave={onSave} />);
    await fireEvent(
      screen.getByLabelText("Ligar ou desligar o catálogo por link"),
      "valueChange",
      true,
    );
    await fireEvent.changeText(
      screen.getByLabelText("WhatsApp público da loja"),
      "(11) 98765-4321",
    );
    await fireEvent.press(screen.getByText("Quantidade exata"));
    await fireEvent.press(screen.getByLabelText("Salvar configuração do catálogo"));
    expect(onSave).toHaveBeenCalledWith({
      slug: "ana-modas",
      catalogEnabled: true,
      catalogWhatsapp: "(11) 98765-4321",
      catalogStockDisplay: "exact",
    });
    expect(screen.getByText(/Catálogo salvo e ligado/)).toBeTruthy();
  });

  it("apelido inválido bloqueia ligar com explicação visível", async () => {
    const onSave = jest.fn(async () => undefined);
    await render(<CatalogSection store={baseStore} canEdit onSave={onSave} />);
    await fireEvent.changeText(screen.getByLabelText("Apelido da loja"), "ab");
    await fireEvent(
      screen.getByLabelText("Ligar ou desligar o catálogo por link"),
      "valueChange",
      true,
    );
    expect(
      screen.getByLabelText("Ligar ou desligar o catálogo por link").props.accessibilityState
        .checked,
    ).toBe(false);
    expect(screen.getByText(/Escolha um apelido válido antes de ligar/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Salvar configuração do catálogo"));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("telefone inválido bloqueia salvar com erro no campo", async () => {
    const onSave = jest.fn(async () => undefined);
    await render(<CatalogSection store={baseStore} canEdit onSave={onSave} />);
    await fireEvent.changeText(screen.getByLabelText("WhatsApp público da loja"), "123");
    await fireEvent.press(screen.getByLabelText("Salvar configuração do catálogo"));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getAllByText(/Confira o telefone/).length).toBeGreaterThan(0);
  });

  it("apelido já em uso volta como erro em português na tela", async () => {
    const onSave = jest.fn(async () => {
      throw new Error("Esse apelido já está em uso, tenta outro.");
    });
    await render(<CatalogSection store={baseStore} canEdit onSave={onSave} />);
    await fireEvent.press(screen.getByLabelText("Salvar configuração do catálogo"));
    expect(screen.getByText("Esse apelido já está em uso, tenta outro.")).toBeTruthy();
  });

  it("aviso de sincronização aparece sem desfazer o salvamento", async () => {
    const warning =
      "O catálogo pode ficar desatualizado porque as fotos públicas não sincronizaram.";
    const onSave = jest.fn(async () => warning);
    await render(<CatalogSection store={baseStore} canEdit onSave={onSave} />);
    await fireEvent.press(screen.getByLabelText("Salvar configuração do catálogo"));
    expect(screen.getByText(warning)).toBeTruthy();
  });

  it("ligado e salvo: copiar, compartilhar e QR usam o link salvo", async () => {
    const shareSpy = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    const onSave = jest.fn(async () => undefined);
    await render(<CatalogSection store={enabledStore} canEdit onSave={onSave} />);
    const link = "https://rafaelsous.github.io/vitrine-facil/loja.html?loja=ana-modas";
    expect(screen.getByText(link)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Copiar link do catálogo"));
    await waitFor(() => expect(mockSetStringAsync).toHaveBeenCalledWith(link));
    await fireEvent.press(screen.getByLabelText("Compartilhar link do catálogo"));
    expect(shareSpy).toHaveBeenCalledWith({
      message: `Confira o catálogo da Ana Modas: ${link}`,
    });
    await fireEvent.press(screen.getByLabelText("Mostrar QR code do catálogo"));
    expect(screen.getByTestId("catalog-qr").props.children).toBe(link);
  });

  it("trocar o apelido avisa que o link antigo morre", async () => {
    const onSave = jest.fn(async () => undefined);
    await render(<CatalogSection store={enabledStore} canEdit onSave={onSave} />);
    await fireEvent.changeText(screen.getByLabelText("Apelido da loja"), "ana-modas-nova");
    expect(screen.getByText(/o link antigo .* para de funcionar/)).toBeTruthy();
    expect(screen.getByText(/salve para o link e o catálogo acompanharem/)).toBeTruthy();
  });

  it("quem não criou a loja não liga, com explicação", async () => {
    const onSave = jest.fn(async () => undefined);
    await render(<CatalogSection store={baseStore} canEdit={false} onSave={onSave} />);
    expect(screen.getByText("Só quem criou a loja pode alterar o catálogo dela.")).toBeTruthy();
    await fireEvent(
      screen.getByLabelText("Ligar ou desligar o catálogo por link"),
      "valueChange",
      true,
    );
    expect(screen.getByText(/Só quem criou a loja pode ligar/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Salvar configuração do catálogo"));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("sem a migration 0011, explica e não liga", async () => {
    const onSave = jest.fn(async () => undefined);
    await render(
      <CatalogSection store={{ ...baseStore, catalogAvailable: false }} canEdit onSave={onSave} />,
    );
    expect(screen.getByText(/falta aplicar a migration 0011/)).toBeTruthy();
    await fireEvent(
      screen.getByLabelText("Ligar ou desligar o catálogo por link"),
      "valueChange",
      true,
    );
    expect(
      screen.getByLabelText("Ligar ou desligar o catálogo por link").props.accessibilityState
        .checked,
    ).toBe(false);
  });

  it("falha ao copiar orienta copiar manualmente, sem fingir sucesso", async () => {
    mockSetStringAsync.mockRejectedValueOnce(new Error("clipboard indisponível"));
    const onSave = jest.fn(async () => undefined);
    await render(<CatalogSection store={enabledStore} canEdit onSave={onSave} />);
    await fireEvent.press(screen.getByLabelText("Copiar link do catálogo"));
    expect(await screen.findByText(/Não foi possível copiar o link\. Toque e segure/)).toBeTruthy();
  });

  it("falha ao compartilhar mostra erro; cancelar a folha é silêncio", async () => {
    const shareSpy = jest.spyOn(Share, "share");
    const onSave = jest.fn(async () => undefined);
    await render(<CatalogSection store={enabledStore} canEdit onSave={onSave} />);
    shareSpy.mockRejectedValueOnce(new Error("User cancelled the share"));
    await fireEvent.press(screen.getByLabelText("Compartilhar link do catálogo"));
    expect(screen.queryByText(/Não foi possível compartilhar/)).toBeNull();
    shareSpy.mockRejectedValueOnce(new Error("falha da folha do sistema"));
    await fireEvent.press(screen.getByLabelText("Compartilhar link do catálogo"));
    expect(await screen.findByText("Não foi possível compartilhar o link.")).toBeTruthy();
  });

  it("QR abre e fecha pelo mesmo botão", async () => {
    const onSave = jest.fn(async () => undefined);
    await render(<CatalogSection store={enabledStore} canEdit onSave={onSave} />);
    await fireEvent.press(screen.getByLabelText("Mostrar QR code do catálogo"));
    expect(screen.getByTestId("catalog-qr")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Ocultar QR code do catálogo"));
    expect(screen.queryByTestId("catalog-qr")).toBeNull();
  });
});
