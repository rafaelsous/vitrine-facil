import Constants from "expo-constants";
import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { AppState } from "react-native";
import RNShare from "react-native-share";

import {
  GENERATE_TIMEOUT_MS,
  SHARE_OPEN_TIMEOUT_MS,
  SHARE_RETURN_GRACE_MS,
  shareCsvBundle,
  shareCsvFile,
  shareReceiptPdf,
} from "../lib/shareExport";

jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  EncodingType: { UTF8: "utf8", Base64: "base64" },
  writeAsStringAsync: jest.fn(async () => undefined),
  copyAsync: jest.fn(async () => undefined),
  getInfoAsync: jest.fn(async () => ({ exists: true, size: 1024 })),
}));

jest.mock("react-native-share", () => ({
  __esModule: true,
  default: { open: jest.fn(async () => ({ success: true })) },
}));

jest.mock("expo-print", () => ({
  printToFileAsync: jest.fn(async () => ({
    uri: "file:///host-cache/Print.pdf",
    numberOfPages: 1,
    base64: "JVBERi0=",
  })),
}));

jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

jest.mock("react-native", () => ({
  AppState: { addEventListener: jest.fn() },
  TurboModuleRegistry: { get: jest.fn(() => ({})) },
}));

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { executionEnvironment: "bare" },
}));

const writeMock = FileSystem.writeAsStringAsync as jest.Mock;
const copyMock = FileSystem.copyAsync as jest.Mock;
const printMock = Print.printToFileAsync as jest.Mock;
const availableMock = Sharing.isAvailableAsync as jest.Mock;
const shareMock = Sharing.shareAsync as jest.Mock;
const appStateMock = AppState.addEventListener as jest.Mock;
const fallbackOpenMock = RNShare.open as jest.Mock;

let appStateListener: ((state: string) => void) | null = null;

beforeEach(() => {
  jest.clearAllMocks();
  (Constants as { executionEnvironment: string }).executionEnvironment = "bare";
  availableMock.mockResolvedValue(true);
  printMock.mockResolvedValue({
    uri: "file:///host-cache/Print.pdf",
    numberOfPages: 1,
    base64: "JVBERi0=",
  });
  shareMock.mockResolvedValue(undefined);
  writeMock.mockResolvedValue(undefined);
  copyMock.mockResolvedValue(undefined);
  fallbackOpenMock.mockResolvedValue({ success: true });
  appStateListener = null;
  appStateMock.mockImplementation((_event: string, listener: (state: string) => void) => {
    appStateListener = listener;
    return { remove: jest.fn() };
  });
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("shareCsvFile", () => {
  it("grava o CSV no cache e abre a folha de compartilhamento", async () => {
    await shareCsvFile("vendas.csv", "Nome;Preço\r\nCalça;49,90\r\n");
    // Bytes exatos via base64: começa com o BOM UTF-8 (EF BB BF) e
    // os acentos vão em UTF-8 — no celular não quebra mais.
    const [, written, options] = writeMock.mock.calls[0];
    expect(options).toEqual({ encoding: "base64" });
    const NodeBuffer = (
      globalThis as unknown as {
        Buffer: {
          from: (
            value: string,
            encoding: string,
          ) => { toString: (enc: string) => string; [index: number]: number };
        };
      }
    ).Buffer;
    const bytes = NodeBuffer.from(written as string, "base64");
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    expect(bytes.toString("utf8")).toBe("\uFEFFNome;Preço\r\nCalça;49,90\r\n");
    expect(shareMock).toHaveBeenCalledWith(
      "file:///cache/vendas.csv",
      expect.objectContaining({ mimeType: "text/csv" }),
    );
  });

  it("falha vira mensagem em português, sem detalhe interno", async () => {
    writeMock.mockRejectedValueOnce(new Error("ENOSPC: no space left on device"));
    await expect(shareCsvFile("vendas.csv", "x")).rejects.toThrow(
      "Não foi possível gerar o arquivo de exportação. Tente novamente.",
    );
  });

  it("compartilhamento indisponível avisa em português", async () => {
    availableMock.mockResolvedValue(false);
    await expect(shareCsvFile("vendas.csv", "x")).rejects.toThrow(
      "O compartilhamento não está disponível neste aparelho.",
    );
  });

  it("gravação travada estoura o timeout nomeando a etapa", async () => {
    jest.useFakeTimers();
    writeMock.mockImplementationOnce(() => new Promise(() => undefined));
    const promise = shareCsvFile("vendas.csv", "x");
    const expectation = expect(promise).rejects.toThrow(
      "A geração do arquivo de exportação demorou demais. Tente novamente.",
    );
    await jest.advanceTimersByTimeAsync(GENERATE_TIMEOUT_MS);
    await expectation;
    expect(shareMock).not.toHaveBeenCalled();
  });
});

describe("shareCsvBundle", () => {
  it("grava ZIP com os CSVs e compartilha como application/zip", async () => {
    await shareCsvBundle("dados.zip", [
      { name: "produtos.csv", content: "\uFEFFProduto\r\nCalça\r\n" },
      { name: "vendas.csv", content: "\uFEFFVenda\r\n1\r\n" },
    ]);
    const [uri, written, options] = writeMock.mock.calls[0];
    expect(uri).toBe("file:///cache/dados.zip");
    expect(options).toEqual({ encoding: "base64" });
    const NodeBuffer = (
      globalThis as unknown as {
        Buffer: {
          from: (
            value: string,
            encoding: string,
          ) => { toString: (enc: string) => string; readUInt32LE: (offset: number) => number };
        };
      }
    ).Buffer;
    const bytes = NodeBuffer.from(written as string, "base64");
    expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
    expect(bytes.toString("utf8")).toContain("produtos.csv");
    expect(bytes.toString("utf8")).toContain("vendas.csv");
    expect(bytes.toString("utf8")).toContain("Calça");
    expect(shareMock).toHaveBeenCalledWith(
      "file:///cache/dados.zip",
      expect.objectContaining({ mimeType: "application/zip" }),
    );
  });

  it("pacote vazio avisa em português sem abrir compartilhamento", async () => {
    await expect(shareCsvBundle("dados.zip", [])).rejects.toThrow(
      "Selecione pelo menos um tipo para exportar.",
    );
    expect(shareMock).not.toHaveBeenCalled();
  });
});

describe("shareReceiptPdf", () => {
  it("gera o PDF em base64, grava no cache do projeto e compartilha", async () => {
    await shareReceiptPdf("<html></html>", "recibo-loja-2026-12-22.pdf");
    expect(printMock).toHaveBeenCalledWith(
      expect.objectContaining({ html: "<html></html>", width: 595, height: 842, base64: true }),
    );
    // Não compartilha o URI do hospedeiro (fora do sandbox do Expo Go).
    expect(writeMock).toHaveBeenCalledWith("file:///cache/recibo-loja-2026-12-22.pdf", "JVBERi0=", {
      encoding: "base64",
    });
    expect(copyMock).not.toHaveBeenCalled();
    expect(shareMock).toHaveBeenCalledWith(
      "file:///cache/recibo-loja-2026-12-22.pdf",
      expect.objectContaining({ mimeType: "application/pdf" }),
    );
  });

  it("falha ao gerar o PDF avisa a etapa, em português", async () => {
    printMock.mockRejectedValueOnce(new Error("WebView crashed"));
    await expect(shareReceiptPdf("<html></html>", "recibo.pdf")).rejects.toThrow(
      "Não foi possível gerar o recibo em PDF. Tente novamente.",
    );
    expect(shareMock).not.toHaveBeenCalled();
  });

  it("geração do PDF travada estoura o timeout nomeando a etapa", async () => {
    jest.useFakeTimers();
    printMock.mockImplementationOnce(() => new Promise(() => undefined));
    const promise = shareReceiptPdf("<html></html>", "recibo.pdf");
    const expectation = expect(promise).rejects.toThrow(
      "A geração do recibo demorou demais. Tente novamente.",
    );
    await jest.advanceTimersByTimeAsync(GENERATE_TIMEOUT_MS);
    await expectation;
    expect(shareMock).not.toHaveBeenCalled();
  });

  it("folha que nunca abre estoura o timeout de compartilhamento", async () => {
    jest.useFakeTimers();
    shareMock.mockImplementationOnce(() => new Promise(() => undefined));
    const promise = shareReceiptPdf("<html></html>", "recibo.pdf");
    const expectation = expect(promise).rejects.toThrow(
      "A abertura do compartilhamento demorou demais. Tente novamente.",
    );
    // Deixa geração/cópia assentarem e a folha ser chamada.
    await jest.advanceTimersByTimeAsync(0);
    expect(shareMock).toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(SHARE_OPEN_TIMEOUT_MS);
    await expectation;
  });

  it("promessa que não assenta após voltar da folha não trava o botão", async () => {
    jest.useFakeTimers();
    shareMock.mockImplementationOnce(() => new Promise(() => undefined));
    const promise = shareReceiptPdf("<html></html>", "recibo.pdf");
    await jest.advanceTimersByTimeAsync(0);
    expect(shareMock).toHaveBeenCalled();
    // Folha abriu (saiu do primeiro plano) e o usuário voltou.
    appStateListener?.("background");
    await jest.advanceTimersByTimeAsync(SHARE_OPEN_TIMEOUT_MS * 3);
    appStateListener?.("active");
    await jest.advanceTimersByTimeAsync(SHARE_RETURN_GRACE_MS);
    await expect(promise).resolves.toBeUndefined();
  });

  it("expo-sharing travado em andamento cai na reserva e compartilha", async () => {
    shareMock.mockRejectedValueOnce(new Error("Another share request is being processed now."));
    await expect(shareReceiptPdf("<html></html>", "recibo.pdf")).resolves.toBeUndefined();
    expect(fallbackOpenMock).toHaveBeenCalledWith(
      expect.objectContaining({ type: "application/pdf", failOnCancel: false }),
    );
  });

  it("no Expo Go a reserva nativa nem é chamada (sem Invariant na tela)", async () => {
    (Constants as { executionEnvironment: string }).executionEnvironment = "storeClient";
    shareMock.mockRejectedValueOnce(new Error("Another share request is being processed now."));
    await expect(shareReceiptPdf("<html></html>", "recibo.pdf")).rejects.toThrow(
      "Um compartilhamento anterior ficou aberto no sistema.",
    );
    expect(fallbackOpenMock).not.toHaveBeenCalled();
  });

  it("sem reserva disponível, andamento travado orienta reabrir o app", async () => {
    shareMock.mockRejectedValueOnce(new Error("Another share request is being processed now."));
    fallbackOpenMock.mockRejectedValueOnce(new Error("RNShare could not be found"));
    await expect(shareReceiptPdf("<html></html>", "recibo.pdf")).rejects.toThrow(
      "Um compartilhamento anterior ficou aberto no sistema.",
    );
  });
});
