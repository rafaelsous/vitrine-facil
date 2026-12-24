/**
 * Cola nativa da exportação e do recibo: grava o arquivo no cache e
 * abre a folha de compartilhamento do sistema (WhatsApp, e-mail,
 * Drive etc.). expo-print e expo-sharing estão no Expo Go (SDK 58),
 * então o import no topo não derruba a abertura como o
 * react-native-share derrubava. Falha vira mensagem em português com
 * a etapa que falhou; o detalhe técnico fica só no console.
 *
 * Nenhuma etapa pode travar o botão em loading infinito: geração do
 * PDF, gravação do CSV e abertura da folha têm timeout nomeando a
 * etapa. O shareAsync do Android só resolve quando a folha fecha e
 * há relatos de a promessa nunca assentar mesmo depois do fechamento;
 * por isso, se o app saiu do primeiro plano (folha/outro app abriu) e
 * voltou sem a promessa assentar, tratamos o compartilhamento como
 * encerrado em vez de esperar para sempre.
 */
import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { AppState } from "react-native";

import { loadNativeShare } from "./nativeShare";
import { csvToUtf8Base64 } from "./exportCsv";
import { createZipBase64, type ZipTextFile } from "./zipArchive";

/** Tempo máximo para gerar o PDF / gravar o CSV antes de desistir. */
export const GENERATE_TIMEOUT_MS = 20_000;
/** Tempo máximo esperando a folha abrir (app ainda em primeiro plano). */
export const SHARE_OPEN_TIMEOUT_MS = 20_000;
/** Folga após voltar ao primeiro plano para a promessa assentar. */
export const SHARE_RETURN_GRACE_MS = 1_500;

class StageTimeoutError extends Error {}

/** Rejeita com a mensagem da etapa se a promessa não assentar a tempo. */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new StageTimeoutError(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Abre a folha de compartilhamento sem loading infinito:
 * - se a folha não abrir (app continua em primeiro plano), timeout;
 * - se abriu (app saiu do primeiro plano) e o usuário voltou sem a
 *   promessa nativa assentar, considera encerrado;
 * - enquanto o usuário está na folha/outro app, não há timeout —
 *   escolher o destino pode demorar o tempo que ele quiser.
 */
function shareWithWatchdog(uri: string, mimeType: string, uti: string, dialogTitle: string) {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let leftForeground = false;
    let graceTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(openTimer);
      if (graceTimer) clearTimeout(graceTimer);
      subscription.remove();
      if (error) reject(error);
      else resolve();
    };

    const openTimer = setTimeout(() => {
      if (!leftForeground) {
        finish(
          new StageTimeoutError("A abertura do compartilhamento demorou demais. Tente novamente."),
        );
      }
    }, SHARE_OPEN_TIMEOUT_MS);

    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        leftForeground = true;
        if (graceTimer) clearTimeout(graceTimer);
        graceTimer = null;
        return;
      }
      if (leftForeground && !graceTimer) {
        graceTimer = setTimeout(() => finish(), SHARE_RETURN_GRACE_MS);
      }
    });

    Sharing.shareAsync(uri, { mimeType, UTI: uti, dialogTitle }).then(
      () => finish(),
      (error) => finish(error instanceof Error ? error : new Error(String(error))),
    );
  });
}

/**
 * Reserva quando o expo-sharing rejeita: o módulo nativo guarda uma
 * promessa pendente e, se o resultado da folha nunca chega (relato
 * conhecido no Android), TODA tentativa seguinte rejeita com
 * "Another share request is being processed now" até o processo
 * reiniciar — foi o que aconteceu após o primeiro travamento do
 * recibo. O react-native-share (já usado no WhatsApp) abre a folha
 * por outro caminho e contorna esse estado. Carregamento tardio:
 * não existe no Expo Go. URI continua file:// — o expo-sharing
 * rejeita content:// ("Only local file URLs are supported") e ele
 * mesmo converte para content URI via FileProvider interno.
 */
async function shareViaFallback(uri: string, mimeType: string): Promise<boolean> {
  // Detecção antes de chamar (lib/nativeShare): no Expo Go o require
  // carrega o JS e quem lança o Invariant 'RNShare' é a chamada.
  const nativeShare = loadNativeShare();
  if (!nativeShare) return false;
  try {
    await nativeShare.open({ url: uri, type: mimeType, failOnCancel: false });
    return true;
  } catch (error) {
    console.warn("Reserva de compartilhamento também falhou:", error);
    return false;
  }
}

function isShareInProgress(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /another share|being processed|already in progress/i.test(message);
}

async function shareFile(uri: string, mimeType: string, uti: string, dialogTitle: string) {
  const available = await withTimeout(
    Sharing.isAvailableAsync(),
    SHARE_OPEN_TIMEOUT_MS,
    "A abertura do compartilhamento demorou demais. Tente novamente.",
  );
  if (!available) {
    throw new Error("O compartilhamento não está disponível neste aparelho.");
  }
  try {
    await shareWithWatchdog(uri, mimeType, uti, dialogTitle);
  } catch (error) {
    // Timeout da vigilância: a folha pode estar aberta — não abrir
    // uma segunda por cima. Só rejeição nativa imediata cai na reserva.
    if (error instanceof StageTimeoutError) throw error;
    console.warn("expo-sharing rejeitou, tentando reserva:", error);
    if (await shareViaFallback(uri, mimeType)) return;
    if (isShareInProgress(error)) {
      throw new Error(
        "Um compartilhamento anterior ficou aberto no sistema. Feche o app por completo, abra de novo e tente outra vez.",
      );
    }
    throw error;
  }
}

function isUserFacing(error: unknown): error is Error {
  return (
    error instanceof StageTimeoutError ||
    (error instanceof Error &&
      (error.message.startsWith("O compartilhamento") ||
        error.message.startsWith("Um compartilhamento anterior")))
  );
}

/** Grava o CSV no cache e compartilha. */
export async function shareCsvFile(fileName: string, content: string): Promise<void> {
  try {
    if (!FileSystem.cacheDirectory) throw new Error("cache indisponível");
    const uri = `${FileSystem.cacheDirectory}${fileName}`;
    // Bytes exatos via base64, não a string: o CSV abria certo no PC
    // e com acentos quebrados no celular — planilha móvel/gravador
    // nativo pode descartar o BOM da string e ler como ANSI. Com
    // base64 o arquivo começa garantido com o BOM UTF-8 (EF BB BF).
    await withTimeout(
      FileSystem.writeAsStringAsync(uri, csvToUtf8Base64(content), {
        encoding: FileSystem.EncodingType.Base64,
      }),
      GENERATE_TIMEOUT_MS,
      "A geração do arquivo de exportação demorou demais. Tente novamente.",
    );
    await shareFile(uri, "text/csv", "public.comma-separated-values-text", "Exportar dados");
  } catch (error) {
    console.warn("Falha ao exportar CSV:", error);
    if (isUserFacing(error)) throw error;
    throw new Error("Não foi possível gerar o arquivo de exportação. Tente novamente.");
  }
}

/** Grava vários CSVs num ZIP no cache e compartilha de uma vez. */
export async function shareCsvBundle(fileName: string, files: ZipTextFile[]): Promise<void> {
  try {
    if (!FileSystem.cacheDirectory) throw new Error("cache indisponível");
    const uri = `${FileSystem.cacheDirectory}${fileName}`;
    // ZIP montado localmente, sem rede e sem biblioteca nativa:
    // funciona offline e no Expo Go, com os bytes de cada CSV
    // preservados (BOM UTF-8 incluído).
    await withTimeout(
      FileSystem.writeAsStringAsync(uri, createZipBase64(files), {
        encoding: FileSystem.EncodingType.Base64,
      }),
      GENERATE_TIMEOUT_MS,
      "A geração do arquivo de exportação demorou demais. Tente novamente.",
    );
    await shareFile(uri, "application/zip", "public.zip-archive", "Exportar dados");
  } catch (error) {
    console.warn("Falha ao exportar CSVs em ZIP:", error);
    if (isUserFacing(error)) throw error;
    if (error instanceof Error && error.message.startsWith("Selecione pelo menos")) throw error;
    throw new Error("Não foi possível gerar o arquivo de exportação. Tente novamente.");
  }
}

/** Gera o PDF do recibo a partir do HTML e compartilha. */
export async function shareReceiptPdf(html: string, fileName: string): Promise<void> {
  return sharePdf(html, fileName, "Compartilhar recibo", "o recibo");
}

/** Gera o PDF da etiqueta a partir do HTML e compartilha. */
export async function shareLabelPdf(html: string, fileName: string): Promise<void> {
  return sharePdf(html, fileName, "Imprimir etiqueta", "a etiqueta");
}

async function sharePdf(
  html: string,
  fileName: string,
  dialogTitle: string,
  noun: string,
): Promise<void> {
  let uri: string;
  try {
    // base64: true é essencial no Expo Go: o expo-print grava o PDF
    // no cache do app hospedeiro, FORA do sandbox da experiência;
    // copiar/compartilhar esse URI é recusado ("Not allowed to read
    // file under given URL"). Com o conteúdo em base64, gravamos o
    // recibo no cacheDirectory do projeto — dentro do sandbox, com
    // nome amigável — e compartilhamos esse arquivo, no Expo Go e
    // no build. (content:// não serve: o expo-sharing só aceita
    // file:// e converte via FileProvider interno.)
    const result = await withTimeout(
      Print.printToFileAsync({ html, width: 595, height: 842, base64: true }),
      GENERATE_TIMEOUT_MS,
      `${noun === "o recibo" ? "A geração do recibo" : "A geração da etiqueta"} demorou demais. Tente novamente.`,
    );
    uri = result.uri;
    if (result.base64 && FileSystem.cacheDirectory) {
      const named = `${FileSystem.cacheDirectory}${fileName}`;
      await withTimeout(
        FileSystem.writeAsStringAsync(named, result.base64, {
          encoding: FileSystem.EncodingType.Base64,
        }),
        GENERATE_TIMEOUT_MS,
        `${noun === "o recibo" ? "A geração do recibo" : "A geração da etiqueta"} demorou demais. Tente novamente.`,
      );
      uri = named;
    }
  } catch (error) {
    console.warn(`Falha ao gerar ${noun} em PDF:`, error);
    if (error instanceof StageTimeoutError) throw error;
    throw new Error(`Não foi possível gerar ${noun} em PDF. Tente novamente.`);
  }
  try {
    await shareFile(uri, "application/pdf", ".pdf", dialogTitle);
  } catch (error) {
    console.warn(`Falha ao compartilhar ${noun}:`, error);
    if (isUserFacing(error)) throw error;
    throw new Error(
      `${noun === "o recibo" ? "O recibo" : "A etiqueta"} foi gerad${noun === "o recibo" ? "o" : "a"}, mas não foi possível abrir o compartilhamento.`,
    );
  }
}
