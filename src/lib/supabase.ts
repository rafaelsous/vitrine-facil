import AsyncStorage from "@react-native-async-storage/async-storage";

import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.EXPO_PUBLIC_SUPABASE_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

/**
 * Timeout de rede: em dados móveis/internet ruim, uma requisição pode
 * ficar pendurada para sempre e o app parece travado (ex.: login que
 * nunca responde). Com AbortController, ela falha em tempo conhecido e
 * a tela mostra o erro de conexão para tentar de novo.
 * - Requisições comuns (Auth, banco, RPC): 25s.
 * - Storage (upload/download de fotos e logo): 120s, porque arquivo em
 *   rede lenta demora legitimamente mais que uma consulta.
 */
const REQUEST_TIMEOUT_MS = 25_000;
const STORAGE_TIMEOUT_MS = 120_000;

function timeoutForUrl(url: string): number {
  return url.includes("/storage/v1/") ? STORAGE_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  let url: string;
  if (typeof input === "string") url = input;
  else if (input instanceof URL) url = input.href;
  else url = input.url;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutForUrl(url));
  // Respeita um cancelamento externo, se quem chamou passou um signal.
  const externalSignal = init?.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    // Transforma o AbortError do timeout numa mensagem reconhecível
    // pelas telas (getOperationErrorMessage/getAuthErrorMessage).
    if (error instanceof Error && error.name === "AbortError" && !externalSignal?.aborted) {
      throw new Error("A conexão demorou demais e a requisição foi cancelada (timeout de rede).");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export const supabase = createClient(
  supabaseUrl ?? "https://placeholder.supabase.co",
  supabaseKey ?? "placeholder-key",
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
    global: { fetch: fetchWithTimeout },
  },
);
