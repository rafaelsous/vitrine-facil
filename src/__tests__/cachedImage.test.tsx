import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { CachedImage } from "../components/CachedImage";
import { cachedImageUri, ensureCachedImage } from "../lib/imageCache";

jest.mock("../lib/imageCache", () => ({
  cachedImageUri: jest.fn(),
  ensureCachedImage: jest.fn(),
}));

const mockCached = cachedImageUri as jest.Mock;
const mockEnsure = ensureCachedImage as jest.Mock;

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
});

describe("CachedImage", () => {
  it("com arquivo local, exibe dele mesmo sem URL remota (offline)", async () => {
    mockCached.mockResolvedValue("file:///docs/image-cache/foto.jpg");
    await render(
      <CachedImage
        bucket="product-photos"
        path="loja/p/foto.jpg"
        accessibilityLabel="Foto do vestido"
        style={{ width: 56, height: 56 }}
      />,
    );
    await waitFor(() => {
      expect(screen.getByLabelText("Foto do vestido").props.source.uri).toBe(
        "file:///docs/image-cache/foto.jpg",
      );
    });
    expect(mockEnsure).not.toHaveBeenCalled();
  });

  it("sem arquivo local, exibe da URL assinada e baixa para o cache", async () => {
    mockCached.mockResolvedValue(undefined);
    mockEnsure.mockResolvedValue("file:///docs/image-cache/baixada.jpg");
    await render(
      <CachedImage
        bucket="store-logos"
        path="u/loja/logo.jpg"
        remoteUrl="https://assinada/logo"
        accessibilityLabel="Logo da loja"
        style={{ width: 80, height: 80 }}
      />,
    );
    await waitFor(() => {
      expect(screen.getByLabelText("Logo da loja").props.source.uri).toBe(
        "file:///docs/image-cache/baixada.jpg",
      );
    });
    expect(mockEnsure).toHaveBeenCalledWith(
      "store-logos",
      "u/loja/logo.jpg",
      "https://assinada/logo",
    );
  });

  it("URL remota que falha some sem imagem quebrada e avisa onError", async () => {
    mockCached.mockResolvedValue(undefined);
    mockEnsure.mockResolvedValue(undefined);
    const onError = jest.fn();
    await render(
      <CachedImage
        bucket="product-photos"
        path="loja/p/expirada.jpg"
        remoteUrl="https://assinada/expirada"
        accessibilityLabel="Foto expirada"
        style={{ width: 56, height: 56 }}
        onError={onError}
      />,
    );
    await fireEvent(screen.getByLabelText("Foto expirada"), "error");
    expect(onError).toHaveBeenCalled();
    expect(screen.getByLabelText("Foto expirada").props.source).toBeUndefined();
  });

  it("sem arquivo e sem URL: espaço vazio no tamanho, sem imagem quebrada", async () => {
    mockCached.mockResolvedValue(undefined);
    await render(
      <CachedImage
        bucket="product-photos"
        path="loja/p/nunca-vista.jpg"
        accessibilityLabel="Foto do produto"
        style={{ width: 56, height: 56 }}
      />,
    );
    await waitFor(() => expect(mockCached).toHaveBeenCalled());
    const placeholder = screen.getByLabelText("Foto do produto");
    expect(placeholder).toBeTruthy();
    // Placeholder visível: fundo claro + ícone, nunca transparente/preto.
    const flat = Object.assign({}, ...[].concat(placeholder.props.style));
    expect(flat.backgroundColor).toBe("#E2E8F0");
  });
});
