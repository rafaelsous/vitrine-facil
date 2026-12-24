/**
 * ZIP mínimo, sem biblioteca e sem módulo nativo, para exportar
 * vários CSVs de uma vez pelo compartilhamento do sistema.
 *
 * Método STORE (sem compressão): CSV é texto e o pacote continua
 * pequeno para o tamanho de uma loja; em troca, o formato fica
 * simples, determinístico e funciona igual no Expo Go e no build.
 * Nomes e conteúdos vão em UTF-8 (flag 0x0800), preservando o BOM
 * de cada CSV exatamente como na exportação individual.
 */
import { bytesToBase64, utf8Bytes } from "./exportCsv";

export type ZipTextFile = {
  name: string;
  content: string;
};

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

/** CRC-32 padrão do ZIP (polinômio refletido 0xEDB88320). */
export function crc32(bytes: number[]): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function appendBytes(target: number[], bytes: number[]) {
  // Sem spread: CSV grande estouraria a pilha de chamadas.
  for (const byte of bytes) target.push(byte);
}

function push16(bytes: number[], value: number) {
  bytes.push(value & 0xff, (value >>> 8) & 0xff);
}

function push32(bytes: number[], value: number) {
  bytes.push(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff);
}

/** Data/hora no formato DOS exigido pelo ZIP (resolução de 2s). */
function dosDateTime(date: Date): { time: number; day: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    day: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/**
 * Monta o ZIP e devolve em base64, pronto para gravar os bytes
 * exatos com expo-file-system (mesmo caminho do CSV individual).
 */
export function createZipBase64(files: ZipTextFile[], now = new Date()): string {
  if (files.length === 0) {
    throw new Error("Selecione pelo menos um tipo para exportar.");
  }
  const { time, day } = dosDateTime(now);
  const local: number[] = [];
  const central: number[] = [];

  for (const file of files) {
    const nameBytes = utf8Bytes(file.name);
    const contentBytes = utf8Bytes(file.content);
    const crc = crc32(contentBytes);
    const offset = local.length;

    // Cabeçalho local do arquivo.
    push32(local, 0x04034b50);
    push16(local, 20); // versão necessária
    push16(local, 0x0800); // nomes em UTF-8
    push16(local, 0); // STORE, sem compressão
    push16(local, time);
    push16(local, day);
    push32(local, crc);
    push32(local, contentBytes.length);
    push32(local, contentBytes.length);
    push16(local, nameBytes.length);
    push16(local, 0); // sem campo extra
    appendBytes(local, nameBytes);
    appendBytes(local, contentBytes);

    // Entrada correspondente no diretório central.
    push32(central, 0x02014b50);
    push16(central, 20); // versão que criou
    push16(central, 20); // versão necessária
    push16(central, 0x0800);
    push16(central, 0);
    push16(central, time);
    push16(central, day);
    push32(central, crc);
    push32(central, contentBytes.length);
    push32(central, contentBytes.length);
    push16(central, nameBytes.length);
    push16(central, 0); // extra
    push16(central, 0); // comentário
    push16(central, 0); // disco inicial
    push16(central, 0); // atributos internos
    push32(central, 0); // atributos externos
    push32(central, offset);
    appendBytes(central, nameBytes);
  }

  const centralOffset = local.length;
  const end: number[] = [];
  push32(end, 0x06054b50);
  push16(end, 0); // disco atual
  push16(end, 0); // disco do diretório central
  push16(end, files.length);
  push16(end, files.length);
  push32(end, central.length);
  push32(end, centralOffset);
  push16(end, 0); // sem comentário

  return bytesToBase64([...local, ...central, ...end]);
}
