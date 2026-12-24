import { isNetworkError } from "./outbox";

/**
 * Origem de um refresh de usuário/loja.
 *
 * - `background`: automático (abertura do app, voltar ao app depois
 *   de bloquear a tela, realtime, pós-sincronização). Ninguém pediu,
 *   então falha de rede/offline é engolida em silêncio: os dados em
 *   cache continuam na tela e a faixa "sem conexão" já comunica o
 *   estado. Mostrar erro aqui (toast, cartão na Home ou
 *   `console.error`, que vira aviso na tela no Expo Go) assusta sem
 *   ajudar — foi o bug de 2026-12-24 ao desbloquear o aparelho
 *   offline: "Falha ao atualizar usuário em segundo plano".
 * - `explicit`: ação da usuária (pull-to-refresh, "Tentar
 *   novamente", salvar, trocar de loja). Aí a falha aparece, porque
 *   ela está esperando o resultado daquilo que pediu.
 */
export type RefreshOrigin = "background" | "explicit";

/** Resultado de um refresh, para quem pediu explicitamente reagir. */
export type RefreshOutcome = { ok: true } | { ok: false; error: unknown };

/**
 * A falha deve aparecer para a usuária? Só em ação explícita ou
 * quando não é rede (erro de validação/permissão em segundo plano
 * continua visível: não é passageiro e esconder mascararia bug).
 */
export function shouldSurfaceRefreshError(origin: RefreshOrigin, error: unknown): boolean {
  return origin === "explicit" || !isNetworkError(error);
}

/**
 * Refreshes simultâneos são agrupados; se um pedido explícito entra
 * durante um automático (puxar para atualizar logo ao voltar ao
 * app), a rodada seguinte herda a origem explícita para a falha não
 * ser engolida como se ninguém tivesse pedido.
 */
export function mergeRefreshOrigin(current: RefreshOrigin, next: RefreshOrigin): RefreshOrigin {
  return current === "explicit" || next === "explicit" ? "explicit" : "background";
}
