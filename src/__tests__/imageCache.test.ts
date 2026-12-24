import * as FileSystem from "expo-file-system/legacy";

import {
  cachedImageUri,
  clearImageCache,
  ensureCachedImage,
  imageCacheFileName,
  localImageUri,
  persistPendingUpload,
  prefetchCachedImages,
  pruneImageCache,
  removeCachedImage,
  removePendingUpload,
  seedCachedImage,
} from "../lib/imageCache";

jest.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///docs/",
  getInfoAsync: jest.fn(),
  makeDirectoryAsync: jest.fn(async () => undefined),
  downloadAsync: jest.fn(),
  moveAsync: jest.fn(async () => undefined),
  copyAsync: jest.fn(async () => undefined),
  deleteAsync: jest.fn(async () => undefined),
  readDirectoryAsync: jest.fn(async () => []),
}));

const fs = FileSystem as unknown as {
  getInfoAsync: jest.Mock;
  makeDirectoryAsync: jest.Mock;
  downloadAsync: jest.Mock;
  moveAsync: jest.Mock;
  copyAsync: jest.Mock;
  deleteAsync: jest.Mock;
  readDirectoryAsync: jest.Mock;
};

const exists = (size = 1000, modificationTime = 1) => ({
  exists: true,
  size,
  modificationTime,
});
const missing = { exists: false };

beforeEach(() => {
  jest.clearAllMocks();
  fs.makeDirectoryAsync.mockResolvedValue(undefined);
  fs.moveAsync.mockResolvedValue(undefined);
  fs.copyAsync.mockResolvedValue(undefined);
  fs.deleteAsync.mockResolvedValue(undefined);
  fs.readDirectoryAsync.mockResolvedValue([]);
});

describe("imageCache — chave e URI local", () => {
  it("mesmo bucket+caminho gera mesmo arquivo; caminho novo gera outro", () => {
    const a = imageCacheFileName("product-photos", "loja/produto/foto-1.jpg");
    expect(imageCacheFileName("product-photos", "loja/produto/foto-1.jpg")).toBe(a);
    expect(imageCacheFileName("product-photos", "loja/produto/foto-2.jpg")).not.toBe(a);
    expect(imageCacheFileName("store-logos", "loja/produto/foto-1.jpg")).not.toBe(a);
    expect(localImageUri("product-photos", "loja/produto/foto-1.jpg")).toBe(
      `file:///docs/image-cache/${a}`,
    );
  });
});

describe("ensureCachedImage — sob demanda", () => {
  it("arquivo já no aparelho: devolve local sem baixar (offline ok)", async () => {
    fs.getInfoAsync.mockResolvedValue(exists());
    const uri = await ensureCachedImage("product-photos", "loja/p/ja-tem.jpg");
    expect(uri).toBe(localImageUri("product-photos", "loja/p/ja-tem.jpg"));
    expect(fs.downloadAsync).not.toHaveBeenCalled();
  });

  it("sem arquivo e sem URL remota: undefined, sem baixar", async () => {
    fs.getInfoAsync.mockResolvedValue(missing);
    await expect(
      ensureCachedImage("product-photos", "loja/p/sem-url.jpg"),
    ).resolves.toBeUndefined();
    expect(fs.downloadAsync).not.toHaveBeenCalled();
  });

  it("baixa para temporário e move para o nome final", async () => {
    fs.getInfoAsync
      .mockResolvedValueOnce(missing) // ainda não existe
      .mockResolvedValue(exists(2048)); // temporário baixado
    fs.downloadAsync.mockResolvedValue({ status: 200, uri: "file:///tmp" });
    const uri = await ensureCachedImage(
      "store-logos",
      "u/loja/logo-1.jpg",
      "https://assinada/logo",
    );
    expect(uri).toBe(localImageUri("store-logos", "u/loja/logo-1.jpg"));
    const [, temporary] = fs.downloadAsync.mock.calls[0];
    expect(temporary).toContain(".tmp-");
    expect(fs.moveAsync).toHaveBeenCalledWith({ from: temporary, to: uri });
    // Segunda exibição usa o arquivo confirmado, sem novo stat/download.
    fs.getInfoAsync.mockClear();
    await expect(cachedImageUri("store-logos", "u/loja/logo-1.jpg")).resolves.toBe(uri);
    expect(fs.getInfoAsync).not.toHaveBeenCalled();
  });

  it("exibições simultâneas da mesma foto baixam uma vez só", async () => {
    fs.getInfoAsync.mockResolvedValueOnce(missing).mockResolvedValueOnce(missing);
    let release: (value: { status: number; uri: string }) => void = (_value) => undefined;
    fs.downloadAsync.mockImplementation(
      () =>
        new Promise<{ status: number; uri: string }>((resolve) => {
          release = resolve;
        }),
    );
    const first = ensureCachedImage("product-photos", "loja/p/simultanea.jpg", "https://x/1");
    const second = ensureCachedImage("product-photos", "loja/p/simultanea.jpg", "https://x/1");
    // Espera os dois chegarem ao download antes de liberar.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fs.getInfoAsync.mockResolvedValue(exists());
    release({ status: 200, uri: "file:///tmp" });
    await expect(first).resolves.toBe(localImageUri("product-photos", "loja/p/simultanea.jpg"));
    await expect(second).resolves.toBe(localImageUri("product-photos", "loja/p/simultanea.jpg"));
    expect(fs.downloadAsync).toHaveBeenCalledTimes(1);
  });

  it("download recusado ou vazio não deixa arquivo fingindo ser a foto", async () => {
    fs.getInfoAsync.mockResolvedValue(missing);
    fs.downloadAsync.mockResolvedValue({ status: 403, uri: "file:///tmp" });
    await expect(
      ensureCachedImage("product-photos", "loja/p/recusada.jpg", "https://x/403"),
    ).resolves.toBeUndefined();
    expect(fs.moveAsync).not.toHaveBeenCalled();
    expect(fs.deleteAsync).toHaveBeenCalled();
  });

  it("falha de rede no download devolve undefined sem lançar", async () => {
    fs.getInfoAsync.mockResolvedValue(missing);
    fs.downloadAsync.mockRejectedValue(new Error("Network request failed"));
    await expect(
      ensureCachedImage("product-photos", "loja/p/sem-rede.jpg", "https://x/off"),
    ).resolves.toBeUndefined();
  });
});

describe("remoção e teto de tamanho", () => {
  it("removeCachedImage apaga o arquivo daquela foto", async () => {
    await removeCachedImage("product-photos", "loja/p/apagar.jpg");
    expect(fs.deleteAsync).toHaveBeenCalledWith(
      localImageUri("product-photos", "loja/p/apagar.jpg"),
      { idempotent: true },
    );
  });

  it("clearImageCache apaga a pasta inteira (logout)", async () => {
    await clearImageCache();
    expect(fs.deleteAsync).toHaveBeenCalledWith("file:///docs/image-cache/", {
      idempotent: true,
    });
  });

  it("acima do teto, apaga os mais antigos até voltar ao limite", async () => {
    fs.readDirectoryAsync.mockResolvedValue(["velha.jpg", "nova.jpg"]);
    fs.getInfoAsync.mockImplementation(async (uri: string) =>
      uri.endsWith("velha.jpg") ? exists(900, 1) : exists(900, 2),
    );
    await pruneImageCache(1000, Date.now() + 10 * 60_000);
    expect(fs.deleteAsync).toHaveBeenCalledTimes(1);
    expect(fs.deleteAsync).toHaveBeenCalledWith("file:///docs/image-cache/velha.jpg", {
      idempotent: true,
    });
  });

  it("abaixo do teto não apaga nada", async () => {
    fs.readDirectoryAsync.mockResolvedValue(["uma.jpg"]);
    fs.getInfoAsync.mockResolvedValue(exists(10, 1));
    await pruneImageCache(1000, Date.now() + 20 * 60_000);
    expect(fs.deleteAsync).not.toHaveBeenCalled();
  });
});

describe("prefetchCachedImages — todas as fotos, não só a capa", () => {
  it("baixa cada foto ausente e ignora item sem URL", async () => {
    fs.getInfoAsync.mockImplementation(async (uri: string) =>
      uri.includes(".tmp-") ? exists(500) : missing,
    );
    fs.downloadAsync.mockResolvedValue({ status: 200 });
    await prefetchCachedImages([
      { bucket: "product-photos", path: "loja/p/foto-1.jpg", remoteUrl: "https://x/1" },
      { bucket: "product-photos", path: "loja/p/foto-2.jpg", remoteUrl: "https://x/2" },
      { bucket: "product-photos", path: "loja/p/foto-3.jpg", remoteUrl: "https://x/3" },
      { bucket: "product-photos", path: "loja/p/sem-url.jpg" },
    ]);
    expect(fs.downloadAsync).toHaveBeenCalledTimes(3);
  });
});

describe("upload pendente local-first", () => {
  it("copia a foto escolhida para a pasta persistente e semeia o cache", async () => {
    const durable = await persistPendingUpload("file:///cache/foto.jpg", "foto-1");
    expect(durable).toBe("file:///docs/pending-uploads/foto-1.jpg");
    expect(fs.copyAsync).toHaveBeenCalledWith({
      from: "file:///cache/foto.jpg",
      to: durable,
    });
    await seedCachedImage("product-photos", "loja/p/foto-1.jpg", durable);
    expect(fs.copyAsync).toHaveBeenCalledWith({
      from: durable,
      to: localImageUri("product-photos", "loja/p/foto-1.jpg"),
    });
    // Semeada: exibição encontra o arquivo sem stat nem rede.
    fs.getInfoAsync.mockClear();
    await expect(cachedImageUri("product-photos", "loja/p/foto-1.jpg")).resolves.toBe(
      localImageUri("product-photos", "loja/p/foto-1.jpg"),
    );
    expect(fs.getInfoAsync).not.toHaveBeenCalled();
  });

  it("removePendingUpload apaga o arquivo já sincronizado", async () => {
    await removePendingUpload("file:///docs/pending-uploads/foto-1.jpg");
    expect(fs.deleteAsync).toHaveBeenCalledWith("file:///docs/pending-uploads/foto-1.jpg", {
      idempotent: true,
    });
    await removePendingUpload(undefined);
  });
});
