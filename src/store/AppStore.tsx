import { AppState } from "react-native";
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
import { uploadStoreLogo } from "../lib/storeLogo";
import { ProcessingOverlay } from "../components/ProcessingOverlay";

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
};
export type Sale = {
  id: string;
  productId: string;
  variantId?: string | null;
  variantLabel?: string | null;
  quantity: number;
  total: number;
  payment: string;
  date: string;
  clientRequestId?: string;
};
export type FinanceEntry = {
  id: string;
  type: "income" | "expense";
  description: string;
  amount: number;
  date: string;
  saleId?: string | null;
};
type StoreData = { products: Product[]; sales: Sale[]; entries: FinanceEntry[] };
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
  ];
  if (knownMessages.some((known) => message.includes(known)) && operationError?.message) {
    return operationError.message;
  }
  if (message.includes("network") || message.includes("fetch") || message.includes("offline")) {
    return `Não foi possível ${operation}: verifique sua conexão com a internet e tente novamente.`;
  }
  if (error instanceof Error && error.message === "Produto da venda não encontrado.") {
    return error.message;
  }
  return `Não foi possível ${operation}. Tente novamente.`;
}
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
  isStoreDataReady: boolean;
  isDark: boolean;
  toggleTheme: () => void;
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
  addProduct: (p: Omit<Product, "id">) => Promise<void>;
  addSale: (s: Omit<Sale, "id" | "date">) => Promise<void>;
  addEntry: (e: Omit<FinanceEntry, "id" | "date">) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  updateProduct: (id: string, product: Omit<Product, "id">) => Promise<void>;
  updateStoreName: (id: string, name: string) => Promise<void>;
  updateStoreLogo: (id: string, logoUri: string) => Promise<void>;
  updateEntry: (id: string, entry: Pick<FinanceEntry, "description" | "amount">) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
  updateSale: (id: string, sale: Omit<Sale, "id" | "date">) => Promise<void>;
  deleteSale: (id: string) => Promise<void>;
};
const Ctx = createContext<AppContextValue | null>(null);
const emptyData: StoreData = { products: [], sales: [], entries: [] };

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

async function loadStoreData(storeId: string): Promise<StoreData> {
  const [productsResponse, salesResponse, entriesResponse] = await Promise.all([
    supabase.from("products").select("*").eq("store_id", storeId).order("created_at"),
    supabase.from("sales").select("*").eq("store_id", storeId).order("date", { ascending: false }),
    supabase
      .from("finance_entries")
      .select("*")
      .eq("store_id", storeId)
      .order("date", { ascending: false }),
  ]);
  if (productsResponse.error) throw productsResponse.error;
  if (salesResponse.error) throw salesResponse.error;
  if (entriesResponse.error) throw entriesResponse.error;
  const saleIds = (salesResponse.data ?? []).map((row) => row.id);
  const itemsResponse = saleIds.length
    ? await supabase.from("sale_items").select("*").in("sale_id", saleIds)
    : { data: [], error: null };
  if (itemsResponse.error) throw itemsResponse.error;
  const variantsResponse = await supabase
    .from("product_variants")
    .select("*")
    .eq("store_id", storeId)
    .order("created_at");
  if (variantsResponse.error) throw variantsResponse.error;
  const variantRows = variantsResponse.data ?? [];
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
    variants: variantRows
      .filter((variant) => variant.product_id === row.id)
      .map((variant) => ({ id: variant.id, label: variant.label, stock: variant.stock })),
  }));
  const itemRows = itemsResponse.data ?? [];
  const sales = (salesResponse.data ?? []).map((row) => {
    const item = itemRows.find((candidate) => candidate.sale_id === row.id);
    return {
      id: row.id,
      productId: item?.product_id ?? "",
      variantId: item?.variant_id ?? null,
      variantLabel: item?.variant_label ?? null,
      quantity: item?.quantity ?? 1,
      total: Number(row.total),
      payment: row.payment,
      date: row.date,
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
  return { products, sales, entries };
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
      const { data } = await supabase.storage
        .from("store-logos")
        .createSignedUrl(store.logoPath, 3600);
      return { ...store, logoUrl: data?.signedUrl };
    }),
  );
  return { user: profileResponse.data, stores: storesWithUrls };
}

export function AppProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [currentUser, setCurrentUser] = useState<User>();
  const [stores, setStores] = useState<Store[]>([]);
  const [storeData, setStoreData] = useState<Record<string, StoreData>>({});
  const [activeStoreId, setActiveStoreId] = useState<string>();
  const [isDark, setIsDark] = useState(false);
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
  const refreshStore = useCallback(async (storeId: string): Promise<void> => {
    const inFlight = refreshStoreInFlight.current.get(storeId);
    if (inFlight) {
      refreshStoreQueued.current.add(storeId);
      return inFlight;
    }
    const run = (async () => {
      try {
        // Se outra atualização foi pedida durante esta, roda mais uma vez
        // ao final para não perder a mudança mais recente.
        do {
          refreshStoreQueued.current.delete(storeId);
          const data = await loadStoreData(storeId);
          setStoreData((current) => ({ ...current, [storeId]: data }));
        } while (refreshStoreQueued.current.has(storeId));
      } finally {
        refreshStoreInFlight.current.delete(storeId);
        refreshStoreQueued.current.delete(storeId);
      }
    })();
    refreshStoreInFlight.current.set(storeId, run);
    return run;
  }, []);
  const loadAndApplyUser = useCallback(
    async (userId: string) => {
      const result = await loadUser(userId);
      setCurrentUser(result.user);
      setStores(result.stores);
      const savedStore = await import("@react-native-async-storage/async-storage").then(
        ({ default: storage }) => storage.getItem("vitrine-facil-active-store"),
      );
      const nextStore =
        savedStore && result.stores.some((store) => store.id === savedStore)
          ? savedStore
          : result.stores[0]?.id;
      setActiveStoreId(nextStore);
      if (nextStore) await refreshStore(nextStore);
    },
    [refreshStore],
  );
  const refreshUserInFlight = useRef<Promise<void> | null>(null);
  const refreshUser = useCallback(
    async (userId: string): Promise<void> => {
      if (refreshUserInFlight.current) return refreshUserInFlight.current;
      const run = (async () => {
        try {
          await loadAndApplyUser(userId);
        } finally {
          refreshUserInFlight.current = null;
        }
      })();
      refreshUserInFlight.current = run;
      return run;
    },
    [loadAndApplyUser],
  );
  // Pull-to-refresh usa só o indicador da própria lista. O overlay
  // bloqueante aqui travava a tela (e a rolagem) até a rede responder.
  const currentUserId = currentUser?.id;
  const refreshCurrentStore = useCallback(async () => {
    if (!activeStoreId && !currentUserId) return;
    setIsRefreshing(true);
    try {
      if (currentUserId) {
        await refreshUser(currentUserId);
      } else if (activeStoreId) {
        await refreshStore(activeStoreId);
      }
    } catch (error) {
      throw new Error(getOperationErrorMessage(error, "atualizar os dados"));
    } finally {
      setIsRefreshing(false);
    }
  }, [activeStoreId, currentUserId, refreshStore, refreshUser]);

  useEffect(() => {
    let mounted = true;
    const initialize = async () => {
      try {
        const [{ data: sessionData }, theme] = await Promise.all([
          supabase.auth.getSession(),
          import("@react-native-async-storage/async-storage").then(({ default: storage }) =>
            storage.getItem("vitrine-facil-theme"),
          ),
        ]);
        if (sessionData.session && mounted) await refreshUser(sessionData.session.user.id);
        if (mounted) setIsDark(theme === "dark");
      } catch (error) {
        console.error("Falha ao inicializar o Supabase", error);
      } finally {
        if (mounted) setIsReady(true);
      }
    };
    void initialize();
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === "SIGNED_OUT" || !session) {
        setCurrentUser(undefined);
        setStores([]);
        setStoreData({});
        setActiveStoreId(undefined);
        void import("@react-native-async-storage/async-storage").then(({ default: storage }) =>
          storage.removeItem("vitrine-facil-active-store"),
        );
        return;
      }
      void refreshUser(session.user.id);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [refreshUser]);

  useEffect(() => {
    if (!currentUser?.id) return;
    const refresh = () => void refreshUser(currentUser.id);
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    const channel = supabase.channel(`store-data-${currentUser.id}`);
    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "stores", filter: `owner_id=eq.${currentUser.id}` },
      refresh,
    );
    if (activeStoreId) {
      ["products", "product_variants", "sales", "finance_entries"].forEach((table) => {
        channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table, filter: `store_id=eq.${activeStoreId}` },
          () => void refreshStore(activeStoreId),
        );
      });
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "sale_items" },
        () => void refreshStore(activeStoreId),
      );
    }
    channel.subscribe();
    return () => {
      appStateSubscription.remove();
      void supabase.removeChannel(channel);
    };
  }, [currentUser?.id, activeStoreId, refreshStore, refreshUser]);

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
      isStoreDataReady,
      isDark,
      toggleTheme: () =>
        setIsDark((dark) => {
          const next = !dark;
          void import("@react-native-async-storage/async-storage").then(({ default: storage }) =>
            storage.setItem("vitrine-facil-theme", next ? "dark" : "light"),
          );
          return next;
        }),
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
          if (!data.session)
            return {
              ok: false,
              message:
                "O cadastro não foi concluído. Se este e-mail já foi usado, toque em 'Já tenho um usuário' para entrar.",
            };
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
          await refreshUser(data.user.id);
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
          await import("@react-native-async-storage/async-storage").then(({ default: storage }) =>
            storage.setItem("vitrine-facil-active-store", storeId),
          );
          await refreshStore(storeId);
        }),
      switchStore: (storeId) =>
        withProcessing("Trocando de loja...", async () => {
          if (!stores.some((store) => store.id === storeId)) return;
          setActiveStoreId(storeId);
          await import("@react-native-async-storage/async-storage").then(({ default: storage }) =>
            storage.setItem("vitrine-facil-active-store", storeId),
          );
          await refreshStore(storeId);
        }),
      addProduct: (product) =>
        withProcessing("Salvando produto...", async () => {
          if (!activeStoreId) return;
          const { error } = await supabase.rpc("save_product", {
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
          await refreshStore(activeStoreId);
        }),
      deleteProduct: (productId) =>
        withProcessing("Excluindo produto...", async () => {
          const { error } = await supabase
            .from("products")
            .delete()
            .eq("id", productId)
            .eq("store_id", activeStoreId ?? "");
          if (error) throw error;
          if (activeStoreId) await refreshStore(activeStoreId);
        }),
      updateProduct: (productId, product) =>
        withProcessing("Atualizando produto...", async () => {
          if (!activeStoreId) return;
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
          await refreshStore(activeStoreId);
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
          const { error } = await supabase.rpc("create_sale", {
            p_store_id: activeStoreId,
            p_product_id: sale.productId,
            p_quantity: sale.quantity,
            p_total: sale.total,
            p_payment: sale.payment,
            p_client_request_id: sale.clientRequestId ?? createRequestId(),
            p_variant_id: sale.variantId ?? null,
          });
          if (error) throw error;
          await refreshStore(activeStoreId);
        }),
      updateSale: (saleId, sale) =>
        withProcessing("Atualizando venda...", async () => {
          if (!activeStoreId) return;
          const { error } = await supabase.rpc("update_sale", {
            p_sale_id: saleId,
            p_product_id: sale.productId,
            p_quantity: sale.quantity,
            p_total: sale.total,
            p_payment: sale.payment,
            p_variant_id: sale.variantId ?? null,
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
      isDark,
      isRefreshing,
      processingCount,
      processingMessage,
      refreshCurrentStore,
      refreshStore,
      refreshUser,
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
