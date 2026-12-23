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

import { supabase } from "../lib/supabase";
import { createRequestId } from "../lib/id";
import type { ThemePreference } from "../lib/themePreference";
import { uploadStoreLogo } from "../lib/storeLogo";
import type { ProductPhoto } from "../lib/photos";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { ProcessingOverlay } from "../components/ProcessingOverlay";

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
};
export type ProductVariant = { id: string; label: string; stock: number };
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
  photos: ProductPhoto[];
};

export type { ProductPhoto };

/** Mudanças de foto aplicadas junto com o salvamento do produto. */
export type ProductPhotoChanges = {
  /** URIs locais das fotos novas (já comprimidas) para enviar ao Storage. */
  newUris: string[];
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
};

export type SalePayment = {
  id: string;
  amount: number;
  method: string;
  paidAt: string;
};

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
  /** Vencimento do fiado (yyyy-MM-dd); null fora do fiado. */
  dueDate?: string | null;
  /** Quanto já foi recebido desta venda. */
  amountPaid: number;
  payments: SalePayment[];
};
export type FinanceEntry = {
  id: string;
  type: "income" | "expense";
  description: string;
  amount: number;
  date: string;
  saleId?: string | null;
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
  ];
  if (knownMessages.some((known) => message.includes(known)) && operationError?.message) {
    return operationError.message;
  }
  if (
    message.includes("network") ||
    message.includes("fetch") ||
    message.includes("offline") ||
    message.includes("timeout") ||
    message.includes("abort") ||
    message.includes("demorou demais")
  ) {
    return `Não foi possível ${operation}: verifique sua conexão com a internet e tente novamente.`;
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
  addSale: (s: Omit<Sale, "id">) => Promise<void>;
  addEntry: (e: Omit<FinanceEntry, "id" | "date">) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  updateProduct: (id: string, product: ProductInput) => Promise<string | undefined>;
  updateStoreName: (id: string, name: string) => Promise<void>;
  updateStoreLogo: (id: string, logoUri: string) => Promise<void>;
  updateEntry: (id: string, entry: Pick<FinanceEntry, "description" | "amount">) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
  updateSale: (id: string, sale: Omit<Sale, "id">) => Promise<void>;
  deleteSale: (id: string) => Promise<void>;
  addCustomer: (customer: Omit<Customer, "id">) => Promise<Customer>;
  updateCustomer: (id: string, customer: Omit<Customer, "id">) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  registerSalePayment: (saleId: string, amount: number, method: string) => Promise<number>;
};
const Ctx = createContext<AppContextValue | null>(null);
const emptyData: StoreData = { products: [], sales: [], entries: [], customers: [] };

async function attachStoreLogo(userId: string, storeId: string, logoUri: string) {
  const { body, path } = await uploadStoreLogo(userId, storeId, logoUri);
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
async function syncProductPhotos(
  storeId: string,
  productId: string,
  changes?: ProductPhotoChanges,
): Promise<string | undefined> {
  if (!changes || (changes.newUris.length === 0 && changes.removed.length === 0)) {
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
    }
    for (const [index, uri] of changes.newUris.entries()) {
      const path = `${storeId}/${productId}/${createRequestId()}.jpg`;
      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const { error: uploadError } = await supabase.storage
        .from("product-photos")
        .upload(path, decode(base64), { contentType: "image/jpeg" });
      if (uploadError) throw new Error(`envio do arquivo: ${uploadError.message}`);
      const { error: insertError } = await supabase.from("product_photos").insert({
        store_id: storeId,
        product_id: productId,
        storage_path: path,
        position: changes.keptCount + index,
      });
      if (insertError) {
        await supabase.storage.from("product-photos").remove([path]);
        throw new Error(`registro da foto: ${insertError.message}`);
      }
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
 * Cache local dos dados da loja (AsyncStorage), um por loja. Em rede
 * lenta/dados móveis, a tela abre instantaneamente com a última cópia
 * conhecida e atualiza em segundo plano, em vez de esperar todas as
 * consultas. URLs assinadas de fotos NÃO são persistidas (expiram em
 * 1h): só os caminhos; a URL volta no refresh, sem imagem quebrada.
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

/** Logout: apaga cache de sessão e de todas as lojas deste aparelho. */
async function clearLocalCaches(): Promise<void> {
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
    supabase
      .from("products")
      .select("id, name, category, price, cost, stock, low_stock_at, color, size")
      .eq("store_id", storeId)
      .order("created_at"),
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
    supabase
      .from("product_variants")
      .select("id, product_id, label, stock")
      .eq("store_id", storeId)
      .order("created_at"),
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
    list.push({ id: variant.id, label: variant.label, stock: variant.stock });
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
    variants: variantsByProduct.get(row.id) ?? [],
    photos: photosByProduct.get(row.id) ?? [],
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
    description: row.description,
    amount: Number(row.amount),
    date: row.date,
    saleId: row.sale_id,
  }));
  return { products, sales, entries, customers };
}

async function loadUser(userId: string): Promise<{ user?: User; stores: Store[] }> {
  const [profileResponse, membersResponse] = await Promise.all([
    supabase.from("profiles").select("id, name, email").eq("id", userId).single(),
    supabase
      .from("store_members")
      .select("store_id, stores(id, owner_id, name, logo_path)")
      .eq("user_id", userId),
  ]);
  if (profileResponse.error) throw profileResponse.error;
  if (membersResponse.error) throw membersResponse.error;
  const stores = (membersResponse.data ?? []).flatMap(
    (row: {
      stores?:
        | { id: string; owner_id: string; name: string; logo_path?: string | null }
        | { id: string; owner_id: string; name: string; logo_path?: string | null }[]
        | null;
    }) => {
      const store = Array.isArray(row.stores) ? row.stores[0] : row.stores;
      return store
        ? [{ id: store.id, userId: store.owner_id, name: store.name, logoPath: store.logo_path }]
        : [];
    },
  );
  const storesWithUrls = await Promise.all(
    stores.map(async (store) => {
      if (!store.logoPath) return store;
      const logoUrl = await signedUrlFor("store-logos", store.logoPath);
      return { ...store, logoUrl };
    }),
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
  // Atualizações simultâneas (realtime + voltar ao app + pull-to-refresh)
  // são agrupadas: sem isso, várias recargas seguidas trocam os dados da
  // lista no meio do gesto e a rolagem parece travar/pular.
  const refreshStoreInFlight = useRef(new Map<string, Promise<void>>());
  const refreshStoreQueued = useRef(new Set<string>());
  const lastStoreRefreshAt = useRef(new Map<string, number>());
  const lastUserRefreshAt = useRef(0);
  const storeDataRef = useRef<Record<string, StoreData>>({});
  useEffect(() => {
    storeDataRef.current = storeData;
  }, [storeData]);
  const refreshStore = useCallback(async (storeId: string): Promise<void> => {
    const inFlight = refreshStoreInFlight.current.get(storeId);
    if (inFlight) {
      refreshStoreQueued.current.add(storeId);
      return inFlight;
    }
    const run = (async () => {
      try {
        // Sem dados em memória (abertura/login/troca de loja), mostra
        // já a cópia local enquanto a rede responde em segundo plano.
        if (!storeDataRef.current[storeId]) {
          const cached = await readStoreCache(storeId);
          if (cached) {
            setStoreData((current) =>
              current[storeId] ? current : { ...current, [storeId]: cached },
            );
          }
        }
        // Se outra atualização foi pedida durante esta, roda mais uma vez
        // ao final para não perder a mudança mais recente.
        do {
          refreshStoreQueued.current.delete(storeId);
          const data = await loadStoreData(storeId);
          setStoreData((current) => ({ ...current, [storeId]: data }));
          setStoreDataError(undefined);
          lastStoreRefreshAt.current.set(storeId, Date.now());
          void writeStoreCache(storeId, data);
        } while (refreshStoreQueued.current.has(storeId));
      } catch (error) {
        // Nunca deixar as telas presas no skeleton: registra o erro e,
        // se ainda não há dados, libera a tela vazia com opção de tentar
        // de novo (a Home mostra o aviso).
        console.error("Falha ao carregar dados da loja", error);
        setStoreDataError(getOperationErrorMessage(error, "carregar os dados da loja"));
        setStoreData((current) =>
          current[storeId] ? current : { ...current, [storeId]: emptyData },
        );
      } finally {
        refreshStoreInFlight.current.delete(storeId);
        refreshStoreQueued.current.delete(storeId);
      }
    })();
    refreshStoreInFlight.current.set(storeId, run);
    return run;
  }, []);
  const loadAndApplyUser = useCallback(
    async (userId: string, awaitStoreData = false) => {
      const result = await loadUser(userId);
      setCurrentUser(result.user);
      setStores(result.stores);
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
        // (pull-to-refresh) pede awaitStoreData.
        if (awaitStoreData) await refreshStore(nextStore);
        else void refreshStore(nextStore);
      }
    },
    [refreshStore],
  );
  const refreshUserInFlight = useRef<Promise<void> | null>(null);
  const refreshUserQueued = useRef(false);
  const refreshUser = useCallback(
    async (userId: string, awaitStoreData = false): Promise<void> => {
      if (refreshUserInFlight.current) {
        // Pedido durante um refresh em andamento (ex.: cadastro acabou
        // de criar a loja): roda mais uma vez ao final para não ficar
        // com o resultado anterior à mudança.
        refreshUserQueued.current = true;
        return refreshUserInFlight.current;
      }
      const run = (async () => {
        try {
          do {
            refreshUserQueued.current = false;
            await loadAndApplyUser(userId, awaitStoreData);
          } while (refreshUserQueued.current);
        } finally {
          refreshUserInFlight.current = null;
          refreshUserQueued.current = false;
        }
      })();
      refreshUserInFlight.current = run;
      return run;
    },
    [loadAndApplyUser],
  );
  /** Refresh em segundo plano: falha vira aviso, nunca trava a tela. */
  const refreshUserInBackground = useCallback(
    (userId: string) => {
      void refreshUser(userId).catch((error) => {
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
    setIsRefreshing(true);
    try {
      if (currentUserId) {
        await refreshUser(currentUserId, true);
      } else if (activeStoreId) {
        await refreshStore(activeStoreId);
      }
    } catch (error) {
      throw new Error(getOperationErrorMessage(error, "atualizar os dados"));
    } finally {
      setIsRefreshing(false);
    }
  }, [activeStoreId, currentUserId, refreshStore, refreshUser]);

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
        console.error("Falha ao inicializar o Supabase", error);
      }
      if (mounted) setIsReady(true);
    };
    void initialize();
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === "SIGNED_OUT" || !session) {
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
  }, [refreshUserInBackground, applyCachedSession]);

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
          () => scheduleRefresh(`store:${storeId}`, () => void refreshStore(storeId)),
        );
      });
      channel.on("postgres_changes", { event: "*", schema: "public", table: "sale_items" }, () =>
        scheduleRefresh(`store:${storeId}`, () => void refreshStore(storeId)),
      );
    }
    channel.subscribe();
    return () => {
      appStateSubscription.remove();
      void supabase.removeChannel(channel);
    };
  }, [currentUser?.id, activeStoreId, refreshStore, refreshUserInBackground, scheduleRefresh]);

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
            if (data.user?.identities?.length)
              return {
                ok: true,
                message:
                  "Conta criada! Enviamos um e-mail de confirmação: confirme e depois toque em 'Já tenho um usuário' para entrar. No primeiro acesso, cadastre sua loja na aba Conta.",
              };
            return {
              ok: false,
              message:
                "Este e-mail já está cadastrado. Toque em 'Já tenho um usuário' para entrar.",
            };
          }
          if (!data.user) return { ok: false, message: "Não foi possível criar o usuário." };
          const userId = data.user.id;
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
          const { error } = await supabase.auth.signOut();
          if (error) throw error;
          await clearLocalCaches();
        }),
      addStore: (name, logoUri) =>
        withProcessing("Cadastrando loja...", async () => {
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
      addProduct: (product) =>
        withProcessing("Salvando produto...", async () => {
          if (!activeStoreId) return undefined;
          const { data: productId, error } = await supabase.rpc("save_product", {
            p_store_id: activeStoreId,
            p_product_id: null,
            p_name: product.name,
            p_category: product.category,
            p_price: product.price,
            p_cost: product.cost,
            p_stock: product.stock,
            p_low_stock_at: product.lowStockAt,
            p_color: product.color ?? null,
            p_variants: product.variants.map((variant) => ({
              label: variant.label,
              stock: variant.stock,
            })),
          });
          if (error) throw error;
          const photoWarning = productId
            ? await syncProductPhotos(activeStoreId, productId, product.photoChanges)
            : undefined;
          await refreshStore(activeStoreId);
          return photoWarning;
        }),
      deleteProduct: (productId) =>
        withProcessing("Excluindo produto...", async () => {
          const { data: photoRows } = await supabase
            .from("product_photos")
            .select("storage_path")
            .eq("product_id", productId);
          const { error } = await supabase
            .from("products")
            .delete()
            .eq("id", productId)
            .eq("store_id", activeStoreId ?? "");
          if (error) throw error;
          // As linhas de product_photos caem em cascata; os arquivos do
          // Storage precisam ser removidos explicitamente.
          if (photoRows && photoRows.length > 0) {
            await supabase.storage
              .from("product-photos")
              .remove(photoRows.map((row) => row.storage_path));
          }
          if (activeStoreId) await refreshStore(activeStoreId);
        }),
      updateProduct: (productId, product) =>
        withProcessing("Atualizando produto...", async () => {
          if (!activeStoreId) return undefined;
          const { error } = await supabase.rpc("save_product", {
            p_store_id: activeStoreId,
            p_product_id: productId,
            p_name: product.name,
            p_category: product.category,
            p_price: product.price,
            p_cost: product.cost,
            p_stock: product.stock,
            p_low_stock_at: product.lowStockAt,
            p_color: product.color ?? null,
            p_variants: product.variants.map((variant) => ({
              label: variant.label,
              stock: variant.stock,
            })),
          });
          if (error) throw error;
          const photoWarning = await syncProductPhotos(
            activeStoreId,
            productId,
            product.photoChanges,
          );
          await refreshStore(activeStoreId);
          return photoWarning;
        }),
      updateStoreName: (storeId, name) =>
        withProcessing("Atualizando loja...", async () => {
          const { error } = await supabase
            .from("stores")
            .update({ name: name.trim() })
            .eq("id", storeId);
          if (error) throw error;
          if (currentUser) await refreshUser(currentUser.id);
        }),
      updateStoreLogo: (storeId, logoUri) =>
        withProcessing("Enviando logo...", async () => {
          if (!currentUser) return;
          const { data: existingStore, error: existingStoreError } = await supabase
            .from("stores")
            .select("logo_path")
            .eq("id", storeId)
            .single();
          if (existingStoreError) throw existingStoreError;
          const newPath = await attachStoreLogo(currentUser.id, storeId, logoUri);
          if (existingStore.logo_path && existingStore.logo_path !== newPath) {
            // A logo nova já está ativa; falhar ao remover a antiga não
            // deve desfazer a troca (o arquivo órfão pode ser limpo depois).
            await supabase.storage.from("store-logos").remove([existingStore.logo_path]);
          }
          await refreshUser(currentUser.id);
        }),
      updateEntry: (entryId, entry) =>
        withProcessing("Atualizando movimentação...", async () => {
          const { data, error } = await supabase
            .from("finance_entries")
            .update({ description: entry.description.trim(), amount: entry.amount })
            .eq("id", entryId)
            .eq("store_id", activeStoreId ?? "")
            .is("sale_id", null)
            .select("id");
          if (error) throw error;
          if (!data?.length)
            throw new Error(
              "Esta movimentação está vinculada a uma venda e só pode ser alterada editando a venda.",
            );
          if (activeStoreId) await refreshStore(activeStoreId);
        }),
      deleteEntry: (entryId) =>
        withProcessing("Excluindo movimentação...", async () => {
          const { data, error } = await supabase
            .from("finance_entries")
            .delete()
            .eq("id", entryId)
            .eq("store_id", activeStoreId ?? "")
            .is("sale_id", null)
            .select("id");
          if (error) throw error;
          if (!data?.length)
            throw new Error(
              "Esta movimentação está vinculada a uma venda e só pode ser excluída excluindo a venda.",
            );
          if (activeStoreId) await refreshStore(activeStoreId);
        }),
      addSale: (sale) =>
        withProcessing("Salvando venda...", async () => {
          if (!activeStoreId || !currentUser) return;
          const { error } = await supabase.rpc("create_sale_items", {
            p_store_id: activeStoreId,
            p_items: sale.items.map((item) => ({
              product_id: item.productId,
              variant_id: item.variantId ?? null,
              quantity: item.quantity,
              unit_price: item.unitPrice,
            })),
            p_payment: sale.payment,
            p_client_request_id: sale.clientRequestId ?? createRequestId(),
            p_customer_id: sale.customerId ?? null,
            p_due_date: sale.dueDate ?? null,
            // Data da venda (yyyy-MM-dd); migration 0010.
            p_sale_date: sale.date,
          });
          if (error) throw error;
          await refreshStore(activeStoreId);
        }),
      updateSale: (saleId, sale) =>
        withProcessing("Atualizando venda...", async () => {
          if (!activeStoreId) return;
          const { error } = await supabase.rpc("update_sale_items", {
            p_sale_id: saleId,
            p_items: sale.items.map((item) => ({
              product_id: item.productId,
              variant_id: item.variantId ?? null,
              quantity: item.quantity,
              unit_price: item.unitPrice,
            })),
            p_payment: sale.payment,
            p_customer_id: sale.customerId ?? null,
            p_due_date: sale.dueDate ?? null,
            p_sale_date: sale.date,
          });
          if (error) throw error;
          await refreshStore(activeStoreId);
        }),
      deleteSale: (saleId) =>
        withProcessing("Excluindo venda...", async () => {
          if (!activeStoreId) return;
          const { error } = await supabase.rpc("delete_sale", { p_sale_id: saleId });
          if (error) throw error;
          await refreshStore(activeStoreId);
        }),
      addCustomer: (customer) =>
        withProcessing("Salvando cliente...", async () => {
          if (!activeStoreId) throw new Error("Nenhuma loja ativa.");
          const { data, error } = await supabase
            .from("customers")
            .insert({
              store_id: activeStoreId,
              name: customer.name.trim(),
              phone: customer.phone?.trim() || null,
              notes: customer.notes?.trim() || null,
            })
            .select("id, name, phone, notes")
            .single();
          if (error) throw error;
          await refreshStore(activeStoreId);
          return data as Customer;
        }),
      updateCustomer: (customerId, customer) =>
        withProcessing("Atualizando cliente...", async () => {
          const { data, error } = await supabase
            .from("customers")
            .update({
              name: customer.name.trim(),
              phone: customer.phone?.trim() || null,
              notes: customer.notes?.trim() || null,
            })
            .eq("id", customerId)
            .eq("store_id", activeStoreId ?? "")
            .select("id");
          if (error) throw error;
          if (!data?.length) throw new Error("Cliente não encontrado nesta loja.");
          if (activeStoreId) await refreshStore(activeStoreId);
        }),
      deleteCustomer: (customerId) =>
        withProcessing("Excluindo cliente...", async () => {
          const { data, error } = await supabase
            .from("customers")
            .delete()
            .eq("id", customerId)
            .eq("store_id", activeStoreId ?? "")
            .select("id");
          if (error) throw error;
          if (!data?.length) throw new Error("Cliente não encontrado nesta loja.");
          if (activeStoreId) await refreshStore(activeStoreId);
        }),
      registerSalePayment: (saleId, amount, method) =>
        withProcessing("Registrando pagamento...", async () => {
          const { data, error } = await supabase.rpc("register_sale_payment", {
            p_sale_id: saleId,
            p_amount: amount,
            p_method: method,
          });
          if (error) throw error;
          if (activeStoreId) await refreshStore(activeStoreId);
          return Number(data ?? 0);
        }),
      addEntry: (entry) =>
        withProcessing("Salvando movimentação...", async () => {
          if (!activeStoreId || !currentUser) return;
          const { error } = await supabase.from("finance_entries").insert({
            store_id: activeStoreId,
            user_id: currentUser.id,
            type: entry.type,
            description: entry.description.trim(),
            amount: entry.amount,
          });
          if (error) throw error;
          await refreshStore(activeStoreId);
        }),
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
