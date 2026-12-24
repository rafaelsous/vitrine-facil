import { createZipBase64, crc32 } from "../lib/zipArchive";

type NodeBuffer = {
  from: (
    value: string,
    encoding: string,
  ) => {
    length: number;
    readUInt16LE: (offset: number) => number;
    readUInt32LE: (offset: number) => number;
    subarray: (start: number, end: number) => { toString: (encoding: string) => string };
    toString: (encoding: string) => string;
    includes: (value: string) => boolean;
  };
};

function decode(base64: string) {
  return (globalThis as unknown as { Buffer: NodeBuffer }).Buffer.from(base64, "base64");
}

describe("createZipBase64", () => {
  it("monta ZIP válido com vários CSVs, acentos e BOM preservados", () => {
    const zip = decode(
      createZipBase64(
        [
          { name: "produtos.csv", content: "\uFEFFProduto;Preço\r\nCalça;49,90\r\n" },
          { name: "clientes.csv", content: "\uFEFFCliente\r\nAna\r\n" },
        ],
        new Date(2026, 11, 24, 12, 0, 0),
      ),
    );

    // Assinatura local e diretório central/final do formato ZIP.
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    expect(zip.includes("produtos.csv")).toBe(true);
    expect(zip.includes("clientes.csv")).toBe(true);
    expect(zip.toString("utf8")).toContain("Calça;49,90");
    expect(zip.toString("utf8")).toContain("\uFEFFCliente");

    const endOffset = zip.length - 22;
    expect(zip.readUInt32LE(endOffset)).toBe(0x06054b50);
    expect(zip.readUInt16LE(endOffset + 8)).toBe(2);
    expect(zip.readUInt16LE(endOffset + 10)).toBe(2);
    const centralOffset = zip.readUInt32LE(endOffset + 16);
    expect(zip.readUInt32LE(centralOffset)).toBe(0x02014b50);
    // Método STORE (0), sem compressão.
    expect(zip.readUInt16LE(8)).toBe(0);
    expect(zip.readUInt16LE(centralOffset + 10)).toBe(0);
  });

  it("CRC-32 confere com o valor conhecido de 123456789", () => {
    expect(crc32([0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39])).toBe(0xcbf43926);
  });

  it("recusa pacote vazio com mensagem em português", () => {
    expect(() => createZipBase64([])).toThrow("Selecione pelo menos um tipo para exportar.");
  });
});
