/**
 * Acesso seguro ao react-native-share (módulo nativo RNShare).
 *
 * Ele NÃO existe no Expo Go, mas o `require` tardio não é detecção
 * confiável: o JS da biblioteca carrega e `shareSingle`/`open`
 * existem; quem lança o Invariant Violation
 * ("TurboModuleRegistry.getEnforcing(...): 'RNShare' could not be
 * found") é a chamada nativa — tarde demais para cair na reserva e
 * com detalhe interno vazando para a tela.
 *
 * Detecção antes de chamar, duas checagens que se complementam:
 * - `Constants.executionEnvironment === "storeClient"` é o Expo Go
 *   (SDK 58; `appOwnership` está depreciado em favor dele);
 * - `TurboModuleRegistry.get("RNShare")` (sem enforcing) retorna
 *   null quando o módulo não está registrado no binário, sem lançar.
 *
 * Só com as duas favoráveis o require acontece. Fora isso, quem
 * chama usa a reserva (folha do sistema / expo-sharing).
 */
import Constants from "expo-constants";
import { TurboModuleRegistry } from "react-native";

type NativeShare = typeof import("react-native-share").default;

/** true somente fora do Expo Go e com o módulo nativo registrado. */
export function isNativeShareAvailable(): boolean {
  if (Constants.executionEnvironment === "storeClient") return false;
  return TurboModuleRegistry.get("RNShare") != null;
}

/** Módulo carregado, ou undefined no Expo Go / sem o nativo. */
export function loadNativeShare(): NativeShare | undefined {
  if (!isNativeShareAvailable()) return undefined;
  try {
    return require("react-native-share").default as NativeShare;
  } catch (error) {
    console.warn("react-native-share indisponível:", error);
    return undefined;
  }
}

/** Erro de módulo nativo ausente (defesa extra, nunca vai à tela). */
export function isNativeShareMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /RNShare.*could not be found/i.test(message);
}
