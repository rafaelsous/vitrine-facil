import * as FileSystem from "expo-file-system/legacy";

/**
 * Cache local persistente das imagens da loja (logo e fotos de
 * produto), em documentDirectory — sobrevive a fechar o app e não é
 * apagado pelo sistema como o cacheDirectory pode ser.
 *
 * A chave é bucket + caminho no Storage. Os caminhos são imutáveis:
 * foto nova nasce com createRequestId() e logo nova com timestamp, e
 * foto removida nunca reutiliza o caminho. Trocar a imagem gera
 * caminho novo, então a invalidação é natural — arquivo velho vira
 * órfão e sai na remoção explícita ou no teto de tamanho.
 *
 * Download ao exibir e pré-carregamento em segundo plano após a carga
 * da loja (todas as fotos, não só a capa que a lista exibe — senão o
 * detalhe offline ficava sem as demais). Na primeira vez online a
 * imagem vem da URL assinada e é gravada no aparelho; nas seguintes
 * (inclusive offline e com a URL assinada expirada) ela abre do
 * arquivo local, sem rede.
 */

/** Teto do cache: foto comprimida tem centenas de KB; 150 MB é folga. */
export const IMAGE_CACHE_MAX_BYTES = 150 * 1024 * 1024;

const CACHE_DIR_NAME = "image-cache/";

/** Arquivos já confirmados neste processo (evita stat a cada render). */
const verified = new Set<string>();
/** Downloads em andamento por chave: exibir a mesma foto em duas
 * telas ao mesmo tempo baixa uma vez só. */
const inflight = new Map<string, Promise<string | undefined>>();
let lastPruneAt = 0;

function hash(text: string): string {
  // FNV-1a + djb2: dois hashes de 32 bits, colisão desprezível para
  // os milhares de fotos de uma loja, sem depender de crypto nativo.
  let fnv = 0x811c9dc5;
  let djb = 5381;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    fnv = Math.imul(fnv ^ code, 0x01000193);
    djb = Math.imul(djb, 33) ^ code;
  }
  const hex = (value: number) => (value >>> 0).toString(16).padStart(8, "0");
  return hex(fnv) + hex(djb);
}

/** Nome do arquivo local para bucket + caminho do Storage. */
export function imageCacheFileName(bucket: string, path: string): string {
  const digest = hash(bucket + ":" + path);
  return `${bucket}-${digest}.jpg`;
}

function cacheDirectory(): string | undefined {
  return FileSystem.documentDirectory
    ? `${FileSystem.documentDirectory}${CACHE_DIR_NAME}`
    : undefined;
}

/** URI local determinística da imagem (pode ainda não existir). */
export function localImageUri(bucket: string, path: string): string | undefined {
  const directory = cacheDirectory();
  return directory ? `${directory}${imageCacheFileName(bucket, path)}` : undefined;
}

async function existingLocalUri(bucket: string, path: string): Promise<string | undefined> {
  const uri = localImageUri(bucket, path);
  if (!uri) return undefined;
  if (verified.has(uri)) return uri;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists && (info.size ?? 0) > 0) {
      verified.add(uri);
      return uri;
    }
  } catch {
    // Sem acesso ao arquivo, trata como ausência: a tela cai para a
    // URL remota quando houver, ou para o placeholder offline.
  }
  return undefined;
}

/** URI local se a imagem já está no aparelho; undefined se não está. */
export async function cachedImageUri(bucket: string, path: string): Promise<string | undefined> {
  return existingLocalUri(bucket, path);
}

async function downloadToCache(
  bucket: string,
  path: string,
  remoteUrl: string,
): Promise<string | undefined> {
  const directory = cacheDirectory();
  const uri = localImageUri(bucket, path);
  if (!directory || !uri) return undefined;
  try {
    await FileSystem.makeDirectoryAsync(directory, { intermediates: true }).catch(() => undefined);
    // Baixa para temporário e só então move: fechar o app no meio do
    // download nunca deixa arquivo truncado fingindo ser a foto.
    const temporary = `${uri}.tmp-${Date.now()}`;
    const result = await FileSystem.downloadAsync(remoteUrl, temporary);
    const info = await FileSystem.getInfoAsync(temporary);
    if (result.status !== 200 || !info.exists || (info.size ?? 0) === 0) {
      await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => undefined);
      return undefined;
    }
    await FileSystem.moveAsync({ from: temporary, to: uri });
    verified.add(uri);
    void pruneImageCache();
    return uri;
  } catch {
    return undefined;
  }
}

/**
 * Garante a imagem no aparelho: devolve a URI local se já existe;
 * senão baixa da URL assinada (uma vez, mesmo com exibições
 * simultâneas). Falha de rede devolve undefined sem lançar — quem
 * exibe decide entre URL remota e placeholder.
 */
export async function ensureCachedImage(
  bucket: string,
  path: string,
  remoteUrl?: string,
): Promise<string | undefined> {
  const existing = await existingLocalUri(bucket, path);
  if (existing) return existing;
  if (!remoteUrl) return undefined;
  const key = `${bucket}:${path}`;
  const pending = inflight.get(key);
  if (pending !== undefined) return pending;
  const promise = downloadToCache(bucket, path, remoteUrl).finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, promise);
  return promise;
}

/** Remove uma imagem do cache (foto excluída, logo trocada). */
export async function removeCachedImage(bucket: string, path: string): Promise<void> {
  const uri = localImageUri(bucket, path);
  if (!uri) return;
  verified.delete(uri);
  await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
}

/** Apaga todo o cache de imagens (logout: outro usuário, outras lojas). */
export async function clearImageCache(): Promise<void> {
  const directory = cacheDirectory();
  verified.clear();
  if (!directory) return;
  await FileSystem.deleteAsync(directory, { idempotent: true }).catch(() => undefined);
}

/**
 * Teto de tamanho: acima de IMAGE_CACHE_MAX_BYTES, apaga os arquivos
 * mais antigos até voltar ao limite. É também a rede de segurança
 * para órfãs (foto removida em outro aparelho, logo antiga). Roda no
 * máximo uma vez por minuto e nunca lança.
 */
export async function pruneImageCache(
  maxBytes: number = IMAGE_CACHE_MAX_BYTES,
  now: number = Date.now(),
): Promise<void> {
  if (now - lastPruneAt < 60_000) return;
  lastPruneAt = now;
  const directory = cacheDirectory();
  if (!directory) return;
  try {
    const names = await FileSystem.readDirectoryAsync(directory);
    const files = await Promise.all(
      names.map(async (name) => {
        const uri = `${directory}${name}`;
        const info = await FileSystem.getInfoAsync(uri);
        return {
          uri,
          size: info.exists ? (info.size ?? 0) : 0,
          modifiedAt: info.exists ? (info.modificationTime ?? 0) : 0,
        };
      }),
    );
    let total = files.reduce((sum, file) => sum + file.size, 0);
    if (total <= maxBytes) return;
    const oldestFirst = [...files].sort((a, b) => a.modifiedAt - b.modifiedAt);
    for (const file of oldestFirst) {
      if (total <= maxBytes) break;
      await FileSystem.deleteAsync(file.uri, { idempotent: true }).catch(() => undefined);
      verified.delete(file.uri);
      total -= file.size;
    }
  } catch {
    // Cache é otimização: falhar na limpeza não pode quebrar a tela.
  }
}

export type ImageCacheItem = { bucket: string; path: string; remoteUrl?: string };

/**
 * Pré-carrega imagens em segundo plano, poucas por vez para não
 * travar a interface nem disputar rede com a carga da loja. Só baixa
 * o que ainda não está no aparelho; falha de rede é silenciosa e a
 * próxima carga tenta de novo. Nunca lança.
 */
export async function prefetchCachedImages(items: ImageCacheItem[]): Promise<void> {
  const queue = items.filter((item) => item.path && item.remoteUrl);
  let next = 0;
  const worker = async () => {
    while (next < queue.length) {
      const item = queue[next++];
      await ensureCachedImage(item.bucket, item.path, item.remoteUrl);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
}

/**
 * Upload pendente (local-first): foto/logo nova é copiada para uma
 * pasta persistente do aparelho antes de entrar na fila, porque a URI
 * do seletor pode viver em cache temporário que o sistema apaga — e a
 * fila precisa do arquivo mesmo se o app fechar antes de sincronizar.
 * A cópia também é semeada no cache de exibição (seedCachedImage),
 * então a imagem aparece na hora, antes de subir.
 */
const PENDING_UPLOAD_DIR_NAME = "pending-uploads/";

function pendingUploadDirectory(): string | undefined {
  return FileSystem.documentDirectory
    ? `${FileSystem.documentDirectory}${PENDING_UPLOAD_DIR_NAME}`
    : undefined;
}

/** Copia a imagem escolhida para a pasta persistente; devolve a URI durável. */
export async function persistPendingUpload(uri: string, name: string): Promise<string> {
  const directory = pendingUploadDirectory();
  if (!directory) return uri;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true }).catch(() => undefined);
  const destination = `${directory}${name}.jpg`;
  await FileSystem.copyAsync({ from: uri, to: destination });
  return destination;
}

/** Apaga o arquivo de upload já sincronizado (ou descartado). */
export async function removePendingUpload(uri: string | undefined): Promise<void> {
  if (!uri) return;
  await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
}

/**
 * Semeia o cache de exibição com um arquivo local (foto/logo recém-
 * escolhida, ainda não enviada): a CachedImage encontra o arquivo
 * pela chave bucket+caminho e exibe sem rede, inclusive offline.
 */
export async function seedCachedImage(
  bucket: string,
  path: string,
  localUri: string,
): Promise<void> {
  const directory = cacheDirectory();
  const uri = localImageUri(bucket, path);
  if (!directory || !uri) return;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true }).catch(() => undefined);
  await FileSystem.copyAsync({ from: localUri, to: uri }).catch(() => undefined);
  verified.add(uri);
}
