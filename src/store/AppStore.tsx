import { AppState, useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { fetchWithTimeout, supabase } from "../lib/supabase";
import {
  catalogLogoPath,
  catalogProductPhotoPath,
  catalogProductPrefix,
  catalogStorePrefix,
  normalizeCatalogPhone,
  normalizeCatalogStockDisplay,
  validateCatalogPhone,
  validateCatalogSlug,
  type CatalogStockDisplay,
} from "../lib/catalog";
import { createRequestId } from "../lib/id";
import { initializeTourForNewAccount } from "../lib/tour";
import { normalizePlan, type StorePlan } from "../lib/plan";
import { sortVariantsBySize } from "../lib/sizeOrder";
import type { ThemePreference } from "../lib/themePreference";
import { uploadStoreLogo } from "../lib/storeLogo";
import {
  clearImageCache,
  persistPendingUpload,
  prefetchCachedImages,
  removeCachedImage,
  removePendingUpload,
  seedCachedImage,
} from "../lib/imageCache";
import type { ProductPhoto } from "../lib/photos";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { ProcessingOverlay } from "../components/ProcessingOverlay";
import NetInfo from "@react-native-community/netinfo";
import {
  backoffDelayMs,
  conflictCount as countConflicts,
  isMissingOfflineSchema,
  isNetworkError,
  isOperationVisible,
  nextSendableOperation,
  nextVisibilityAt,
  operationDependencies,
  visibleOperations,
  type OutboxOperation,
} from "../lib/outbox";
import {
  deleteOutboxOperation,
  insertOutboxOperation,
  loadOutboxOperations,
  updateOutboxOperation,
} from "../lib/outboxDb";
import {
  mergeRefreshOrigin,
  shouldSurfaceRefreshError,
  type RefreshOrigin,
  type RefreshOutcome,
} from "../lib/refreshError";

/**
 * Cache de URLs assinadas (logo e fotos). Cada URL nova faz o React
 * Native baixar a imagem de novo, então gerar uma a cada refresh
 * causava o "pisca" da logo na Home ao voltar para a tela. Reutilizar
 * a mesma URL enquanto ela for válida mantém a imagem em cache.
 */
const SIGNED_URL_TTL_SECONDS = 3600;
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

function cachedSignedUrl(bucket: string, path: string): string | undefined {
  const entry = signedUrlCache.get(`${bucket}:${path}`);
  // Margem de 5 minutos para nunca entregar URL prestes a expirar.
  if (entry && entry.expiresAt - Date.now() > 5 * 60 * 1000) return entry.url;
  return undefined;
}

function rememberSignedUrl(bucket: string, path: string, url: string) {
  signedUrlCache.set(`${bucket}:${path}`, {
    url,
    expiresAt: Date.now() + SIGNED_URL_TTL_SECONDS * 1000,
  });
}

async function signedUrlFor(bucket: string, path: string): Promise<string | undefined> {
  const cached = cachedSignedUrl(bucket, path);
  if (cached) return cached;
  const { data } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (data?.signedUrl) rememberSignedUrl(bucket, path, data.signedUrl);
  return data?.signedUrl;
}

export type User = { id: string; name: string; email: string };
export type Store = {
  id: string;
  userId: string;
  name: string;
  logoPath?: string | null;
  logoUrl?: string;
  /** Catálogo por link (migration 0011); padrões seguros sem ela. */
  slug?: string | null;
  catalogEnabled: boolean;
  /** Telefone público do WhatsApp: só dígitos com DDI, ou null. */
  catalogWhatsapp?: string | null;
  catalogStockDisplay: CatalogStockDisplay;
  /**
   * false quando a leitura caiu para as colunas antigas (migration
   * 0011 ainda não aplicada): o app funciona, o catálogo só não liga.
   */
  catalogAvailable?: boolean;
  /** Plano da loja (migration 0015); sem ela, Pro para não travar ninguém. */
  plan: StorePlan;
  whatsappPhotoShareMonth?: string | null;
  whatsappPhotoShareCount?: number;
  /** Selo visível de pendência (só quando a pendência é real: ver outbox). */
  pending?: boolean;
  /** Há operação na fila para esta loja, mesmo invisível. */
  pendingSync?: boolean;
};

/** Configuração do catálogo salva pela aba Conta. */
export type CatalogSettings = {
  slug: string;
  catalogEnabled: boolean;
  /** Entrada como digitada; a normalização para dígitos é daqui. */
  catalogWhatsapp: string;
  catalogStockDisplay: CatalogStockDisplay;
};

export type { CatalogStockDisplay };
export type ProductVariant = {
  id: string;
  label: string;
  stock: number;
  /** Código de barras do tamanho (opcional, migration 0012). */
  barcode?: string | null;
};
export type Product = {
  id: string;
  name: string;
  category: string;
  price: number;
  cost: number;
  /** Estoque total: soma das variações, ou o estoque único sem variações. */
  stock: number;
  lowStockAt: number;
  color?: string | null;
  size?: string | null;
  variants: ProductVariant[];
  /** Código de barras do produto (opcional, migration 0012). */
  barcode?: string | null;
  photos: ProductPhoto[];
  /** Interruptor "Mostrar no catálogo" (padrão ligado). */
  visibleInCatalog: boolean;
  pending?: boolean;
  pendingSync?: boolean;
};

export type { ProductPhoto };

/** Mudanças de foto aplicadas junto com o salvamento do produto. */
export type QueuedProductPhoto = {
  id: string;
  path: string;
  /** URI durável no aparelho (pasta de uploads pendentes). */
  uri: string;
  position: number;
};

export type ProductPhotoChanges = {
  /** URIs locais das fotos novas (já comprimidas) para enviar ao Storage. */
  newUris: string[];
  /** Fotos novas já com ID/caminho/URI durável, para a fila reenviar sem duplicar. */
  newPhotos?: QueuedProductPhoto[];
  /** Fotos salvas que o usuário removeu no formulário. */
  removed: { id: string; path: string }[];
  /** Quantas fotos salvas foram mantidas (define a posição das novas). */
  keptCount: number;
};

export type ProductInput = Omit<Product, "id" | "photos"> & {
  photoChanges?: ProductPhotoChanges;
};
export type Customer = {
  id: string;
  name: string;
  phone?: string | null;
  notes?: string | null;
  /** Selo visível de pendência (transparência: nem sempre aparece). */
  pending?: boolean;
  pendingSync?: boolean;
};

export type SalePayment = {
  id: string;
  amount: number;
  method: string;
  paidAt: string;
  pending?: boolean;
  pendingSync?: boolean;
};

/** Resultado de registrar pagamento: saldo restante e se ficou na fila offline. */
export type SalePaymentResult = { remaining: number; pending: boolean };

export type SaleItem = {
  productId: string;
  variantId?: string | null;
  variantLabel?: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
};

export type Sale = {
  id: string;
  /** Itens da venda (um ou mais produtos). */
  items: SaleItem[];
  /** Legado derivado do primeiro item, para telas antigas. */
  productId: string;
  variantId?: string | null;
  variantLabel?: string | null;
  /** Legado: soma das quantidades de todos os itens. */
  quantity: number;
  total: number;
  payment: string;
  /** Data da venda: ISO do banco na leitura; yyyy-MM-dd ao salvar. */
  date: string;
  clientRequestId?: string;
  /** Cliente da venda; null só em vendas antigas (legado). */
  customerId?: string | null;
  /** Vencimento da venda a prazo (yyyy-MM-dd); null fora dela. */
  dueDate?: string | null;
  /** Quanto já foi recebido desta venda. */
  amountPaid: number;
  payments: SalePayment[];
  pending?: boolean;
  pendingSync?: boolean;
};
export type FinanceEntry = {
  id: string;
  type: "income" | "expense";
  description: string;
  amount: number;
  date: string;
  saleId?: string | null;
  pending?: boolean;
  pendingSync?: boolean;
};
type StoreData = {
  products: Product[];
  sales: Sale[];
  entries: FinanceEntry[];
  customers: Customer[];
};
type RegisterResult = { ok: boolean; message?: string };

function getAuthErrorMessage(error: unknown, fallback: string) {
  const authError = error as { code?: string; message?: string } | null;
  const code = authError?.code?.toLowerCase() ?? "";
  const message = authError?.message?.toLowerCase() ?? "";

  if (
    ["email_exists", "user_already_exists", "identity_already_exists"].includes(code) ||
    message.includes("already registered") ||
    message.includes("already exists")
  ) {
    return "Este e-mail já está cadastrado. Toque em 'Já tenho um usuário' para entrar.";
  }
  if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return "E-mail ou senha inválidos. Confira os dados e tente novamente.";
  }
  if (code === "email_not_confirmed") {
    return "Confirme seu e-mail antes de entrar. Verifique também a caixa de spam.";
  }
  if (
    message.includes("network") ||
    message.includes("fetch") ||
    message.includes("timeout") ||
    message.includes("abort") ||
    message.includes("demorou demais")
  ) {
    return "A conexão demorou demais. Verifique sua internet (dados móveis ou Wi-Fi) e tente novamente.";
  }
  if (code === "weak_password") {
    return "A senha é muito fraca. Use pelo menos 6 caracteres.";
  }
  return fallback;
}

/**
 * Mensagens do banco ainda falam "fiado" (migrations aplicadas não
 * mudam); na tela o termo é "a prazo". Traduz só a exibição.
 */
function displayServerMessage(message: string): string {
  return message
    .replaceAll("data de vencimento do fiado", "data de vencimento da venda a prazo")
    .replaceAll("Só vendas no fiado", "Só vendas a prazo")
    .replaceAll("Este fiado já está quitado", "Esta venda a prazo já está quitada")
    .replaceAll("fiado", "a prazo")
    .replaceAll("Fiado", "A prazo");
}

function getOperationErrorMessage(error: unknown, operation: string) {
  const operationError = error as { code?: string; message?: string } | null;
  const code = operationError?.code?.toLowerCase() ?? "";
  const message = operationError?.message?.toLowerCase() ?? "";

  if (code === "42501" || message.includes("row-level security")) {
    return `Não foi possível ${operation}: você não tem permissão para alterar os dados desta loja.`;
  }
  if (code === "23503" || message.includes("foreign key")) {
    return `Não foi possível ${operation}: este item está vinculado a outros registros.`;
  }
  if (code === "23505" || message.includes("duplicate")) {
    return `Não foi possível ${operation}: já existe um registro com esses dados.`;
  }
  if (code === "23514") {
    return `Não foi possível ${operation}: confira os valores informados.`;
  }
  const knownMessages = [
    "estoque insuficiente",
    "produto da venda não encontrado",
    "venda não encontrada",
    "não tem permissão",
    "quantidade da venda",
    "total da venda",
    "forma de pagamento",
    "nome da loja",
    "mais de um item",
    "selecione o tamanho",
    "tamanho selecionado",
    "estoque insuficiente do tamanho",
    "variação",
    "nome do produto",
    "categoria do produto",
    "preço válido",
    "selecione o cliente",
    "cliente selecionado",
    "vencimento do fiado",
    "data da venda",
    "pagamentos registrados",
    "só vendas no fiado",
    "já está quitado",
    "valor de pagamento",
    "saldo a receber",
    "pelo menos um produto",
    "itens da venda",
    // Catálogo por link: mensagens próprias já em português.
    "apelido",
    "só quem criou a loja",
    "migration 0011",
    "confira o telefone",
    "use só letras minúsculas",
  ];
  if (knownMessages.some((known) => message.includes(known)) && operationError?.message) {
    return displayServerMessage(operationError.message);
  }
  // Ação online-only tentada offline (requireOnline): a mensagem já
  // é o motivo em português — nunca cair no genérico "tente novamente"
  // sem dizer por quê (bug relatado em 2026-12-24 no editar produto).
  if (message.includes("precisa de conexão")) {
    return displayServerMessage(operationError?.message ?? OFFLINE_ONLINE_ONLY);
  }
  if (isNetworkError(error)) {
    return `Não foi possível ${operation}: sem conexão com a internet. Conecte-se e tente novamente.`;
  }
  if (error instanceof Error && error.message === "Produto da venda não encontrado.") {
    return error.message;
  }
  return `Não foi possível ${operation}. Tente novamente.`;
}
export type { ThemePreference };

type AppContextValue = {
  isReady: boolean;
  isAuthenticated: boolean;
  currentUser?: User;
  currentStore?: Store;
  users: User[];
  stores: Store[];
  products: Product[];
  sales: Sale[];
  entries: FinanceEntry[];
  customers: Customer[];
  isStoreDataReady: boolean;
  storeDataError?: string;
  isDark: boolean;
  themePreference: ThemePreference;
  setThemePreference: (preference: ThemePreference) => void;
  refreshCurrentUser: () => Promise<void>;
  isRefreshing: boolean;
  isProcessing: boolean;
  processingMessage: string;
  refreshCurrentStore: () => Promise<void>;
  registerUser: (
    name: string,
    email: string,
    password: string,
    storeName: string,
    logoUri?: string,
  ) => Promise<RegisterResult>;
  login: (email: string, password: string) => Promise<RegisterResult>;
  resetPassword: (email: string) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  addStore: (name: string, logoUri?: string) => Promise<void>;
  switchStore: (id: string) => Promise<void>;
  addProduct: (p: ProductInput) => Promise<string | undefined>;
  /** true quando a venda ficou na fila offline (será enviada depois). */
  addSale: (s: Omit<Sale, "id">) => Promise<boolean>;
  addEntry: (e: Omit<FinanceEntry, "id" | "date">) => Promise<boolean>;
  /** Offline (Fase 3b): conexão, fila e sincronização manual. */
  isOnline: boolean;
  pendingOperations: OutboxOperation[];
  pendingCount: number;
  conflictCount: number;
  isSyncing: boolean;
  syncNow: () => Promise<void>;
  retryOperation: (id: string) => Promise<void>;
  discardOperation: (id: string) => Promise<void>;
  /** Retorna aviso (ex.: cópia pública não apagada), se houver. */
  deleteProduct: (id: string) => Promise<string | undefined>;
  updateProduct: (id: string, product: ProductInput) => Promise<string | undefined>;
  updateStoreName: (id: string, name: string) => Promise<void>;
  /** Retorna aviso de sincronização do catálogo, se houver. */
  updateStoreLogo: (id: string, logoUri: string) => Promise<string | undefined>;
  /**
   * Salva a configuração do catálogo e sincroniza as cópias públicas.
   * Lança erro em português quando não salva (apelido em uso, sem
   * permissão, migration pendente); retorna aviso quando salva mas a
   * sincronização das fotos falhou.
   */
  updateCatalogSettings: (
    storeId: string,
    settings: CatalogSettings,
  ) => Promise<string | undefined>;
  updateEntry: (id: string, entry: Pick<FinanceEntry, "description" | "amount">) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
  updateSale: (id: string, sale: Omit<Sale, "id">) => Promise<void>;
  deleteSale: (id: string) => Promise<void>;
  addCustomer: (customer: Omit<Customer, "id">) => Promise<Customer>;
  updateCustomer: (id: string, customer: Omit<Customer, "id">) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  consumeWhatsappPhotoShare: () => Promise<number>;
  registerSalePayment: (
    saleId: string,
    amount: number,
    method: string,
  ) => Promise<SalePaymentResult>;
};
const Ctx = createContext<AppContextValue | null>(null);
const emptyData: StoreData = { products: [], sales: [], entries: [], customers: [] };

async function attachStoreLogo(
  userId: string,
  storeId: string,
  logoUri: string,
  predeterminedPath?: string,
) {
  const uploaded = await uploadStoreLogo(userId, storeId, logoUri);
  const body = uploaded.body;
  const path = predeterminedPath ?? uploaded.path;
  const { error: uploadError } = await supabase.storage
    .from("store-logos")
    .upload(path, body, { contentType: "image/jpeg", upsert: true });
  if (uploadError) throw uploadError;
  const { error: logoError } = await supabase
    .from("stores")
    .update({ logo_path: path })
    .eq("id", storeId);
  if (logoError) {
    await supabase.storage.from("store-logos").remove([path]);
    throw logoError;
  }
  return path;
}

/**
 * Aplica as mudanças de foto depois que o produto já existe (precisa do ID
 * para montar o caminho {store_id}/{product_id}/... no Storage).
 * Retorna uma mensagem de aviso se alguma foto falhar — o produto em si
 * já foi salvo, então não lançamos erro para não induzir cadastro duplicado.
 */
async function sendQueuedProductPhoto(
  storeId: string,
  productId: string,
  photo: QueuedProductPhoto,
): Promise<void> {
  const base64 = await FileSystem.readAsStringAsync(photo.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const { error: uploadError } = await supabase.storage
    .from("product-photos")
    .upload(photo.path, decode(base64), { contentType: "image/jpeg", upsert: true });
  if (uploadError) throw new Error(`envio do arquivo: ${uploadError.message}`);
  const { error: insertError } = await supabase.from("product_photos").insert({
    id: photo.id,
    store_id: storeId,
    product_id: productId,
    storage_path: photo.path,
    position: photo.position,
  });
  if (insertError && (insertError as { code?: string }).code !== "23505") {
    throw new Error(`registro da foto: ${insertError.message}`);
  }
}

async function syncProductPhotos(
  storeId: string,
  productId: string,
  changes?: ProductPhotoChanges,
): Promise<string | undefined> {
  const queuedPhotos = changes?.newPhotos ?? [];
  if (
    !changes ||
    (changes.newUris.length === 0 && queuedPhotos.length === 0 && changes.removed.length === 0)
  ) {
    return undefined;
  }
  try {
    if (changes.removed.length > 0) {
      const { error } = await supabase
        .from("product_photos")
        .delete()
        .in(
          "id",
          changes.removed.map((photo) => photo.id),
        );
      if (error) throw error;
      await supabase.storage
        .from("product-photos")
        .remove(changes.removed.map((photo) => photo.path));
      await Promise.all(
        changes.removed.map((photo) => removeCachedImage("product-photos", photo.path)),
      );
    }
    // Fotos da fila já têm ID e caminho: reenvio sobrescreve o mesmo
    // arquivo (upsert) e a linha duplicada é sucesso, nunca uma
    // segunda foto. Sem fila (chamada antiga), gera na hora.
    const photosToSend: QueuedProductPhoto[] =
      queuedPhotos.length > 0
        ? queuedPhotos
        : changes.newUris.map((uri, index) => {
            const id = createRequestId();
            return {
              id,
              path: `${storeId}/${productId}/${id}.jpg`,
              uri,
              position: changes.keptCount + index,
            };
          });
    for (const photo of photosToSend) {
      await sendQueuedProductPhoto(storeId, productId, photo);
    }
    return undefined;
  } catch (error) {
    // Inclui o motivo técnico no aviso: sem ele, uma migration pendente ou
    // uma policy recusando o upload viram um erro impossível de diagnosticar.
    const reason =
      error instanceof Error
        ? error.message
        : ((error as { message?: string })?.message ?? "erro desconhecido");
    const hint = /bucket not found|relation .*product_photos.* does not exist|schema cache/i.test(
      reason,
    )
      ? " Parece que a migration 0006 ainda não foi aplicada no Supabase."
      : "";
    return `O produto foi salvo, mas nem todas as fotos foram enviadas.${hint} Motivo: ${reason}`;
  }
}

/**
 * Sincronização das cópias públicas do catálogo (bucket catalog-photos,
 * migration 0011). O que está nesse bucket é público por definição; o
 * resto continua privado. Regras:
 * - ligar o catálogo copia logo + fotos dos produtos visíveis;
 * - salvar produto visível com catálogo ligado recopia as fotos dele
 *   (e apaga cópia de foto removida); ocultar apaga as cópias dele;
 * - desligar apaga todas as cópias da loja;
 * - falha aqui NUNCA desfaz o salvamento principal: vira aviso em
 *   português dizendo que o catálogo pode ficar desatualizado e que
 *   salvar/ligar de novo tenta outra vez.
 */
const CATALOG_BUCKET = "catalog-photos";

function errorReason(error: unknown): string {
  return error instanceof Error
    ? error.message
    : ((error as { message?: string })?.message ?? "erro desconhecido");
}

/** Migration 0011 ausente: coluna/bucket ainda não existem no Supabase. */
function isMissingCatalogSchema(error: unknown): boolean {
  const code = (error as { code?: string })?.code ?? "";
  const message = errorReason(error);
  return (
    code === "42703" ||
    code === "PGRST204" ||
    /column .* does not exist|schema cache|bucket not found/i.test(message)
  );
}

function catalogSyncWarning(error: unknown): string {
  const hint = isMissingCatalogSchema(error)
    ? " Parece que a migration 0011 ainda não foi aplicada no Supabase."
    : "";
  return `O catálogo pode ficar desatualizado porque as fotos públicas não sincronizaram.${hint} Salve de novo (ou desligue e ligue o catálogo) para tentar outra vez. Motivo: ${errorReason(error)}`;
}

function combineWarnings(...warnings: (string | undefined)[]): string | undefined {
  const present = warnings.filter((warning): warning is string => Boolean(warning));
  return present.length > 0 ? present.join(" ") : undefined;
}

/** Copia um arquivo privado (foto/logo) para a cópia pública, com upsert. */
async function copyPrivateFileToCatalog(
  privateBucket: string,
  privatePath: string,
  publicPath: string,
  cacheControl: string,
): Promise<void> {
  const signedUrl = await signedUrlFor(privateBucket, privatePath);
  if (!signedUrl) throw new Error(`não foi possível ler o arquivo ${privatePath}`);
  const response = await fetchWithTimeout(signedUrl);
  if (!response.ok) throw new Error(`download do arquivo falhou (${response.status})`);
  const body = await response.arrayBuffer();
  const { error } = await supabase.storage.from(CATALOG_BUCKET).upload(publicPath, body, {
    contentType: "image/jpeg",
    upsert: true,
    cacheControl,
  });
  if (error) throw error;
}

/** Lista recursiva dos arquivos públicos sob um prefixo (loja/produto). */
async function listCatalogFiles(prefix: string): Promise<string[]> {
  const files: string[] = [];
  const folders: string[] = [prefix];
  while (folders.length > 0) {
    const folder = folders.pop() as string;
    let offset = 0;
    for (;;) {
      const { data, error } = await supabase.storage
        .from(CATALOG_BUCKET)
        .list(folder, { limit: 1000, offset });
      if (error) throw error;
      const entries = data ?? [];
      entries.forEach((entry) => {
        // Pasta no Storage vem com id nulo; arquivo tem id.
        if (entry.id) files.push(`${folder}/${entry.name}`);
        else folders.push(`${folder}/${entry.name}`);
      });
      if (entries.length < 1000) break;
      offset += entries.length;
    }
  }
  return files;
}

async function removeCatalogFiles(paths: string[]): Promise<void> {
  for (let start = 0; start < paths.length; start += 100) {
    const { error } = await supabase.storage
      .from(CATALOG_BUCKET)
      .remove(paths.slice(start, start + 100));
    if (error) throw error;
  }
}

/** Apaga todas as cópias públicas sob o prefixo (produto ou loja). */
async function removeCatalogPrefix(prefix: string): Promise<void> {
  await removeCatalogFiles(await listCatalogFiles(prefix));
}

/** Executa cópias em lotes pequenos: rede móvel não aguenta tudo de uma vez. */
async function runCatalogCopies(copies: (() => Promise<void>)[]): Promise<void> {
  const failures: unknown[] = [];
  for (let start = 0; start < copies.length; start += 4) {
    const results = await Promise.allSettled(copies.slice(start, start + 4).map((copy) => copy()));
    results.forEach((result) => {
      if (result.status === "rejected") failures.push(result.reason);
    });
  }
  if (failures.length > 0) throw failures[0];
}

/** Logo pública acompanha a privada; sem logo, a cópia some. */
async function syncCatalogLogo(storeId: string, logoPath: string | null | undefined) {
  if (!logoPath) {
    await removeCatalogFiles([catalogLogoPath(storeId)]);
    return;
  }
  // Caminho fixo (logo.jpg) e trocável: cache curto para a troca aparecer.
  await copyPrivateFileToCatalog("store-logos", logoPath, catalogLogoPath(storeId), "3600");
}

/**
 * Fotos públicas de um produto: visível copia as atuais e apaga cópia
 * de foto removida; oculto apaga todas as cópias dele.
 */
async function syncCatalogProduct(
  storeId: string,
  productId: string,
  visibleInCatalog: boolean,
): Promise<void> {
  const prefix = catalogProductPrefix(storeId, productId);
  if (!visibleInCatalog) {
    await removeCatalogPrefix(prefix);
    return;
  }
  const { data: photoRows, error } = await supabase
    .from("product_photos")
    .select("storage_path")
    .eq("product_id", productId);
  if (error) throw error;
  const desired = new Map(
    (photoRows ?? []).map((row) => [
      catalogProductPhotoPath(storeId, productId, row.storage_path),
      row.storage_path,
    ]),
  );
  const existing = await listCatalogFiles(prefix);
  // Nome de arquivo único por foto: cópia é imutável, cache longo ok.
  await runCatalogCopies(
    [...desired.entries()].map(
      ([publicPath, privatePath]) =>
        () =>
          copyPrivateFileToCatalog("product-photos", privatePath, publicPath, "86400"),
    ),
  );
  await removeCatalogFiles(existing.filter((path) => !desired.has(path)));
}

/** Ao ligar: logo + fotos de todos os produtos visíveis, sem sobras. */
async function syncAllCatalogPhotos(
  storeId: string,
  logoPath: string | null | undefined,
): Promise<void> {
  const [productsResponse, photosResponse] = await Promise.all([
    supabase.from("products").select("id, visible_in_catalog").eq("store_id", storeId),
    supabase.from("product_photos").select("product_id, storage_path").eq("store_id", storeId),
  ]);
  if (productsResponse.error) throw productsResponse.error;
  if (photosResponse.error) throw photosResponse.error;
  const visibleIds = new Set(
    (productsResponse.data ?? [])
      .filter((row) => row.visible_in_catalog !== false)
      .map((row) => row.id),
  );
  const desired = new Map<string, { bucket: string; privatePath: string; cache: string }>();
  if (logoPath) {
    desired.set(catalogLogoPath(storeId), {
      bucket: "store-logos",
      privatePath: logoPath,
      cache: "3600",
    });
  }
  (photosResponse.data ?? [])
    .filter((row) => visibleIds.has(row.product_id))
    .forEach((row) => {
      desired.set(catalogProductPhotoPath(storeId, row.product_id, row.storage_path), {
        bucket: "product-photos",
        privatePath: row.storage_path,
        cache: "86400",
      });
    });
  const existing = await listCatalogFiles(catalogStorePrefix(storeId));
  await runCatalogCopies(
    [...desired.entries()].map(
      ([publicPath, source]) =>
        () =>
          copyPrivateFileToCatalog(source.bucket, source.privatePath, publicPath, source.cache),
    ),
  );
  await removeCatalogFiles(existing.filter((path) => !desired.has(path)));
}

/**
 * Grava visible_in_catalog depois do save_product (a RPC não conhece a
 * coluna). Falha vira aviso: o produto já salvou e não pode sumir por
 * causa do interruptor do catálogo.
 */
async function saveProductCatalogVisibility(
  storeId: string,
  productId: string,
  visibleInCatalog: boolean,
): Promise<string | undefined> {
  const { data, error } = await supabase
    .from("products")
    .update({ visible_in_catalog: visibleInCatalog })
    .eq("id", productId)
    .eq("store_id", storeId)
    .select("id");
  if (!error && data?.length) return undefined;
  const hint =
    error && isMissingCatalogSchema(error)
      ? " Parece que a migration 0011 ainda não foi aplicada no Supabase."
      : "";
  return `O produto foi salvo, mas a opção de mostrar no catálogo não foi gravada.${hint} Salve o produto de novo para tentar outra vez.`;
}

/**
 * Grava os códigos de barras (produto + variantes) depois do
 * save_product, que não conhece as colunas da migration 0012.
 * Sem código informado e sem migration, silêncio; com código e sem
 * migration, aviso nomeando a 0012. Duplicidade que escapou da
 * conferência na tela vira aviso (o produto já salvou).
 */
async function saveProductBarcodes(
  storeId: string,
  productId: string,
  product: ProductInput,
): Promise<string | undefined> {
  const productBarcode = product.barcode?.trim() || null;
  const variantBarcodes = product.variants.map((variant) => ({
    label: variant.label,
    barcode: variant.barcode?.trim() || null,
  }));
  const wantsBarcode =
    productBarcode !== null || variantBarcodes.some((variant) => variant.barcode !== null);
  try {
    const { error } = await supabase
      .from("products")
      .update({ barcode: productBarcode })
      .eq("id", productId)
      .eq("store_id", storeId);
    if (error) throw error;
    for (const variant of variantBarcodes) {
      const { error: variantError } = await supabase
        .from("product_variants")
        .update({ barcode: variant.barcode })
        .eq("product_id", productId)
        .eq("store_id", storeId)
        .eq("label", variant.label);
      if (variantError) throw variantError;
    }
    return undefined;
  } catch (error) {
    if (!wantsBarcode && isMissingCatalogSchema(error)) return undefined;
    const code = (error as { code?: string })?.code ?? "";
    if (code === "23505") {
      return "O produto foi salvo, mas o código de barras não: ele já está em uso em outro produto ou tamanho desta loja. Edite o produto e use outro código.";
    }
    const hint = isMissingCatalogSchema(error)
      ? " Parece que a migration 0012 (código de barras) ainda não foi aplicada no Supabase."
      : "";
    return `O produto foi salvo, mas o código de barras não foi gravado.${hint} Salve o produto de novo para tentar outra vez.`;
  }
}

/**
 * Depois de salvar o produto: com catálogo ligado, sincroniza as
 * cópias públicas dele; oculto apaga as cópias mesmo com catálogo
 * desligado (sobra de um desligar que falhou não fica pública).
 * Bucket ausente com catálogo desligado é silêncio (migration
 * pendente não vira aviso em todo salvamento); o resto vira aviso.
 */
async function syncCatalogAfterProductSave(
  storeId: string,
  productId: string,
  visibleInCatalog: boolean,
  catalogEnabled: boolean,
  visibilityWarning: string | undefined,
): Promise<string | undefined> {
  if (visibleInCatalog && !catalogEnabled) return undefined;
  // Visibilidade não gravada e produto "visível": não copiar foto para
  // o bucket público sem saber o que o banco diz.
  if (visibleInCatalog && visibilityWarning) return undefined;
  try {
    await syncCatalogProduct(storeId, productId, visibleInCatalog);
    return undefined;
  } catch (error) {
    if (!catalogEnabled && isMissingCatalogSchema(error)) return undefined;
    return catalogSyncWarning(error);
  }
}

/**
 * Salva o produto (criar com productId null, editar com o id) e tudo
 * que acompanha o salvamento: visibilidade no catálogo, códigos de
 * barras, fotos e cópias públicas. Falha nessas etapas vira aviso
 * combinado — o produto já salvou e não pode ser cadastrado de novo
 * por causa delas. Retorna undefined sem aviso (ou sem id devolvido
 * pela RPC ao criar, caso em que nada mais é tentado).
 */
async function saveProductWithWarnings(
  storeId: string,
  productId: string | null,
  product: ProductInput,
  catalogEnabled: boolean,
  newProductId?: string,
): Promise<string | undefined> {
  const base = {
    p_store_id: storeId,
    p_product_id: productId,
    p_name: product.name,
    p_category: product.category,
    p_price: product.price,
    p_cost: product.cost,
    p_stock: product.stock,
    p_low_stock_at: product.lowStockAt,
    p_color: product.color ?? null,
    p_variants: product.variants.map((variant) => ({
      id: variant.id || null,
      label: variant.label,
      stock: variant.stock,
    })),
  };
  // Criação local-first manda o ID gerado no aparelho (migration
  // 0014): reenvio atualiza o mesmo produto. Sem a 0014, criar vira
  // conflito visível nomeando a migration — criar pela assinatura
  // antiga duplicaria o produto num reenvio depois de timeout.
  // Edição usa a assinatura de sempre e não depende da 0014.
  const { data: savedProductId, error } =
    productId === null && newProductId
      ? await supabase.rpc("save_product", { ...base, p_new_product_id: newProductId })
      : await supabase.rpc("save_product", base);
  if (error && productId === null && newProductId && isMissingOfflineSchema(error)) {
    throw new Error(
      "Falta aplicar a migration 0014 no Supabase para sincronizar produtos cadastrados no aparelho.",
    );
  }
  if (error) throw error;
  const savedId = productId ?? newProductId ?? savedProductId;
  if (!savedId) return undefined;
  const visibilityWarning = await saveProductCatalogVisibility(
    storeId,
    savedId,
    product.visibleInCatalog,
  );
  const barcodeWarning = await saveProductBarcodes(storeId, savedId, product);
  const photoWarning = await syncProductPhotos(storeId, savedId, product.photoChanges);
  const catalogWarning = await syncCatalogAfterProductSave(
    storeId,
    savedId,
    product.visibleInCatalog,
    catalogEnabled,
    visibilityWarning,
  );
  return combineWarnings(visibilityWarning, barcodeWarning, photoWarning, catalogWarning);
}

/** Itens da venda no formato das RPCs create_sale_items/update_sale_items. */
function saleItemsPayload(sale: Pick<Sale, "items">) {
  return sale.items.map((item) => ({
    product_id: item.productId,
    variant_id: item.variantId ?? null,
    quantity: item.quantity,
    unit_price: item.unitPrice,
  }));
}

/** Cliente no formato da tabela customers (insert e update iguais). */
function customerPayload(customer: Omit<Customer, "id">) {
  return {
    name: customer.name.trim(),
    phone: customer.phone?.trim() || null,
    notes: customer.notes?.trim() || null,
  };
}

/** Update/delete de cliente sem linha afetada: não é desta loja. */
function assertCustomerFound(rows: readonly unknown[] | null) {
  if (!rows?.length) throw new Error("Cliente não encontrado nesta loja.");
}

/** Valida a configuração do catálogo antes de gravar (erro em português). */
function validateCatalogSettings(settings: CatalogSettings): {
  slug: string;
  phoneDigits: string | null;
} {
  const slug = settings.slug.trim();
  // Ligar sem apelido válido não salva nada: a Conta já explica
  // antes, aqui é a garantia para nenhum caminho ligar quebrado.
  if (settings.catalogEnabled || slug) {
    const slugError = validateCatalogSlug(slug);
    if (slugError) throw new Error(slugError);
  }
  const phoneError = validateCatalogPhone(settings.catalogWhatsapp);
  if (phoneError) throw new Error(phoneError);
  return { slug, phoneDigits: normalizeCatalogPhone(settings.catalogWhatsapp) ?? null };
}

/** Erro ao gravar o catálogo, traduzido sem vazar detalhe do banco. */
function catalogSettingsError(error: unknown): Error {
  const code = (error as { code?: string })?.code ?? "";
  if (code === "23505") {
    // Unicidade do banco: sem revelar de quem é o apelido.
    return new Error("Esse apelido já está em uso, tenta outro.");
  }
  if (isMissingCatalogSchema(error)) {
    return new Error(
      "O catálogo ainda não está disponível: falta aplicar a migration 0011 no Supabase.",
    );
  }
  if (code === "23514") {
    return new Error(
      "Confira o apelido: só letras minúsculas, números e hífen, de 3 a 30 caracteres.",
    );
  }
  return error instanceof Error ? error : new Error(errorReason(error));
}

/**
 * Cache local dos dados da loja (AsyncStorage), um por loja. Em rede
 * lenta/dados móveis, a tela abre instantaneamente com a última cópia
 * conhecida e atualiza em segundo plano, em vez de esperar todas as
 * consultas. URLs assinadas de fotos NÃO são persistidas (expiram em
 * 1h): só os caminhos. A imagem em si fica no cache local do aparelho
 * (lib/imageCache, chave bucket+caminho), então offline ela abre do
 * arquivo, sem depender da URL.
 */
const STORE_CACHE_PREFIX = "vitrine-facil-store-cache:";
const SESSION_CACHE_KEY = "vitrine-facil-session-cache";

function stripSignedUrls(data: StoreData): StoreData {
  return {
    ...data,
    products: data.products.map((product) => ({
      ...product,
      photos: product.photos.map((photo) => ({ ...photo, url: undefined })),
    })),
  };
}

async function readStoreCache(storeId: string): Promise<StoreData | undefined> {
  try {
    const raw = await AsyncStorage.getItem(`${STORE_CACHE_PREFIX}${storeId}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as StoreData;
    if (!Array.isArray(parsed.products) || !Array.isArray(parsed.sales)) return undefined;
    // Cache de versão antiga do app pode não ter items[] nas vendas.
    parsed.sales = parsed.sales.map((sale) => ({
      ...sale,
      items:
        sale.items ??
        (sale.productId
          ? [
              {
                productId: sale.productId,
                variantId: sale.variantId ?? null,
                variantLabel: sale.variantLabel ?? null,
                quantity: sale.quantity,
                unitPrice: sale.quantity > 0 ? sale.total / sale.quantity : sale.total,
                total: sale.total,
              },
            ]
          : []),
      payments: sale.payments ?? [],
    }));
    parsed.entries = parsed.entries ?? [];
    parsed.customers = parsed.customers ?? [];
    // Cache anterior ao catálogo: produto nasce visível (padrão do banco).
    parsed.products = parsed.products.map((product) => ({
      ...product,
      visibleInCatalog: product.visibleInCatalog !== false,
      // Cache anterior ao código de barras: nasce sem código.
      barcode: product.barcode ?? null,
      variants: sortVariantsBySize(
        (product.variants ?? []).map((variant) => ({
          ...variant,
          barcode: variant.barcode ?? null,
        })),
      ),
    }));
    return parsed;
  } catch {
    return undefined;
  }
}

async function writeStoreCache(storeId: string, data: StoreData): Promise<void> {
  try {
    await AsyncStorage.setItem(
      `${STORE_CACHE_PREFIX}${storeId}`,
      JSON.stringify(stripSignedUrls(data)),
    );
  } catch {
    // Cache é otimização: falhar ao gravar não pode quebrar o refresh.
  }
}

type SessionCache = { user: User; stores: Store[]; activeStoreId?: string };

async function readSessionCache(userId: string): Promise<SessionCache | undefined> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as SessionCache;
    if (parsed.user?.id !== userId || !Array.isArray(parsed.stores)) return undefined;
    // Cache anterior ao catálogo: padrões seguros (desligado) até o
    // refresh em segundo plano trazer os valores reais.
    parsed.stores = parsed.stores.map((store) => ({
      ...store,
      slug: store.slug ?? null,
      catalogEnabled: store.catalogEnabled === true,
      catalogWhatsapp: store.catalogWhatsapp ?? null,
      catalogStockDisplay: normalizeCatalogStockDisplay(store.catalogStockDisplay),
      plan: store.plan ?? "pro",
    }));
    return parsed;
  } catch {
    return undefined;
  }
}

async function writeSessionCache(cache: SessionCache): Promise<void> {
  try {
    await AsyncStorage.setItem(
      SESSION_CACHE_KEY,
      JSON.stringify({
        ...cache,
        // logoUrl é assinada e expira: persiste só o caminho.
        stores: cache.stores.map((store) => ({ ...store, logoUrl: undefined })),
      }),
    );
  } catch {
    // Idem: cache não pode quebrar o fluxo principal.
  }
}

/**
 * Logout: apaga cache de sessão, de todas as lojas e das imagens
 * (logo/fotos) deste aparelho — outro usuário não vê imagem da loja
 * anterior, e o espaço volta.
 */
async function clearLocalCaches(): Promise<void> {
  await clearImageCache();
  try {
    const keys = await AsyncStorage.getAllKeys();
    const cacheKeys = keys.filter(
      (key) => key.startsWith(STORE_CACHE_PREFIX) || key === SESSION_CACHE_KEY,
    );
    if (cacheKeys.length > 0) await AsyncStorage.multiRemove(cacheKeys);
  } catch {
    // Sem cache para limpar, o logout segue normalmente.
  }
}

type SaleItemRow = {
  product_id: string;
  variant_id?: string | null;
  variant_label?: string | null;
  quantity: number;
  unit_price: number | string;
  total: number | string;
};

/**
 * Carrega todos os dados da loja. Todas as consultas independentes vão
 * num único Promise.all (antes eram lotes sequenciais: em dados móveis
 * cada ida e volta custava segundos). Itens vêm embutidos nas vendas,
 * colunas são explícitas e agrupamentos usam Map.
 */
type ProductRow = {
  id: string;
  name: string;
  category: string;
  price: number | string;
  cost: number | string;
  stock: number;
  low_stock_at: number;
  color: string | null;
  size: string | null;
  visible_in_catalog?: boolean | null;
  barcode?: string | null;
};

/**
 * Produtos com a coluna do catálogo; sem a migration 0011 a consulta
 * nova falha e cai para a antiga (visible_in_catalog vira o padrão
 * ligado). App novo em banco antigo não quebra — o catálogo só não
 * liga. Se a consulta antiga também falhar, é erro de verdade
 * (rede/permissão) e ele sobe.
 */
async function loadProductRows(
  storeId: string,
): Promise<{ data: ProductRow[] | null; error: unknown }> {
  // Cascata de tolerância: código de barras (0012) -> catálogo (0011)
  // -> colunas originais. App novo em banco antigo não quebra; o
  // recurso da migration pendente só não liga.
  const attempts = [
    "id, name, category, price, cost, stock, low_stock_at, color, size, visible_in_catalog, barcode",
    "id, name, category, price, cost, stock, low_stock_at, color, size, visible_in_catalog",
    "id, name, category, price, cost, stock, low_stock_at, color, size",
  ];
  let lastError: unknown = null;
  for (const columns of attempts) {
    const result = await supabase
      .from("products")
      .select(columns)
      .eq("store_id", storeId)
      .order("created_at");
    if (!result.error) return { data: result.data as unknown as ProductRow[], error: null };
    lastError = result.error;
  }
  return { data: null, error: lastError };
}

/** Variações com código (0012); sem a migration, cai para as colunas antigas. */
async function loadVariantRows(storeId: string) {
  const withBarcode = await supabase
    .from("product_variants")
    .select("id, product_id, label, stock, barcode")
    .eq("store_id", storeId)
    .order("created_at");
  if (!withBarcode.error) return withBarcode;
  return supabase
    .from("product_variants")
    .select("id, product_id, label, stock")
    .eq("store_id", storeId)
    .order("created_at");
}

async function loadStoreData(storeId: string): Promise<StoreData> {
  const [
    productsResponse,
    salesResponse,
    entriesResponse,
    variantsResponse,
    photosResponse,
    customersResponse,
    paymentsResponse,
  ] = await Promise.all([
    loadProductRows(storeId),
    supabase
      .from("sales")
      .select(
        "id, total, payment, date, customer_id, due_date, amount_paid, sale_items(product_id, variant_id, variant_label, quantity, unit_price, total)",
      )
      .eq("store_id", storeId)
      .order("date", { ascending: false }),
    supabase
      .from("finance_entries")
      .select("id, type, description, amount, date, sale_id")
      .eq("store_id", storeId)
      .order("date", { ascending: false }),
    loadVariantRows(storeId),
    supabase
      .from("product_photos")
      .select("id, product_id, storage_path, position")
      .eq("store_id", storeId)
      .order("position")
      .order("created_at"),
    supabase
      .from("customers")
      .select("id, name, phone, notes")
      .eq("store_id", storeId)
      .order("name"),
    supabase
      .from("sale_payments")
      .select("id, sale_id, amount, method, paid_at")
      .eq("store_id", storeId)
      .order("paid_at"),
  ]);
  if (productsResponse.error) throw productsResponse.error;
  if (salesResponse.error) throw salesResponse.error;
  if (entriesResponse.error) throw entriesResponse.error;
  // Tolerância a migrations pendentes, como antes: sem a tabela, a
  // parte correspondente carrega vazia e o restante funciona.
  const variantRows = variantsResponse.error ? [] : (variantsResponse.data ?? []);
  const photoRows = photosResponse.error ? [] : (photosResponse.data ?? []);
  const customerRows = customersResponse.error ? [] : (customersResponse.data ?? []);
  const paymentRows = paymentsResponse.error ? [] : (paymentsResponse.data ?? []);

  const signedUrls = new Map<string, string>();
  const pathsToSign: string[] = [];
  photoRows.forEach((row) => {
    const cached = cachedSignedUrl("product-photos", row.storage_path);
    if (cached) signedUrls.set(row.storage_path, cached);
    else pathsToSign.push(row.storage_path);
  });
  if (pathsToSign.length > 0) {
    const { data: signed } = await supabase.storage
      .from("product-photos")
      .createSignedUrls(pathsToSign, SIGNED_URL_TTL_SECONDS);
    signed?.forEach((item) => {
      if (item.path && item.signedUrl) {
        signedUrls.set(item.path, item.signedUrl);
        rememberSignedUrl("product-photos", item.path, item.signedUrl);
      }
    });
  }

  const variantsByProduct = new Map<string, ProductVariant[]>();
  variantRows.forEach((variant) => {
    const list = variantsByProduct.get(variant.product_id) ?? [];
    list.push({
      id: variant.id,
      label: variant.label,
      stock: variant.stock,
      barcode: (variant as { barcode?: string | null }).barcode ?? null,
    });
    variantsByProduct.set(variant.product_id, list);
  });
  const photosByProduct = new Map<string, ProductPhoto[]>();
  photoRows.forEach((photo) => {
    const list = photosByProduct.get(photo.product_id) ?? [];
    list.push({
      id: photo.id,
      path: photo.storage_path,
      position: photo.position,
      url: signedUrls.get(photo.storage_path),
    });
    photosByProduct.set(photo.product_id, list);
  });
  const paymentsBySale = new Map<string, SalePayment[]>();
  paymentRows.forEach((payment) => {
    const list = paymentsBySale.get(payment.sale_id) ?? [];
    list.push({
      id: payment.id,
      amount: Number(payment.amount),
      method: payment.method,
      paidAt: payment.paid_at,
    });
    paymentsBySale.set(payment.sale_id, list);
  });

  const products = (productsResponse.data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    price: Number(row.price),
    cost: Number(row.cost),
    stock: row.stock,
    lowStockAt: row.low_stock_at,
    color: row.color,
    size: row.size,
    // Tamanhos do menor para o maior em todo o app (detalhe, venda,
    // etiquetas): ordena uma vez, no carregamento.
    variants: sortVariantsBySize(variantsByProduct.get(row.id) ?? []),
    photos: photosByProduct.get(row.id) ?? [],
    visibleInCatalog: row.visible_in_catalog !== false,
    barcode: row.barcode ?? null,
  }));
  const customers = customerRows.map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    notes: row.notes,
  }));
  const sales = (salesResponse.data ?? []).map((row) => {
    const itemRows = (row.sale_items ?? []) as SaleItemRow[];
    const items: SaleItem[] = itemRows.map((item) => ({
      productId: item.product_id,
      variantId: item.variant_id ?? null,
      variantLabel: item.variant_label ?? null,
      quantity: item.quantity,
      unitPrice: Number(item.unit_price),
      total: Number(item.total),
    }));
    const first = items[0];
    return {
      id: row.id,
      items,
      productId: first?.productId ?? "",
      variantId: first?.variantId ?? null,
      variantLabel: first?.variantLabel ?? null,
      quantity: items.reduce((sum, item) => sum + item.quantity, 0) || 1,
      total: Number(row.total),
      payment: row.payment,
      date: row.date,
      customerId: row.customer_id ?? null,
      dueDate: row.due_date ?? null,
      amountPaid: Number(row.amount_paid ?? row.total),
      payments: paymentsBySale.get(row.id) ?? [],
    };
  });
  const entries = (entriesResponse.data ?? []).map((row) => ({
    id: row.id,
    type: row.type as "income" | "expense",
    description: row.description === "Pagamento de fiado" ? "Pagamento a prazo" : row.description,
    amount: Number(row.amount),
    date: row.date,
    saleId: row.sale_id,
  }));
  // Pré-carrega TODAS as fotos em segundo plano (não só a capa que a
  // lista exibe): detalhe offline mostra a galeria inteira.
  void prefetchCachedImages(
    products.flatMap((product) =>
      product.photos.map((photo) => ({
        bucket: "product-photos",
        path: photo.path,
        remoteUrl: photo.url,
      })),
    ),
  );
  return { products, sales, entries, customers };
}

type StoreRow = {
  id: string;
  owner_id: string;
  name: string;
  logo_path?: string | null;
  slug?: string | null;
  catalog_enabled?: boolean | null;
  catalog_whatsapp?: string | null;
  catalog_stock_display?: string | null;
  plan?: string | null;
  whatsapp_photo_share_month?: string | null;
  whatsapp_photo_share_count?: number | null;
};

/**
 * Lojas do usuário com as colunas do catálogo; sem a migration 0011 a
 * consulta nova falha e cai para a antiga, com padrões seguros
 * (catálogo desligado, catalogAvailable=false para a Conta explicar
 * por que não liga). Erro nas duas consultas é erro de verdade e sobe.
 */
async function loadMemberStores(
  userId: string,
): Promise<{ rows: StoreRow[]; catalogAvailable: boolean }> {
  const query = (columns: string) =>
    supabase.from("store_members").select(`store_id, stores(${columns})`).eq("user_id", userId);
  let response = await query(
    "id, owner_id, name, logo_path, slug, catalog_enabled, catalog_whatsapp, catalog_stock_display, plan, whatsapp_photo_share_month, whatsapp_photo_share_count",
  );
  let catalogAvailable = true;
  if (response.error) {
    response = await query(
      "id, owner_id, name, logo_path, slug, catalog_enabled, catalog_whatsapp, catalog_stock_display",
    );
  }
  if (response.error) {
    response = await query("id, owner_id, name, logo_path");
    catalogAvailable = false;
  }
  if (response.error) throw response.error;
  const rows = ((response.data ?? []) as { stores?: StoreRow | StoreRow[] | null }[]).flatMap(
    (row) => {
      const store = Array.isArray(row.stores) ? row.stores[0] : row.stores;
      return store ? [store] : [];
    },
  );
  return { rows, catalogAvailable };
}

async function loadUser(userId: string): Promise<{ user?: User; stores: Store[] }> {
  const [profileResponse, memberStores] = await Promise.all([
    supabase.from("profiles").select("id, name, email").eq("id", userId).single(),
    loadMemberStores(userId),
  ]);
  if (profileResponse.error) throw profileResponse.error;
  const stores: Store[] = memberStores.rows.map((store) => ({
    id: store.id,
    userId: store.owner_id,
    name: store.name,
    logoPath: store.logo_path,
    slug: store.slug ?? null,
    catalogEnabled: store.catalog_enabled === true,
    catalogWhatsapp: store.catalog_whatsapp ?? null,
    catalogStockDisplay: normalizeCatalogStockDisplay(store.catalog_stock_display),
    catalogAvailable: memberStores.catalogAvailable,
    plan: store.plan === undefined ? "pro" : normalizePlan(store.plan),
    whatsappPhotoShareMonth: store.whatsapp_photo_share_month ?? null,
    whatsappPhotoShareCount: store.whatsapp_photo_share_count ?? 0,
  }));
  const storesWithUrls = await Promise.all(
    stores.map(async (store) => {
      if (!store.logoPath) return store;
      const logoUrl = await signedUrlFor("store-logos", store.logoPath);
      return { ...store, logoUrl };
    }),
  );
  void prefetchCachedImages(
    storesWithUrls
      .filter((store) => store.logoPath)
      .map((store) => ({
        bucket: "store-logos",
        path: store.logoPath as string,
        remoteUrl: store.logoUrl,
      })),
  );
  return { user: profileResponse.data, stores: storesWithUrls };
}

/** Cache de sessão + dados da loja ativa, para abrir sem esperar a rede. */
async function readCachedSessionAndData(
  userId: string,
): Promise<{ session: SessionCache; data?: StoreData } | undefined> {
  const session = await readSessionCache(userId);
  if (!session) return undefined;
  const data = session.activeStoreId ? await readStoreCache(session.activeStoreId) : undefined;
  return { session, data };
}

/**
 * Usuário provisório a partir da sessão de autenticação: permite entrar
 * no app na hora (login/abertura) sem esperar perfil, lojas e dados —
 * em dados móveis isso era a maior espera. O refresh em segundo plano
 * substitui pelos dados reais assim que a rede responde.
 */
function provisionalUser(sessionUser: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}): User {
  const email = sessionUser.email ?? "";
  const metadataName = sessionUser.user_metadata?.name;
  return {
    id: sessionUser.id,
    email,
    name:
      typeof metadataName === "string" && metadataName.trim()
        ? metadataName
        : email.split("@")[0] || "Usuário",
  };
}

/**
 * Local-first: aplicação otimista. As operações da fila são aplicadas
 * sobre a cópia local (cache ou dados recém-baixados) para a tela
 * mostrar o resultado na hora, online ou offline. Quando o servidor
 * confirma, a operação sai da fila e o refresh traz a versão oficial.
 * Conflito continua aplicado até a usuária descartar ou corrigir: a
 * edição local não some sozinha.
 */
type OverlayState = {
  products: Product[];
  sales: Sale[];
  entries: FinanceEntry[];
  customers: Customer[];
};

/**
 * Flags de uma operação aplicada: pendingSync é o fato interno (há
 * fila), pending é o selo visível — que só aparece offline, em falha,
 * em conflito ou depois do limiar de transparência. Bloqueios de
 * edição usam pendingSync; selos usam pending.
 */
function pendingFlags(operation: OutboxOperation, isOnline: boolean) {
  return {
    pendingSync: true,
    pending: isOperationVisible(operation, Date.now(), isOnline),
  };
}

function overlayCustomer(state: OverlayState, operation: OutboxOperation, isOnline: boolean) {
  const customer = operation.payload.customer as Customer;
  const existing = state.customers.find((item) => item.id === customer.id);
  if (existing) Object.assign(existing, customer, pendingFlags(operation, isOnline));
  else state.customers.push({ ...customer, ...pendingFlags(operation, isOnline) });
}

function overlayCustomerUpdate(state: OverlayState, operation: OutboxOperation, isOnline: boolean) {
  const customer = operation.payload.customer as Customer;
  const existing = state.customers.find((item) => item.id === customer.id);
  if (existing) Object.assign(existing, customer, pendingFlags(operation, isOnline));
}

function overlayCustomerDelete(state: OverlayState, operation: OutboxOperation) {
  const customerId = String(operation.payload.customerId);
  state.customers = state.customers.filter((item) => item.id !== customerId);
  // Como no servidor: vendas do cliente ficam, sem cliente vinculado.
  state.sales.forEach((sale) => {
    if (sale.customerId === customerId) sale.customerId = null;
  });
}

function adjustStock(state: OverlayState, items: SaleItem[], sign: 1 | -1) {
  items.forEach((item) => {
    const product = state.products.find((candidate) => candidate.id === item.productId);
    if (!product) return;
    product.stock += sign * item.quantity;
    const variant = product.variants.find((candidate) => candidate.id === item.variantId);
    if (variant) variant.stock += sign * item.quantity;
  });
}

function overlaySale(state: OverlayState, operation: OutboxOperation, isOnline: boolean) {
  const sale = operation.payload.sale as Sale;
  const existing = state.sales.find((item) => item.id === sale.id);
  if (existing) {
    // Reaplicação (limiar de visibilidade/refresh): só as flags, o
    // estoque já foi baixado na primeira aplicação.
    Object.assign(existing, pendingFlags(operation, isOnline));
    return;
  }
  state.sales.unshift({
    ...sale,
    payments: [...sale.payments],
    ...pendingFlags(operation, isOnline),
  });
  adjustStock(state, sale.items, -1);
  if (sale.payment.toLowerCase() !== "fiado") {
    state.entries.unshift({
      id: `local:${operation.id}`,
      type: "income",
      description: "Venda registrada",
      amount: sale.total,
      date: sale.date,
      saleId: sale.id,
      ...pendingFlags(operation, isOnline),
    });
  }
}

function overlaySaleUpdate(state: OverlayState, operation: OutboxOperation, isOnline: boolean) {
  const sale = operation.payload.sale as Sale;
  const existing = state.sales.find((item) => item.id === sale.id);
  if (!existing) return;
  // Estoque acompanha a diferença entre itens antigos e novos; na
  // reaplicação os itens já são os novos e a diferença é zero.
  adjustStock(state, existing.items, 1);
  adjustStock(state, sale.items, -1);
  const payments = existing.payments;
  Object.assign(existing, sale, { payments }, pendingFlags(operation, isOnline));
  // Receita vinculada acompanha a forma de pagamento editada.
  const linked = state.entries.find(
    (entry) => entry.saleId === sale.id && !entry.id.startsWith("local:"),
  );
  const isFiado = sale.payment.toLowerCase() === "fiado";
  if (linked && isFiado) {
    state.entries = state.entries.filter((entry) => entry.id !== linked.id);
  } else if (linked) {
    linked.amount = sale.total;
    linked.date = sale.date;
    Object.assign(linked, pendingFlags(operation, isOnline));
  } else if (!isFiado && !state.entries.some((entry) => entry.id === `local:${operation.id}`)) {
    state.entries.unshift({
      id: `local:${operation.id}`,
      type: "income",
      description: "Venda registrada",
      amount: sale.total,
      date: sale.date,
      saleId: sale.id,
      ...pendingFlags(operation, isOnline),
    });
  }
}

function overlaySaleDelete(state: OverlayState, operation: OutboxOperation) {
  const saleId = String(operation.payload.saleId);
  const existing = state.sales.find((item) => item.id === saleId);
  if (!existing) return;
  adjustStock(state, existing.items, 1);
  state.sales = state.sales.filter((item) => item.id !== saleId);
  state.entries = state.entries.filter((entry) => entry.saleId !== saleId);
}

function overlaySalePayment(state: OverlayState, operation: OutboxOperation, isOnline: boolean) {
  const payload = operation.payload;
  const sale = state.sales.find((item) => item.id === payload.saleId);
  if (!sale) return;
  const existingPayment = sale.payments.find((payment) => payment.id === operation.id);
  if (existingPayment) {
    Object.assign(existingPayment, pendingFlags(operation, isOnline));
    const entry = state.entries.find((item) => item.id === `local:${operation.id}`);
    if (entry) Object.assign(entry, pendingFlags(operation, isOnline));
    return;
  }
  const amount = Number(payload.amount);
  sale.amountPaid = Math.round((sale.amountPaid + amount) * 100) / 100;
  sale.payments.push({
    id: operation.id,
    amount,
    method: String(payload.method),
    paidAt: String(payload.paidAt),
    ...pendingFlags(operation, isOnline),
  });
  state.entries.unshift({
    id: `local:${operation.id}`,
    type: "income",
    description: "Pagamento a prazo",
    amount,
    date: String(payload.paidAt),
    saleId: sale.id,
    ...pendingFlags(operation, isOnline),
  });
}

function overlayFinanceEntry(state: OverlayState, operation: OutboxOperation, isOnline: boolean) {
  const entry = operation.payload.entry as FinanceEntry;
  const existing = state.entries.find((item) => item.id === entry.id);
  if (existing) Object.assign(existing, entry, pendingFlags(operation, isOnline));
  else state.entries.unshift({ ...entry, ...pendingFlags(operation, isOnline) });
}

function overlayFinanceEntryUpdate(
  state: OverlayState,
  operation: OutboxOperation,
  isOnline: boolean,
) {
  const entry = operation.payload.entry as FinanceEntry;
  const existing = state.entries.find((item) => item.id === entry.id);
  if (existing) Object.assign(existing, entry, pendingFlags(operation, isOnline));
}

function overlayFinanceEntryDelete(state: OverlayState, operation: OutboxOperation) {
  const entryId = String(operation.payload.entryId);
  state.entries = state.entries.filter((item) => item.id !== entryId);
}

function overlayProduct(state: OverlayState, operation: OutboxOperation, isOnline: boolean) {
  const product = operation.payload.product as Product;
  const next: Product = {
    ...product,
    variants: product.variants.map((variant) => ({ ...variant })),
    photos: product.photos.map((photo) => ({ ...photo })),
    ...pendingFlags(operation, isOnline),
  };
  const index = state.products.findIndex((item) => item.id === product.id);
  if (index >= 0) state.products[index] = next;
  else state.products.push(next);
}

function overlayProductDelete(state: OverlayState, operation: OutboxOperation) {
  const productId = String(operation.payload.productId);
  state.products = state.products.filter((item) => item.id !== productId);
}

/** Loja/catálogo/logo não moram no StoreData: overlay nas lojas. */
function overlayStoreOperation(store: Store, operation: OutboxOperation, isOnline: boolean): Store {
  if (operation.storeId !== store.id) return store;
  const flags = pendingFlags(operation, isOnline);
  if (operation.type === "store_name") {
    return { ...store, name: String(operation.payload.name), ...flags };
  }
  if (operation.type === "store_logo") {
    return {
      ...store,
      logoPath: String(operation.payload.logoPath),
      logoUrl: String(operation.payload.logoUri),
      ...flags,
    };
  }
  if (operation.type === "catalog_settings") {
    const settings = operation.payload.settings as CatalogSettings;
    return {
      ...store,
      slug: settings.slug.trim() || null,
      catalogEnabled: settings.catalogEnabled,
      catalogWhatsapp: normalizeCatalogPhone(settings.catalogWhatsapp) ?? null,
      catalogStockDisplay: settings.catalogStockDisplay,
      ...flags,
    };
  }
  return store;
}

function applyStoreOverlay(
  stores: Store[],
  operations: OutboxOperation[],
  isOnline: boolean,
): Store[] {
  if (operations.length === 0) return stores;
  return stores.map((store) =>
    [...operations]
      .sort((a, b) => a.createdAt - b.createdAt)
      .reduce((current, operation) => overlayStoreOperation(current, operation, isOnline), store),
  );
}

const OVERLAY_BY_TYPE: Record<
  OutboxOperation["type"],
  (state: OverlayState, operation: OutboxOperation, isOnline: boolean) => void
> = {
  customer: overlayCustomer,
  sale: overlaySale,
  sale_payment: overlaySalePayment,
  finance_entry: overlayFinanceEntry,
  product: overlayProduct,
  product_delete: overlayProductDelete,
  customer_update: overlayCustomerUpdate,
  customer_delete: overlayCustomerDelete,
  sale_update: overlaySaleUpdate,
  sale_delete: overlaySaleDelete,
  finance_entry_update: overlayFinanceEntryUpdate,
  finance_entry_delete: overlayFinanceEntryDelete,
  // Loja mora fora do StoreData (applyStoreOverlay).
  store_name: () => undefined,
  store_logo: () => undefined,
  catalog_settings: () => undefined,
};

function applyPendingOverlay(
  data: StoreData,
  operations: OutboxOperation[],
  isOnline: boolean,
): StoreData {
  if (operations.length === 0) return data;
  const state: OverlayState = {
    products: data.products.map((product) => ({
      ...product,
      variants: product.variants.map((variant) => ({ ...variant })),
      photos: product.photos.map((photo) => ({ ...photo })),
    })),
    sales: data.sales.map((sale) => ({ ...sale, payments: [...sale.payments] })),
    entries: [...data.entries],
    customers: [...data.customers],
  };
  [...operations]
    .sort((a, b) => a.createdAt - b.createdAt)
    .forEach((operation) => OVERLAY_BY_TYPE[operation.type](state, operation, isOnline));
  return state;
}

/** Overlay em todas as lojas já carregadas (abertura com pendências). */
function overlayAllStores(
  current: Record<string, StoreData>,
  operations: OutboxOperation[],
  isOnline: boolean,
): Record<string, StoreData> {
  const next = { ...current };
  Object.keys(next).forEach((storeId) => {
    next[storeId] = applyPendingOverlay(
      next[storeId],
      operations.filter((op) => op.storeId === storeId),
      isOnline,
    );
  });
  return next;
}

/** Saldo otimista após pagamento offline, para a mensagem na tela. */
function optimisticPaymentBalance(
  data: StoreData | undefined,
  saleId: string,
  amount: number,
): number {
  const sale = data?.sales.find((item) => item.id === saleId);
  if (!sale) return 0;
  return Math.max(Math.round((sale.total - sale.amountPaid - amount) * 100) / 100, 0);
}

/** Mensagem de ação fora do escopo offline (editar/excluir/foto/etc.). */
const OFFLINE_ONLINE_ONLY =
  "Precisa de conexão para isso. Registrar venda, cliente, pagamento a prazo e movimentação funciona sem internet; o restante pede conexão.";

function requireOnline(isOnline: boolean) {
  if (!isOnline) throw new Error(OFFLINE_ONLINE_ONLY);
}

/**
 * Envio de uma operação da fila ao servidor. Toda operação é
 * idempotente: venda/pagamento por client_request_id, cliente,
 * movimentação, produto e variações pela PK gerada no aparelho,
 * edições pelo mesmo payload, exclusões tolerando "já não existe".
 * Retorna aviso quando o salvamento principal entrou mas uma etapa
 * acompanhante falhou (foto, código, cópia pública): o motor marca
 * conflito visível com o aviso e "Tentar agora" reenvia sem duplicar.
 */
type SendResult = string | undefined;

async function sendCustomerOperation(operation: OutboxOperation): Promise<SendResult> {
  const customer = operation.payload.customer as Customer;
  const { error } = await supabase.from("customers").insert({
    id: customer.id,
    store_id: operation.storeId,
    ...customerPayload(customer),
  });
  // PK colidindo = reenvio de cliente já criado: sucesso idempotente.
  if (error && (error as { code?: string }).code !== "23505") throw error;
  return undefined;
}

async function sendCustomerUpdateOperation(operation: OutboxOperation): Promise<SendResult> {
  const customer = operation.payload.customer as Customer;
  const { data, error } = await supabase
    .from("customers")
    .update(customerPayload(customer))
    .eq("id", customer.id)
    .eq("store_id", operation.storeId)
    .select("id");
  if (error) throw error;
  assertCustomerFound(data);
  return undefined;
}

async function sendCustomerDeleteOperation(operation: OutboxOperation): Promise<SendResult> {
  const { error } = await supabase
    .from("customers")
    .delete()
    .eq("id", String(operation.payload.customerId))
    .eq("store_id", operation.storeId);
  if (error) throw error;
  return undefined;
}

async function sendSaleOperation(operation: OutboxOperation): Promise<SendResult> {
  const sale = operation.payload.sale as Sale;
  const base = {
    p_store_id: operation.storeId,
    p_items: saleItemsPayload(sale),
    p_payment: sale.payment,
    p_client_request_id: sale.clientRequestId ?? operation.id,
    p_customer_id: sale.customerId ?? null,
    p_due_date: sale.dueDate ?? null,
    p_sale_date: sale.date.slice(0, 10),
  };
  let { error } = await supabase.rpc("create_sale_items", {
    ...base,
    // Venda já realizada: sincronização não recusa por estoque.
    p_already_realized: true,
  });
  if (error && isMissingOfflineSchema(error)) {
    // Sem a 0013 não há modo já-realizada: tenta a assinatura
    // antiga; se o estoque não fechar, vira conflito visível.
    ({ error } = await supabase.rpc("create_sale_items", base));
  }
  if (error) throw error;
  return undefined;
}

async function sendSaleUpdateOperation(operation: OutboxOperation): Promise<SendResult> {
  const sale = operation.payload.sale as Sale;
  const { error } = await supabase.rpc("update_sale_items", {
    p_sale_id: sale.id,
    p_items: saleItemsPayload(sale),
    p_payment: sale.payment,
    p_customer_id: sale.customerId ?? null,
    p_due_date: sale.dueDate ?? null,
    p_sale_date: sale.date.slice(0, 10),
  });
  if (error) throw error;
  return undefined;
}

async function sendSaleDeleteOperation(operation: OutboxOperation): Promise<SendResult> {
  const { error } = await supabase.rpc("delete_sale", {
    p_sale_id: String(operation.payload.saleId),
  });
  // Já excluída (reenvio ou outro aparelho): o resultado desejado já
  // aconteceu, não é conflito.
  if (error && !/venda não encontrada/i.test(errorReason(error))) throw error;
  return undefined;
}

async function sendSalePaymentOperation(operation: OutboxOperation): Promise<SendResult> {
  const payload = operation.payload;
  const { error } = await supabase.rpc("register_sale_payment", {
    p_sale_id: payload.saleId,
    p_amount: payload.amount,
    p_method: payload.method,
    p_client_request_id: operation.id,
    p_paid_date: String(payload.paidAt).slice(0, 10),
  });
  if (error && isMissingOfflineSchema(error)) {
    throw new Error(
      "Falta aplicar a migration 0013 no Supabase para sincronizar pagamentos registrados offline.",
    );
  }
  if (error) throw error;
  return undefined;
}

async function sendFinanceEntryOperation(operation: OutboxOperation): Promise<SendResult> {
  const entry = operation.payload.entry as FinanceEntry;
  const row = {
    id: entry.id,
    store_id: operation.storeId,
    user_id: operation.userId,
    type: entry.type,
    description: entry.description,
    amount: entry.amount,
    date: entry.date,
  };
  let { error } = await supabase
    .from("finance_entries")
    .insert({ ...row, client_request_id: operation.id });
  if (error && isMissingOfflineSchema(error)) {
    ({ error } = await supabase.from("finance_entries").insert(row));
  }
  if (error && (error as { code?: string }).code !== "23505") throw error;
  return undefined;
}

async function sendFinanceEntryUpdateOperation(operation: OutboxOperation): Promise<SendResult> {
  const entry = operation.payload.entry as FinanceEntry;
  const { data, error } = await supabase
    .from("finance_entries")
    .update({ description: entry.description.trim(), amount: entry.amount })
    .eq("id", entry.id)
    .eq("store_id", operation.storeId)
    .is("sale_id", null)
    .select("id");
  if (error) throw error;
  if (!data?.length) {
    throw new Error(
      "Esta movimentação está vinculada a uma venda e só pode ser alterada editando a venda.",
    );
  }
  return undefined;
}

async function sendFinanceEntryDeleteOperation(operation: OutboxOperation): Promise<SendResult> {
  const entryId = String(operation.payload.entryId);
  const { data: existing, error: readError } = await supabase
    .from("finance_entries")
    .select("id, sale_id")
    .eq("id", entryId)
    .eq("store_id", operation.storeId);
  if (readError) throw readError;
  if (!existing?.length) return undefined; // já excluída: idempotente
  if (existing[0].sale_id) {
    throw new Error(
      "Esta movimentação está vinculada a uma venda e só pode ser excluída excluindo a venda.",
    );
  }
  const { error } = await supabase
    .from("finance_entries")
    .delete()
    .eq("id", entryId)
    .eq("store_id", operation.storeId)
    .is("sale_id", null);
  if (error) throw error;
  return undefined;
}

async function sendProductOperation(operation: OutboxOperation): Promise<SendResult> {
  const product = operation.payload.product as Product;
  const input = operation.payload.input as ProductInput;
  const isNew = operation.payload.isNew === true;
  const warning = await saveProductWithWarnings(
    operation.storeId,
    isNew ? null : product.id,
    input,
    operation.payload.catalogEnabled === true,
    isNew ? product.id : undefined,
  );
  // Fotos já subiram (ou o aviso diz o que faltou): o arquivo local
  // de upload só é apagado quando não há aviso, para "Tentar agora"
  // ainda ter a foto no aparelho.
  if (!warning) {
    await Promise.all(
      (input.photoChanges?.newPhotos ?? []).map((photo) => removePendingUpload(photo.uri)),
    );
  }
  return warning;
}

async function sendProductDeleteOperation(operation: OutboxOperation): Promise<SendResult> {
  const productId = String(operation.payload.productId);
  const { data: photoRows } = await supabase
    .from("product_photos")
    .select("storage_path")
    .eq("product_id", productId);
  const { error } = await supabase
    .from("products")
    .delete()
    .eq("id", productId)
    .eq("store_id", operation.storeId);
  if (error) throw error;
  if (photoRows && photoRows.length > 0) {
    await supabase.storage.from("product-photos").remove(photoRows.map((row) => row.storage_path));
    await Promise.all(
      photoRows.map((row) => removeCachedImage("product-photos", row.storage_path)),
    );
  }
  try {
    await removeCatalogPrefix(catalogProductPrefix(operation.storeId, productId));
  } catch (catalogError) {
    if (operation.payload.catalogEnabled === true || !isMissingCatalogSchema(catalogError)) {
      return `O produto foi excluído, mas as fotos públicas dele não foram apagadas do catálogo. Desligue e ligue o catálogo para limpar. Motivo: ${errorReason(catalogError)}`;
    }
  }
  return undefined;
}

async function sendStoreNameOperation(operation: OutboxOperation): Promise<SendResult> {
  const { data, error } = await supabase
    .from("stores")
    .update({ name: String(operation.payload.name).trim() })
    .eq("id", operation.storeId)
    .select("id");
  if (error) throw error;
  if (!data?.length) {
    throw new Error("Só quem criou a loja pode alterar o nome dela.");
  }
  return undefined;
}

async function sendStoreLogoOperation(operation: OutboxOperation): Promise<SendResult> {
  const logoPath = String(operation.payload.logoPath);
  const logoUri = String(operation.payload.logoUri);
  const previousLogoPath = operation.payload.previousLogoPath as string | null | undefined;
  await attachStoreLogo(operation.userId, operation.storeId, logoUri, logoPath);
  if (previousLogoPath && previousLogoPath !== logoPath) {
    await supabase.storage.from("store-logos").remove([previousLogoPath]);
    await removeCachedImage("store-logos", previousLogoPath);
  }
  let warning: SendResult;
  if (operation.payload.catalogEnabled === true) {
    try {
      await syncCatalogLogo(operation.storeId, logoPath);
    } catch (catalogError) {
      warning = catalogSyncWarning(catalogError);
    }
  }
  if (!warning) await removePendingUpload(logoUri);
  return warning;
}

async function sendCatalogSettingsOperation(operation: OutboxOperation): Promise<SendResult> {
  const settings = operation.payload.settings as CatalogSettings;
  const { slug, phoneDigits } = validateCatalogSettings(settings);
  const { data, error } = await supabase
    .from("stores")
    .update({
      slug: slug || null,
      catalog_enabled: settings.catalogEnabled,
      catalog_whatsapp: phoneDigits,
      catalog_stock_display: settings.catalogStockDisplay,
    })
    .eq("id", operation.storeId)
    .select("id, logo_path");
  if (error) throw catalogSettingsError(error);
  if (!data?.length) {
    throw new Error(
      "Só quem criou a loja pode alterar o catálogo dela. Peça para a dona da loja fazer essa configuração.",
    );
  }
  try {
    if (settings.catalogEnabled) {
      await syncAllCatalogPhotos(operation.storeId, data[0].logo_path);
    } else {
      await removeCatalogPrefix(catalogStorePrefix(operation.storeId));
    }
  } catch (catalogError) {
    return settings.catalogEnabled
      ? catalogSyncWarning(catalogError)
      : `O catálogo foi desligado, mas as fotos públicas não foram apagadas. Salve de novo para tentar outra vez. Motivo: ${errorReason(catalogError)}`;
  }
  return undefined;
}

const SEND_BY_TYPE: Record<OutboxOperation["type"], (op: OutboxOperation) => Promise<SendResult>> =
  {
    customer: sendCustomerOperation,
    sale: sendSaleOperation,
    sale_payment: sendSalePaymentOperation,
    finance_entry: sendFinanceEntryOperation,
    product: sendProductOperation,
    product_delete: sendProductDeleteOperation,
    customer_update: sendCustomerUpdateOperation,
    customer_delete: sendCustomerDeleteOperation,
    sale_update: sendSaleUpdateOperation,
    sale_delete: sendSaleDeleteOperation,
    finance_entry_update: sendFinanceEntryUpdateOperation,
    finance_entry_delete: sendFinanceEntryDeleteOperation,
    store_name: sendStoreNameOperation,
    store_logo: sendStoreLogoOperation,
    catalog_settings: sendCatalogSettingsOperation,
  };

async function sendOutboxOperation(operation: OutboxOperation): Promise<SendResult> {
  return SEND_BY_TYPE[operation.type](operation);
}

/** Chave do registro afetado, para encadear operações do mesmo item. */
function operationEntityKey(op: OutboxOperation): string {
  const payload = op.payload;
  const id =
    (payload.product as Product | undefined)?.id ??
    (payload.customer as Customer | undefined)?.id ??
    (payload.sale as Sale | undefined)?.id ??
    (payload.entry as FinanceEntry | undefined)?.id ??
    payload.productId ??
    payload.customerId ??
    payload.saleId ??
    payload.entryId ??
    op.storeId;
  let kind = "store";
  if (op.type.startsWith("product")) kind = "product";
  else if (op.type.startsWith("customer")) kind = "customer";
  else if (op.type.startsWith("sale")) kind = "sale";
  else if (op.type.startsWith("finance")) kind = "finance";
  return `${op.storeId}:${kind}:${String(id)}`;
}

/** Marca uma operação como conflito visível, sem tocar nas outras. */
function markOperationConflict(
  operations: OutboxOperation[],
  id: string,
  message: string,
): OutboxOperation[] {
  return operations.map((item) =>
    item.id === id ? { ...item, status: "conflict" as const, lastError: message } : item,
  );
}

/** Operações que a venda precisa esperar: cliente e produtos novos. */
function saleDependencies(operations: OutboxOperation[], sale: Sale): string[] {
  return operations
    .filter(
      (op) =>
        (op.type === "customer" && (op.payload.customer as Customer).id === sale.customerId) ||
        (op.type === "product" &&
          sale.items.some((item) => item.productId === (op.payload.product as Product).id)),
    )
    .map((op) => op.id);
}

function syncConflictMessage(error: unknown): string {
  if (error instanceof Error && /migration 001[34]/.test(error.message)) return error.message;
  return getOperationErrorMessage(error, "sincronizar o registro pendente");
}

function isStoreSettingsOperation(operation: OutboxOperation): boolean {
  return (
    operation.type === "store_name" ||
    operation.type === "store_logo" ||
    operation.type === "catalog_settings"
  );
}

export function AppProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [currentUser, setCurrentUser] = useState<User>();
  const [stores, setStores] = useState<Store[]>([]);
  const [storeData, setStoreData] = useState<Record<string, StoreData>>({});
  const [storeDataError, setStoreDataError] = useState<string>();
  const [activeStoreId, setActiveStoreId] = useState<string>();
  // Tema dinâmico: por padrão segue o dispositivo (useColorScheme
  // reage à troca no sistema); a usuária pode fixar claro/escuro ou
  // voltar ao automático na tela Conta.
  const systemScheme = useColorScheme();
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>("system");
  const isDark =
    themePreference === "system" ? systemScheme === "dark" : themePreference === "dark";
  const [isReady, setIsReady] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [processingCount, setProcessingCount] = useState(0);
  // Offline (Fase 3b): conexão detectada e fila persistente do usuário.
  const [isOnline, setIsOnline] = useState(true);
  const isOnlineRef = useRef(true);
  const [pendingOperations, setPendingOperations] = useState<OutboxOperation[]>([]);
  const pendingOperationsRef = useRef<OutboxOperation[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const syncInFlight = useRef(false);
  const [visibilityNow, setVisibilityNow] = useState(() => Date.now());
  const applyOperationsState = useCallback((operations: OutboxOperation[]) => {
    pendingOperationsRef.current = operations;
    setPendingOperations(operations);
    setVisibilityNow(Date.now());
  }, []);
  const [processingMessage, setProcessingMessage] = useState("Processando...");
  const withProcessing = useCallback(async <T,>(message: string, operation: () => Promise<T>) => {
    setProcessingMessage(message);
    setProcessingCount((count) => count + 1);
    try {
      return await operation();
    } catch (error) {
      throw new Error(getOperationErrorMessage(error, message.replace("...", "").toLowerCase()));
    } finally {
      setProcessingCount((count) => Math.max(0, count - 1));
    }
  }, []);
  /**
   * Mutação local-first: sem overlay bloqueante (resposta instantânea),
   * mas com a mesma tradução de erro em português do withProcessing
   * para o que falha já no aparelho (offline, validação local, fila).
   */
  const localFirst = useCallback(
    async <T,>(operation: string, run: () => Promise<T>): Promise<T> => {
      try {
        return await run();
      } catch (error) {
        throw new Error(getOperationErrorMessage(error, operation));
      }
    },
    [],
  );
  // Atualizações simultâneas (realtime + voltar ao app + pull-to-refresh)
  // são agrupadas: sem isso, várias recargas seguidas trocam os dados da
  // lista no meio do gesto e a rolagem parece travar/pular.
  const refreshStoreInFlight = useRef(new Map<string, Promise<RefreshOutcome>>());
  const refreshStoreQueued = useRef(new Map<string, RefreshOrigin>());
  const lastStoreRefreshAt = useRef(new Map<string, number>());
  const lastUserRefreshAt = useRef(0);
  const storeDataRef = useRef<Record<string, StoreData>>({});
  useEffect(() => {
    storeDataRef.current = storeData;
  }, [storeData]);
  const refreshStore = useCallback(
    async (storeId: string, origin: RefreshOrigin = "explicit"): Promise<RefreshOutcome> => {
      const inFlight = refreshStoreInFlight.current.get(storeId);
      if (inFlight) {
        const queued = refreshStoreQueued.current.get(storeId);
        refreshStoreQueued.current.set(
          storeId,
          queued ? mergeRefreshOrigin(queued, origin) : origin,
        );
        return inFlight;
      }
      const run = (async (): Promise<RefreshOutcome> => {
        try {
          // Sem dados em memória (abertura/login/troca de loja), mostra
          // já a cópia local enquanto a rede responde em segundo plano.
          // Cache ilegível não pode impedir a carga da rede.
          if (!storeDataRef.current[storeId]) {
            const cached = await readStoreCache(storeId).catch(() => undefined);
            if (cached) {
              const withPending = applyPendingOverlay(
                cached,
                pendingOperationsRef.current.filter((op) => op.storeId === storeId),
                isOnlineRef.current,
              );
              setStoreData((current) =>
                current[storeId] ? current : { ...current, [storeId]: withPending },
              );
            }
          }
          // Se outra atualização foi pedida durante esta, roda mais uma
          // vez ao final para não perder a mudança mais recente — mesmo
          // se esta rodada falhar (um pull-to-refresh que entrou durante
          // um refresh automático offline merece a própria tentativa).
          let nextOrigin: RefreshOrigin | undefined = origin;
          let outcome: RefreshOutcome = { ok: true };
          while (nextOrigin) {
            const roundOrigin = nextOrigin;
            refreshStoreQueued.current.delete(storeId);
            try {
              const data = await loadStoreData(storeId);
              setStoreData((current) => ({
                ...current,
                [storeId]: applyPendingOverlay(
                  data,
                  pendingOperationsRef.current.filter((op) => op.storeId === storeId),
                  isOnlineRef.current,
                ),
              }));
              setStoreDataError(undefined);
              lastStoreRefreshAt.current.set(storeId, Date.now());
              void writeStoreCache(storeId, data);
              outcome = { ok: true };
            } catch (error) {
              outcome = { ok: false, error };
              // Falha de rede em refresh automático (voltar ao app
              // offline, realtime, pós-sincronização) é engolida em
              // silêncio: cache continua na tela e a faixa "sem
              // conexão" já comunica. Nada de cartão de erro nem de
              // console.error (que vira aviso na tela no Expo Go).
              // Erro aparece só em ação explícita ou quando não é rede.
              if (shouldSurfaceRefreshError(roundOrigin, error)) {
                if (roundOrigin === "background") {
                  console.error("Falha ao carregar dados da loja", error);
                }
                setStoreDataError(getOperationErrorMessage(error, "carregar os dados da loja"));
              }
              // Nunca deixar as telas presas no skeleton: se ainda não
              // há dados, libera a tela vazia (a faixa de conexão e o
              // pull-to-refresh seguem disponíveis).
              setStoreData((current) =>
                current[storeId] ? current : { ...current, [storeId]: emptyData },
              );
            }
            nextOrigin = refreshStoreQueued.current.get(storeId);
          }
          return outcome;
        } finally {
          refreshStoreInFlight.current.delete(storeId);
          refreshStoreQueued.current.delete(storeId);
        }
      })();
      refreshStoreInFlight.current.set(storeId, run);
      return run;
    },
    [],
  );
  const loadAndApplyUser = useCallback(
    async (
      userId: string,
      awaitStoreData = false,
      origin: RefreshOrigin = "explicit",
    ): Promise<RefreshOutcome> => {
      const result = await loadUser(userId);
      setCurrentUser(result.user);
      setStores(
        applyStoreOverlay(result.stores, pendingOperationsRef.current, isOnlineRef.current),
      );
      const savedStore = await AsyncStorage.getItem("vitrine-facil-active-store");
      const nextStore =
        savedStore && result.stores.some((store) => store.id === savedStore)
          ? savedStore
          : result.stores[0]?.id;
      setActiveStoreId(nextStore);
      lastUserRefreshAt.current = Date.now();
      if (result.user) {
        void writeSessionCache({
          user: result.user,
          stores: result.stores,
          activeStoreId: nextStore,
        });
      }
      if (nextStore) {
        // Por padrão os dados da loja carregam em segundo plano (a tela
        // já abriu com usuário provisório/cache); quem precisa esperar
        // (pull-to-refresh) pede awaitStoreData. A origem acompanha:
        // refresh automático offline falha em silêncio (ver
        // refreshError.ts), ação explícita mostra o erro.
        if (awaitStoreData) return refreshStore(nextStore, origin);
        void refreshStore(nextStore, origin);
      }
      return { ok: true };
    },
    [refreshStore],
  );
  const refreshUserInFlight = useRef<Promise<RefreshOutcome> | null>(null);
  const refreshUserQueued = useRef<{
    awaitStoreData: boolean;
    origin: RefreshOrigin;
  } | null>(null);
  const refreshUser = useCallback(
    async (
      userId: string,
      awaitStoreData = false,
      origin: RefreshOrigin = "explicit",
    ): Promise<RefreshOutcome> => {
      if (refreshUserInFlight.current) {
        // Pedido durante um refresh em andamento (ex.: cadastro acabou
        // de criar a loja): roda mais uma vez ao final para não ficar
        // com o resultado anterior à mudança. Se o pedido novo é
        // explícito, a rodada seguinte herda essa origem.
        const queued = refreshUserQueued.current;
        refreshUserQueued.current = {
          awaitStoreData: (queued?.awaitStoreData ?? false) || awaitStoreData,
          origin: queued ? mergeRefreshOrigin(queued.origin, origin) : origin,
        };
        return refreshUserInFlight.current;
      }
      const run = (async (): Promise<RefreshOutcome> => {
        try {
          let next: { awaitStoreData: boolean; origin: RefreshOrigin } | null = {
            awaitStoreData,
            origin,
          };
          let outcome: RefreshOutcome = { ok: true };
          while (next) {
            refreshUserQueued.current = null;
            outcome = await loadAndApplyUser(userId, next.awaitStoreData, next.origin);
            next = refreshUserQueued.current;
          }
          return outcome;
        } finally {
          refreshUserInFlight.current = null;
          refreshUserQueued.current = null;
        }
      })();
      refreshUserInFlight.current = run;
      return run;
    },
    [loadAndApplyUser],
  );
  /**
   * Refresh automático (abertura, login, voltar ao app, realtime):
   * falha de rede/offline é engolida em silêncio — dados em cache
   * continuam na tela e a faixa "sem conexão" já comunica. Sem
   * toast, sem cartão de erro e sem console.error (que aparece na
   * tela no Expo Go, como no bug de desbloquear o aparelho offline).
   * Erro que não é de rede continua visível.
   */
  const refreshUserInBackground = useCallback(
    (userId: string) => {
      void refreshUser(userId, false, "background").catch((error) => {
        if (!shouldSurfaceRefreshError("background", error)) return;
        console.error("Falha ao atualizar usuário em segundo plano", error);
        setStoreDataError(getOperationErrorMessage(error, "carregar os dados da loja"));
      });
    },
    [refreshUser],
  );
  /**
   * Coalescência de refreshes automáticos (realtime/AppState): eventos
   * em rajada viram um único reload após ~1,5s de silêncio, em vez de
   * recarregar tudo a cada mudança. Pull-to-refresh e mutações chamam
   * refreshStore/refreshUser direto, sem debounce.
   */
  const scheduledRefreshTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const scheduleRefresh = useCallback((key: string, run: () => void) => {
    const existing = scheduledRefreshTimers.current.get(key);
    if (existing) clearTimeout(existing);
    scheduledRefreshTimers.current.set(
      key,
      setTimeout(() => {
        scheduledRefreshTimers.current.delete(key);
        run();
      }, 1500),
    );
  }, []);
  // Pull-to-refresh usa só o indicador da própria lista. O overlay
  // bloqueante aqui travava a tela (e a rolagem) até a rede responder.
  const currentUserId = currentUser?.id;
  const refreshCurrentStore = useCallback(async () => {
    if (!activeStoreId && !currentUserId) return;
    // Offline conhecido: atualizar é impossível e o gesto/botão já
    // estão desligados na tela; se algo ainda chamar, sai em
    // silêncio em vez de estourar "falha ao carregar dados da loja"
    // sobre os dados em cache (2026-12-24).
    if (!isOnlineRef.current) return;
    setIsRefreshing(true);
    try {
      // Ação explícita (pull-to-refresh / "Tentar novamente"): a
      // falha aparece para quem pediu, inclusive a de rede que o
      // refresh automático engoliria em silêncio.
      let outcome: RefreshOutcome = { ok: true };
      if (currentUserId) {
        outcome = await refreshUser(currentUserId, true, "explicit");
      } else if (activeStoreId) {
        outcome = await refreshStore(activeStoreId, "explicit");
      }
      if (!outcome.ok) throw outcome.error;
    } catch (error) {
      throw new Error(getOperationErrorMessage(error, "atualizar os dados"));
    } finally {
      setIsRefreshing(false);
    }
  }, [activeStoreId, currentUserId, refreshStore, refreshUser]);

  /** Conflito visível persistido (validação/aviso), sem retry automático. */
  const persistConflict = useCallback(
    async (id: string, message: string) => {
      applyOperationsState(markOperationConflict(pendingOperationsRef.current, id, message));
      await updateOutboxOperation(id, { status: "conflict", lastError: message }).catch(
        () => undefined,
      );
    },
    [applyOperationsState],
  );

  /** Falha de rede: volta a pendente com backoff e para a rodada. */
  const persistNetworkRetry = useCallback(
    async (operation: OutboxOperation) => {
      const attempts = operation.attempts + 1;
      const nextRetryAt = Date.now() + backoffDelayMs(attempts);
      applyOperationsState(
        pendingOperationsRef.current.map((item) =>
          item.id === operation.id
            ? { ...item, status: "pending" as const, attempts, nextRetryAt }
            : item,
        ),
      );
      await updateOutboxOperation(operation.id, {
        status: "pending",
        attempts,
        nextRetryAt,
      }).catch(() => undefined);
    },
    [applyOperationsState],
  );

  /**
   * Motor de sincronização: envia a fila em ordem, uma operação por
   * vez, respeitando dependência e backoff. Rede fora = volta para
   * pendente e para; validação do servidor = conflito visível em
   * português, sem retry automático e sem descartar nada.
   */
  const syncOutbox = useCallback(async (): Promise<void> => {
    if (syncInFlight.current || !isOnlineRef.current) return;
    syncInFlight.current = true;
    setIsSyncing(true);
    const affectedStores = new Set<string>();
    let affectedStoreSettings = false;
    try {
      for (;;) {
        const operation = nextSendableOperation(pendingOperationsRef.current, Date.now());
        if (!operation) break;
        const syncing = pendingOperationsRef.current.map((item) =>
          item.id === operation.id ? { ...item, status: "syncing" as const } : item,
        );
        applyOperationsState(syncing);
        await updateOutboxOperation(operation.id, { status: "syncing" }).catch(() => undefined);
        let warning: string | undefined;
        try {
          warning = await sendOutboxOperation(operation);
        } catch (error) {
          if (isNetworkError(error)) {
            await persistNetworkRetry(operation);
            break;
          }
          const message = syncConflictMessage(error);
          await persistConflict(operation.id, message);
          continue;
        }
        if (warning) {
          // Salvamento principal entrou, etapa acompanhante falhou
          // (foto/código/cópia pública): conflito visível com o aviso,
          // edição local permanece e "Tentar agora" reenvia sem duplicar.
          await persistConflict(operation.id, warning);
          affectedStores.add(operation.storeId);
          continue;
        }
        affectedStores.add(operation.storeId);
        if (isStoreSettingsOperation(operation)) affectedStoreSettings = true;
        applyOperationsState(
          pendingOperationsRef.current.filter((item) => item.id !== operation.id),
        );
        await deleteOutboxOperation(operation.id).catch(() => undefined);
      }
    } finally {
      syncInFlight.current = false;
      setIsSyncing(false);
      // Versão oficial do servidor substitui a otimista nas lojas
      // que sincronizaram algo nesta rodada.
      affectedStores.forEach((storeId) => void refreshStore(storeId, "background"));
      if (affectedStoreSettings && currentUserId) refreshUserInBackground(currentUserId);
    }
  }, [
    applyOperationsState,
    refreshStore,
    refreshUserInBackground,
    currentUserId,
    persistConflict,
    persistNetworkRetry,
  ]);

  /**
   * Enfileira uma mutação local-first e aplica o resultado na hora.
   * Online, dispara a sincronização em segundo plano imediatamente —
   * a tela já respondeu, ninguém espera a rede. Operações sobre o
   * mesmo registro encadeiam dependência: editar depois de criar (ou
   * excluir depois de editar) nunca sai de ordem, mesmo com backoff.
   */
  const enqueueOperation = useCallback(
    async (operation: OutboxOperation): Promise<void> => {
      const previousSameEntity = [...pendingOperationsRef.current]
        .reverse()
        .find((op) => operationEntityKey(op) === operationEntityKey(operation));
      const dependencies = [
        ...new Set([
          ...operationDependencies(operation),
          ...(previousSameEntity ? [previousSameEntity.id] : []),
        ]),
      ];
      const queued: OutboxOperation = {
        ...operation,
        dependsOn: dependencies.length > 0 ? dependencies : null,
      };
      await insertOutboxOperation(queued);
      const operations = [...pendingOperationsRef.current, queued];
      applyOperationsState(operations);
      setStoreData((current) => {
        const data = current[queued.storeId];
        if (!data) return current;
        return {
          ...current,
          [queued.storeId]: applyPendingOverlay(
            data,
            operations.filter((op) => op.storeId === queued.storeId),
            isOnlineRef.current,
          ),
        };
      });
      setStores((current) => applyStoreOverlay(current, operations, isOnlineRef.current));
      if (isOnlineRef.current) void syncOutbox();
    },
    [applyOperationsState, syncOutbox],
  );

  // Fila do usuário logado: carrega ao entrar e sincroniza quando dá.
  useEffect(() => {
    if (!currentUser?.id) return;
    let mounted = true;
    void loadOutboxOperations(currentUser.id)
      .then((operations) => {
        if (!mounted) return;
        applyOperationsState(operations);
        // Pendência de abertura anterior volta a aparecer nas telas.
        setStoreData((current) => overlayAllStores(current, operations, isOnlineRef.current));
        setStores((current) => applyStoreOverlay(current, operations, isOnlineRef.current));
        void syncOutbox();
      })
      .catch((error) => console.error("Falha ao carregar fila offline", error));
    return () => {
      mounted = false;
    };
  }, [currentUser?.id, applyOperationsState, syncOutbox]);

  // Conexão: indicador na UI e gatilho de sincronização na reconexão.
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected === true && state.isInternetReachable !== false;
      isOnlineRef.current = online;
      setIsOnline(online);
      if (online) void syncOutbox();
    });
    return unsubscribe;
  }, [syncOutbox]);

  // Backoff vencendo com o app aberto também tenta de novo.
  useEffect(() => {
    const nextRetry = pendingOperations
      .filter((operation) => operation.status === "pending" && operation.nextRetryAt > Date.now())
      .sort((a, b) => a.nextRetryAt - b.nextRetryAt)[0];
    if (!nextRetry) return;
    const timer = setTimeout(
      () => void syncOutbox(),
      Math.max(nextRetry.nextRetryAt - Date.now(), 0) + 250,
    );
    return () => clearTimeout(timer);
  }, [pendingOperations, syncOutbox]);

  // Transparência: quando uma operação invisível cruza o limiar de
  // 8s sem confirmar, selo e faixa aparecem — um único redesenho
  // agendado, sem polling. Reaplicar o overlay é idempotente e só
  // atualiza as flags de visibilidade.
  useEffect(() => {
    const at = nextVisibilityAt(pendingOperations, Date.now(), isOnline);
    if (!at) return;
    const timer = setTimeout(
      () => {
        setStoreData((current) =>
          overlayAllStores(current, pendingOperationsRef.current, isOnlineRef.current),
        );
        setStores((current) =>
          applyStoreOverlay(current, pendingOperationsRef.current, isOnlineRef.current),
        );
        setVisibilityNow(Date.now());
      },
      Math.max(at - Date.now(), 0) + 50,
    );
    return () => clearTimeout(timer);
  }, [pendingOperations, isOnline]);

  /** Aplica sessão/lojas/dados do cache local (abertura instantânea). */
  const applyCachedSession = useCallback((cached: { session: SessionCache; data?: StoreData }) => {
    setCurrentUser(cached.session.user);
    setStores(cached.session.stores);
    const storeId = cached.session.activeStoreId;
    if (!storeId) return;
    setActiveStoreId(storeId);
    if (cached.data) {
      const cachedData = cached.data;
      setStoreData((current) =>
        current[storeId] ? current : { ...current, [storeId]: cachedData },
      );
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const initialize = async () => {
      try {
        const [{ data: sessionData }, theme] = await Promise.all([
          supabase.auth.getSession(),
          AsyncStorage.getItem("vitrine-facil-theme-preference"),
        ]);
        if (mounted && (theme === "light" || theme === "dark" || theme === "system")) {
          setThemePreferenceState(theme);
        }
        if (sessionData.session && mounted) {
          // Abre já com usuário provisório + cache local; perfil, lojas
          // e dados atualizam em segundo plano (rede lenta não segura
          // a abertura nem pisca a tela de login).
          const sessionUser = sessionData.session.user;
          setCurrentUser(provisionalUser(sessionUser));
          const cached = await readCachedSessionAndData(sessionUser.id);
          if (cached && mounted) applyCachedSession(cached);
          if (mounted) setIsReady(true);
          refreshUserInBackground(sessionUser.id);
          return;
        }
      } catch (error) {
        // Abertura automática offline não mostra erro: a faixa "sem
        // conexão" comunica e o cache/sessão local seguem valendo.
        if (shouldSurfaceRefreshError("background", error)) {
          console.error("Falha ao inicializar o Supabase", error);
        }
      }
      if (mounted) setIsReady(true);
    };
    void initialize();
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === "SIGNED_OUT" || !session) {
        applyOperationsState([]);
        setCurrentUser(undefined);
        setStores([]);
        setStoreData({});
        setActiveStoreId(undefined);
        void AsyncStorage.removeItem("vitrine-facil-active-store");
        void clearLocalCaches();
        return;
      }
      // TOKEN_REFRESHED/INITIAL_SESSION não mudam dados do app: sem
      // reload. Login/cadastro entram na hora e atualizam atrás.
      if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        setCurrentUser((current) =>
          current?.id === session.user.id ? current : provisionalUser(session.user),
        );
        refreshUserInBackground(session.user.id);
      }
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [refreshUserInBackground, applyCachedSession, applyOperationsState]);

  useEffect(() => {
    if (!currentUser?.id) return;
    const userId = currentUser.id;
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      // Voltou ao app logo depois de um refresh: não recarrega tudo.
      if (Date.now() - lastUserRefreshAt.current < 15_000) return;
      scheduleRefresh("user", () => refreshUserInBackground(userId));
    });
    const channel = supabase.channel(`store-data-${userId}`);
    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "stores", filter: `owner_id=eq.${userId}` },
      () => scheduleRefresh("user", () => refreshUserInBackground(userId)),
    );
    if (activeStoreId) {
      const storeId = activeStoreId;
      [
        "products",
        "product_variants",
        "product_photos",
        "sales",
        "finance_entries",
        "customers",
        "sale_payments",
      ].forEach((table) => {
        channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table, filter: `store_id=eq.${storeId}` },
          () => scheduleRefresh(`store:${storeId}`, () => void refreshStore(storeId, "background")),
        );
      });
      channel.on("postgres_changes", { event: "*", schema: "public", table: "sale_items" }, () =>
        scheduleRefresh(`store:${storeId}`, () => void refreshStore(storeId, "background")),
      );
    }
    channel.subscribe();
    return () => {
      appStateSubscription.remove();
      void supabase.removeChannel(channel);
    };
  }, [currentUser?.id, activeStoreId, refreshStore, refreshUserInBackground, scheduleRefresh]);

  /**
   * Reverte o otimista de uma loja a partir do cache local + fila
   * restante (editar/excluir venda ainda na fila, descartar conflito):
   * a tela desfaz na hora, sem esperar rede.
   */
  const revertStoreToCache = useCallback(
    async (storeId: string, operations: OutboxOperation[]): Promise<boolean> => {
      const cached = await readStoreCache(storeId).catch(() => undefined);
      if (!cached) return false;
      setStoreData((current) => ({
        ...current,
        [storeId]: applyPendingOverlay(
          cached,
          operations.filter((op) => op.storeId === storeId),
          isOnlineRef.current,
        ),
      }));
      return true;
    },
    [],
  );

  /**
   * Produto local-first (criar e editar): ID e variações nascem no
   * aparelho, fotos novas são copiadas para a pasta persistente e
   * semeadas no cache de exibição — aparecem na hora e sobem em
   * segundo plano pela fila. Criar produto continua começando online
   * (restrição aprovada); a resposta é que não espera mais a rede.
   */
  const saveProductLocalFirst = useCallback(
    async (productId: string | null, input: ProductInput): Promise<string | undefined> =>
      localFirst(productId ? "atualizar produto" : "salvar produto", async () => {
        requireOnline(isOnlineRef.current);
        if (!activeStoreId || !currentUser) return undefined;
        const existing = productId
          ? storeDataRef.current[activeStoreId]?.products.find((item) => item.id === productId)
          : undefined;
        const id = productId ?? createRequestId();
        const variants = sortVariantsBySize(
          input.variants.map((variant) => ({
            ...variant,
            id:
              existing?.variants.find((item) => item.label === variant.label)?.id ??
              (variant.id && variant.id.length >= 36 ? variant.id : createRequestId()),
          })),
        );
        const removedIds = new Set((input.photoChanges?.removed ?? []).map((photo) => photo.id));
        const keptPhotos = (existing?.photos ?? []).filter((photo) => !removedIds.has(photo.id));
        const newPhotos: QueuedProductPhoto[] = [];
        for (const [index, uri] of (input.photoChanges?.newUris ?? []).entries()) {
          const photoId = createRequestId();
          const path = `${activeStoreId}/${id}/${photoId}.jpg`;
          const durableUri = await persistPendingUpload(uri, photoId);
          await seedCachedImage("product-photos", path, durableUri);
          newPhotos.push({
            id: photoId,
            path,
            uri: durableUri,
            position: (input.photoChanges?.keptCount ?? keptPhotos.length) + index,
          });
        }
        const product: Product = {
          id,
          name: input.name.trim(),
          category: input.category,
          price: input.price,
          cost: input.cost,
          stock:
            variants.length > 0
              ? variants.reduce((sum, variant) => sum + variant.stock, 0)
              : input.stock,
          lowStockAt: input.lowStockAt,
          color: input.color ?? null,
          size: null,
          variants,
          barcode: input.barcode ?? null,
          photos: [
            ...keptPhotos,
            ...newPhotos.map((photo) => ({
              id: photo.id,
              path: photo.path,
              position: photo.position,
              url: photo.uri,
            })),
          ],
          visibleInCatalog: input.visibleInCatalog,
          pendingSync: true,
        };
        await enqueueOperation({
          id: createRequestId(),
          storeId: activeStoreId,
          userId: currentUser.id,
          type: "product",
          payload: {
            product,
            isNew: productId === null,
            catalogEnabled:
              stores.find((store) => store.id === activeStoreId)?.catalogEnabled === true,
            input: {
              ...input,
              variants,
              photoChanges: {
                newUris: [],
                newPhotos,
                removed: input.photoChanges?.removed ?? [],
                keptCount: input.photoChanges?.keptCount ?? keptPhotos.length,
              },
            },
          },
          status: "pending",
          attempts: 0,
          nextRetryAt: 0,
          createdAt: Date.now(),
        });
        return undefined;
      }),
    [activeStoreId, currentUser, enqueueOperation, localFirst, stores],
  );

  const activeData = storeData[activeStoreId ?? ""] ?? emptyData;
  const isStoreDataReady = !activeStoreId || Boolean(storeData[activeStoreId]);
  const value = useMemo<AppContextValue>(
    () => ({
      isReady,
      isAuthenticated: Boolean(currentUser),
      currentUser,
      currentStore: stores.find((store) => store.id === activeStoreId),
      users: currentUser ? [currentUser] : [],
      stores,
      products: activeData.products,
      sales: activeData.sales,
      entries: activeData.entries,
      customers: activeData.customers,
      isStoreDataReady,
      storeDataError,
      isDark,
      themePreference,
      setThemePreference: (preference) => {
        setThemePreferenceState(preference);
        void AsyncStorage.setItem("vitrine-facil-theme-preference", preference);
      },
      refreshCurrentUser: () =>
        withProcessing("Atualizando usuário...", async () => {
          if (currentUser?.id) await refreshUser(currentUser.id);
        }),
      isRefreshing,
      isProcessing: processingCount > 0,
      processingMessage,
      refreshCurrentStore,
      registerUser: (name, email, password, storeName, logoUri) =>
        withProcessing("Criando sua conta...", async () => {
          const { data, error } = await supabase.auth.signUp({
            email: email.trim().toLowerCase(),
            password,
            options: { data: { name: name.trim() } },
          });
          if (error)
            return {
              ok: false,
              message: getAuthErrorMessage(
                error,
                "Não foi possível criar a conta. Tente novamente.",
              ),
            };
          if (!data.session) {
            // Sem sessão após o signUp há dois casos: confirmação de
            // e-mail ativada no Supabase (usuário criado, aguardando
            // confirmação — identities preenchido) ou e-mail já
            // cadastrado (resposta ofuscada, identities vazio).
            if (data.user?.identities?.length) {
              // Conta nova: tour nasce com as telas não vistas.
              if (data.user.id) await initializeTourForNewAccount(data.user.id);
              return {
                ok: true,
                message:
                  "Conta criada! Enviamos um e-mail de confirmação: confirme e depois toque em 'Já tenho um usuário' para entrar. No primeiro acesso, cadastre sua loja na aba Conta.",
              };
            }
            return {
              ok: false,
              message:
                "Este e-mail já está cadastrado. Toque em 'Já tenho um usuário' para entrar.",
            };
          }
          if (!data.user) return { ok: false, message: "Não foi possível criar o usuário." };
          const userId = data.user.id;
          // Conta nova: tour nasce com as telas não vistas (conta
          // existente, sem registro, é marcada vista em silêncio).
          await initializeTourForNewAccount(userId);
          // Cria loja + vínculo de dono numa única transação no banco.
          const { data: storeId, error: storeError } = await supabase.rpc("create_store", {
            p_name: storeName.trim(),
          });
          if (storeError || !storeId)
            return {
              ok: false,
              message: getOperationErrorMessage(storeError, "criar a loja"),
            };
          let logoFailed = false;
          if (logoUri) {
            try {
              await attachStoreLogo(userId, storeId, logoUri);
            } catch {
              logoFailed = true;
            }
          }
          await refreshUser(userId);
          if (logoFailed)
            return {
              ok: false,
              message:
                "Sua conta e sua loja foram criadas, mas a logo não foi enviada. Você já pode usar o app e adicionar a logo depois, na aba Conta.",
            };
          return { ok: true };
        }),
      login: (email, password) =>
        withProcessing("Entrando na conta...", async () => {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: email.trim().toLowerCase(),
            password,
          });
          if (error || !data.user)
            return {
              ok: false,
              message: getAuthErrorMessage(error, "Não foi possível entrar. Confira seus dados."),
            };
          // Entra no app imediatamente com usuário provisório (+ cache
          // local, se houver); perfil/lojas/dados carregam atrás. Em
          // dados móveis, esperar tudo aqui fazia o login "travar".
          setCurrentUser(provisionalUser(data.user));
          const cached = await readCachedSessionAndData(data.user.id);
          if (cached) applyCachedSession(cached);
          refreshUserInBackground(data.user.id);
          return { ok: true };
        }),
      resetPassword: (email) =>
        withProcessing("Enviando e-mail de recuperação...", async () => {
          const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase());
          if (error)
            return {
              ok: false,
              message: getAuthErrorMessage(
                error,
                "Não foi possível enviar o e-mail de recuperação. Confira o e-mail e tente novamente.",
              ),
            };
          return {
            ok: true,
            message:
              "Se este e-mail estiver cadastrado, você receberá um link para criar uma nova senha. Verifique também a caixa de spam.",
          };
        }),
      logout: () =>
        withProcessing("Saindo da conta...", async () => {
          // Logout com pendências destruiria venda não enviada ao
          // apagar o cache: bloqueia e oferece sincronizar antes
          // (faixa de pendências no topo / Conta).
          const pending = pendingOperationsRef.current.length;
          if (pending > 0) {
            throw new Error(
              `Você tem ${pending} ${pending === 1 ? "registro pendente" : "registros pendentes"} de sincronização. Conecte-se e sincronize antes de sair, para não perder nada.`,
            );
          }
          const { error } = await supabase.auth.signOut();
          if (error) throw error;
          await clearLocalCaches();
        }),
      addStore: (name, logoUri) =>
        withProcessing("Cadastrando loja...", async () => {
          // Exceção documentada ao local-first: criar loja envolve
          // vínculo de dono/membro e permissões no servidor; sem o ID
          // oficial não há onde pendurar dados nem fila por loja.
          // Continua online e síncrono, como conta/login.
          requireOnline(isOnlineRef.current);
          if (!currentUser || !name.trim()) return;
          const { data: storeId, error } = await supabase.rpc("create_store", {
            p_name: name.trim(),
          });
          if (error || !storeId) throw error ?? new Error("Não foi possível criar a loja.");
          if (logoUri) await attachStoreLogo(currentUser.id, storeId, logoUri);
          await refreshUser(currentUser.id);
          setActiveStoreId(storeId);
          await AsyncStorage.setItem("vitrine-facil-active-store", storeId);
          void refreshStore(storeId);
        }),
      switchStore: async (storeId) => {
        if (!stores.some((store) => store.id === storeId)) return;
        setActiveStoreId(storeId);
        await AsyncStorage.setItem("vitrine-facil-active-store", storeId);
        // refreshStore hidrata do cache na hora e atualiza em segundo
        // plano; trocar de loja não fica preso esperando a rede.
        void refreshStore(storeId);
      },
      addProduct: (product) => saveProductLocalFirst(null, product),
      deleteProduct: (productId) =>
        localFirst("excluir produto", async () => {
          requireOnline(isOnlineRef.current);
          if (!activeStoreId || !currentUser) return undefined;
          await enqueueOperation({
            id: createRequestId(),
            storeId: activeStoreId,
            userId: currentUser.id,
            type: "product_delete",
            payload: {
              productId,
              catalogEnabled:
                stores.find((store) => store.id === activeStoreId)?.catalogEnabled === true,
            },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
          return undefined;
        }),
      updateProduct: (productId, product) => saveProductLocalFirst(productId, product),
      updateStoreName: (storeId, name) =>
        localFirst("atualizar loja", async () => {
          requireOnline(isOnlineRef.current);
          if (!currentUser || !name.trim()) return;
          await enqueueOperation({
            id: createRequestId(),
            storeId,
            userId: currentUser.id,
            type: "store_name",
            payload: {
              name: name.trim(),
              previousStore: stores.find((store) => store.id === storeId),
            },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
        }),
      updateStoreLogo: (storeId, logoUri) =>
        localFirst("enviar logo", async () => {
          requireOnline(isOnlineRef.current);
          if (!currentUser) return undefined;
          const operationId = createRequestId();
          const logoPath = `${currentUser.id}/${storeId}/logo-${operationId}.jpg`;
          const durableUri = await persistPendingUpload(logoUri, `logo-${operationId}`);
          await seedCachedImage("store-logos", logoPath, durableUri);
          const store = stores.find((item) => item.id === storeId);
          await enqueueOperation({
            id: operationId,
            storeId,
            userId: currentUser.id,
            type: "store_logo",
            payload: {
              logoPath,
              logoUri: durableUri,
              previousLogoPath: store?.logoPath ?? null,
              previousStore: store,
              catalogEnabled: store?.catalogEnabled === true,
            },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
          return undefined;
        }),
      updateCatalogSettings: (storeId, settings) =>
        localFirst("salvar catálogo", async () => {
          requireOnline(isOnlineRef.current);
          if (!currentUser) return undefined;
          // Validação de formato é imediata; apelido em uso só o
          // servidor sabe e vira conflito visível na sincronização.
          validateCatalogSettings(settings);
          await enqueueOperation({
            id: createRequestId(),
            storeId,
            userId: currentUser.id,
            type: "catalog_settings",
            payload: {
              settings,
              previousStore: stores.find((store) => store.id === storeId),
            },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
          return undefined;
        }),
      updateEntry: (entryId, entry) =>
        localFirst("atualizar movimentação", async () => {
          requireOnline(isOnlineRef.current);
          if (!activeStoreId || !currentUser) return;
          const existing = storeDataRef.current[activeStoreId]?.entries.find(
            (item) => item.id === entryId,
          );
          if (!existing) throw new Error("Movimentação não encontrada nesta loja.");
          if (existing.saleId) {
            throw new Error(
              "Esta movimentação está vinculada a uma venda e só pode ser alterada editando a venda.",
            );
          }
          await enqueueOperation({
            id: createRequestId(),
            storeId: activeStoreId,
            userId: currentUser.id,
            type: "finance_entry_update",
            payload: {
              entry: { ...existing, description: entry.description.trim(), amount: entry.amount },
            },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
        }),
      deleteEntry: (entryId) =>
        localFirst("excluir movimentação", async () => {
          requireOnline(isOnlineRef.current);
          if (!activeStoreId || !currentUser) return;
          const existing = storeDataRef.current[activeStoreId]?.entries.find(
            (item) => item.id === entryId,
          );
          if (existing?.saleId) {
            throw new Error(
              "Esta movimentação está vinculada a uma venda e só pode ser excluída excluindo a venda.",
            );
          }
          await enqueueOperation({
            id: createRequestId(),
            storeId: activeStoreId,
            userId: currentUser.id,
            type: "finance_entry_delete",
            payload: { entryId },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
        }),
      addSale: (sale) =>
        localFirst("salvar venda", async () => {
          if (!activeStoreId || !currentUser) return false;
          const clientRequestId = sale.clientRequestId ?? createRequestId();
          const localSale: Sale = {
            ...sale,
            id: `local:${clientRequestId}`,
            clientRequestId,
            pendingSync: true,
          };
          const dependencies = saleDependencies(pendingOperationsRef.current, localSale);
          await enqueueOperation({
            id: clientRequestId,
            storeId: activeStoreId,
            userId: currentUser.id,
            type: "sale",
            payload: { sale: localSale },
            dependsOn: dependencies,
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
          // true = ficou pendente visível (offline); online a fila é
          // transparente e a tela não menciona sincronização.
          return !isOnlineRef.current;
        }),
      updateSale: (saleId, sale) =>
        localFirst("atualizar venda", async () => {
          requireOnline(isOnlineRef.current);
          if (!activeStoreId || !currentUser) return;
          // Venda ainda na fila: editar mexe na própria operação
          // enfileirada (o ID do servidor ainda não existe).
          const queuedSale = pendingOperationsRef.current.find(
            (op) => op.type === "sale" && (op.payload.sale as Sale).id === saleId,
          );
          if (queuedSale) {
            const previous = queuedSale.payload.sale as Sale;
            const merged: Sale = {
              ...sale,
              id: previous.id,
              clientRequestId: previous.clientRequestId,
              amountPaid: previous.amountPaid,
              payments: previous.payments,
              pendingSync: true,
            };
            const operations = pendingOperationsRef.current.map((op) =>
              op.id === queuedSale.id ? { ...op, payload: { sale: merged } } : op,
            );
            applyOperationsState(operations);
            await updateOutboxOperation(queuedSale.id, { payload: { sale: merged } }).catch(
              () => undefined,
            );
            await revertStoreToCache(activeStoreId, operations);
            if (isOnlineRef.current) void syncOutbox();
            return;
          }
          const existing = storeDataRef.current[activeStoreId]?.sales.find(
            (item) => item.id === saleId,
          );
          await enqueueOperation({
            id: createRequestId(),
            storeId: activeStoreId,
            userId: currentUser.id,
            type: "sale_update",
            payload: {
              sale: {
                ...sale,
                id: saleId,
                amountPaid: existing?.amountPaid ?? sale.amountPaid,
                payments: existing?.payments ?? sale.payments,
              },
            },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
        }),
      deleteSale: (saleId) =>
        localFirst("excluir venda", async () => {
          requireOnline(isOnlineRef.current);
          if (!activeStoreId || !currentUser) return;
          // Venda ainda na fila: excluir é tirar a operação da fila
          // (ela nunca existiu no servidor) e reverter o otimista.
          const queuedSale = pendingOperationsRef.current.find(
            (op) => op.type === "sale" && (op.payload.sale as Sale).id === saleId,
          );
          if (queuedSale) {
            const remaining = pendingOperationsRef.current.filter((op) => op.id !== queuedSale.id);
            applyOperationsState(remaining);
            await deleteOutboxOperation(queuedSale.id).catch(() => undefined);
            await revertStoreToCache(activeStoreId, remaining);
            return;
          }
          await enqueueOperation({
            id: createRequestId(),
            storeId: activeStoreId,
            userId: currentUser.id,
            type: "sale_delete",
            payload: { saleId },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
        }),
      addCustomer: (customer) =>
        localFirst("salvar cliente", async () => {
          if (!activeStoreId || !currentUser) throw new Error("Nenhuma loja ativa.");
          // ID gerado no aparelho vira a PK: reenvio colide e é
          // tratado como já criado, sem trocar ID depois.
          const created: Customer = { id: createRequestId(), ...customerPayload(customer) };
          await enqueueOperation({
            id: created.id,
            storeId: activeStoreId,
            userId: currentUser.id,
            type: "customer",
            payload: { customer: created },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
          return { ...created, pending: !isOnlineRef.current, pendingSync: true };
        }),
      updateCustomer: (customerId, customer) =>
        localFirst("atualizar cliente", async () => {
          requireOnline(isOnlineRef.current);
          if (!activeStoreId || !currentUser) return;
          await enqueueOperation({
            id: createRequestId(),
            storeId: activeStoreId,
            userId: currentUser.id,
            type: "customer_update",
            payload: { customer: { id: customerId, ...customerPayload(customer) } },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
        }),
      deleteCustomer: (customerId) =>
        localFirst("excluir cliente", async () => {
          requireOnline(isOnlineRef.current);
          if (!activeStoreId || !currentUser) return;
          await enqueueOperation({
            id: createRequestId(),
            storeId: activeStoreId,
            userId: currentUser.id,
            type: "customer_delete",
            payload: { customerId },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
        }),
      consumeWhatsappPhotoShare: async () => {
        if (!activeStoreId) return 0;
        const { data, error } = await supabase.rpc("consume_whatsapp_photo_share", {
          p_store_id: activeStoreId,
        });
        if (error) throw error;
        const remaining = typeof data === "number" ? data : 0;
        setStores((current) =>
          current.map((store) =>
            store.id === activeStoreId && remaining >= 0
              ? {
                  ...store,
                  whatsappPhotoShareMonth: new Date().toISOString().slice(0, 7),
                  whatsappPhotoShareCount: 10 - remaining,
                }
              : store,
          ),
        );
        return remaining;
      },
      registerSalePayment: (saleId, amount, method) =>
        localFirst("registrar pagamento", async () => {
          if (!activeStoreId || !currentUser) return { remaining: 0, pending: false };
          if (saleId.startsWith("local:")) {
            throw new Error(
              "Esta venda ainda está pendente de sincronização. Assim que ela enviar, você registra o pagamento.",
            );
          }
          const remaining = optimisticPaymentBalance(
            storeDataRef.current[activeStoreId],
            saleId,
            amount,
          );
          await enqueueOperation({
            id: createRequestId(),
            storeId: activeStoreId,
            userId: currentUser.id,
            type: "sale_payment",
            payload: { saleId, amount, method, paidAt: new Date().toISOString() },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
          return { remaining, pending: !isOnlineRef.current };
        }),
      addEntry: (entry) =>
        localFirst("salvar movimentação", async () => {
          if (!activeStoreId || !currentUser) return false;
          const created: FinanceEntry = {
            id: createRequestId(),
            type: entry.type,
            description: entry.description.trim(),
            amount: entry.amount,
            date: new Date().toISOString(),
            saleId: null,
            pendingSync: true,
          };
          await enqueueOperation({
            id: created.id,
            storeId: activeStoreId,
            userId: currentUser.id,
            type: "finance_entry",
            payload: { entry: created },
            status: "pending",
            attempts: 0,
            nextRetryAt: 0,
            createdAt: Date.now(),
          });
          return !isOnlineRef.current;
        }),
      isOnline,
      // Transparência: a UI só enxerga pendência real (offline,
      // falha, conflito ou demora além do limiar). A fila interna
      // completa continua existindo para sincronizar e bloquear o
      // logout — invisível não é inexistente.
      pendingOperations: visibleOperations(pendingOperations, visibilityNow, isOnline),
      pendingCount: visibleOperations(pendingOperations, visibilityNow, isOnline).length,
      conflictCount: countConflicts(pendingOperations),
      isSyncing:
        isSyncing &&
        visibleOperations(pendingOperations, visibilityNow, isOnline).some(
          (operation) => operation.status === "syncing",
        ),
      syncNow: async () => {
        // Tentativa manual ignora o backoff.
        const reset = pendingOperationsRef.current.map((operation) =>
          operation.status === "pending" ? { ...operation, nextRetryAt: 0 } : operation,
        );
        applyOperationsState(reset);
        await Promise.all(
          reset
            .filter((operation) => operation.status === "pending")
            .map((operation) =>
              updateOutboxOperation(operation.id, { nextRetryAt: 0 }).catch(() => undefined),
            ),
        );
        await syncOutbox();
      },
      retryOperation: async (id) => {
        const reset = pendingOperationsRef.current.map((operation) =>
          operation.id === id
            ? {
                ...operation,
                status: "pending" as const,
                attempts: 0,
                nextRetryAt: 0,
                lastError: null,
              }
            : operation,
        );
        applyOperationsState(reset);
        await updateOutboxOperation(id, {
          status: "pending",
          attempts: 0,
          nextRetryAt: 0,
          lastError: null,
        }).catch(() => undefined);
        await syncOutbox();
      },
      discardOperation: async (id) => {
        const operation = pendingOperationsRef.current.find((item) => item.id === id);
        // Descartar também descarta quem depende dela (transitivo):
        // sem o cliente, a venda nunca sincroniza; sem a criação, a
        // edição seguinte também não.
        const removedIds = new Set<string>([id]);
        let grew = true;
        while (grew) {
          grew = false;
          pendingOperationsRef.current.forEach((item) => {
            const dependencies = operationDependencies(item);
            if (!removedIds.has(item.id) && dependencies.some((dep) => removedIds.has(dep))) {
              removedIds.add(item.id);
              grew = true;
            }
          });
        }
        const remaining = pendingOperationsRef.current.filter((item) => !removedIds.has(item.id));
        applyOperationsState(remaining);
        await Promise.all(
          [...removedIds].map((removedId) =>
            deleteOutboxOperation(removedId).catch(() => undefined),
          ),
        );
        // Reverte o otimista a partir do cache local + fila restante:
        // descartar offline também desfaz na tela, sem esperar rede.
        if (operation) {
          const reverted = await revertStoreToCache(operation.storeId, remaining);
          if (!reverted) void refreshStore(operation.storeId, "background");
          const previousStore = operation.payload.previousStore as Store | undefined;
          if (previousStore) {
            setStores((current) =>
              applyStoreOverlay(
                current.map((store) => (store.id === previousStore.id ? previousStore : store)),
                remaining,
                isOnlineRef.current,
              ),
            );
          } else if (currentUser) {
            refreshUserInBackground(currentUser.id);
          }
          // Arquivos de upload da operação descartada não ficam órfãos.
          const input = operation.payload.input as ProductInput | undefined;
          await Promise.all(
            (input?.photoChanges?.newPhotos ?? []).map((photo) => removePendingUpload(photo.uri)),
          );
          if (operation.type === "store_logo") {
            await removePendingUpload(String(operation.payload.logoUri));
          }
        }
      },
    }),
    [
      isReady,
      currentUser,
      stores,
      activeStoreId,
      activeData,
      isStoreDataReady,
      storeDataError,
      isDark,
      themePreference,
      isRefreshing,
      processingCount,
      processingMessage,
      refreshCurrentStore,
      refreshStore,
      refreshUser,
      refreshUserInBackground,
      applyCachedSession,
      withProcessing,
      isOnline,
      pendingOperations,
      isSyncing,
      syncOutbox,
      enqueueOperation,
      applyOperationsState,
      localFirst,
      saveProductLocalFirst,
      revertStoreToCache,
      visibilityNow,
    ],
  );
  return (
    <Ctx.Provider value={value}>
      {children}
      <ProcessingOverlay
        visible={processingCount > 0}
        message={processingMessage}
        isDark={isDark}
      />
    </Ctx.Provider>
  );
}
export function useApp() {
  const value = useContext(Ctx);
  if (!value) throw new Error("useApp precisa estar dentro de AppProvider");
  return value;
}
