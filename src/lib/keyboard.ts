import { Keyboard } from "react-native";

/**
 * Fecha o teclado e tira o foco do campo atual.
 *
 * Obrigatório antes de fechar modal/diálogo: no Android, ao fechar a
 * janela do modal o foco volta para o campo focável de trás (a busca
 * da lista) e o teclado reabre sozinho sobre a lista. Com o dismiss
 * antes do fechamento, não há foco para restaurar e a tela de trás
 * aparece sem teclado, como a usuária espera ao cancelar.
 */
export function dismissKeyboard() {
  Keyboard.dismiss();
}

/**
 * Respiro inferior de rodapé a partir do inset da área segura.
 *
 * NUNCA use `Math.max(insets.bottom, N)` direto: com o teclado aberto
 * no Android edge-to-edge, `insets.bottom` passa a ser a ALTURA DO
 * TECLADO (medido no aparelho em 2026-12-23: inset 312, rodapé da
 * venda cresceu de 130 para 442 e esmagou a área rolável a zero —
 * lista invisível e vão vazio até o teclado). O inset real de barra
 * de gestos/home indicator fica abaixo de 34; acima disso é teclado.
 */
export function bottomInsetPadding(bottomInset: number, minimum: number): number {
  return Math.max(Math.min(bottomInset, 34), minimum);
}

/**
 * Altura explícita do contêiner de um modal: janela menos teclado.
 *
 * Dentro de `Modal` no Expo Go a janela NÃO redimensiona com o
 * teclado como a janela principal (resize) — flex/resize ali colapsou
 * a lista e deixou vão vazio até o teclado (prints de 2026-12-23,
 * registrar/editar venda, mesmo com ScrollView comum). Por isso o
 * contêiner do modal recebe altura calculada, sem depender do host:
 *
 * - `fullHeight`: altura da janela sem teclado (guardada pelo hook);
 * - sem teclado: altura cheia;
 * - com teclado: `fullHeight - keyboardHeight`, nunca maior que a
 *   janela atual — se o host redimensionou, a janela atual já é
 *   `fullHeight - keyboardHeight` e o resultado é o mesmo, sem contar
 *   o teclado duas vezes.
 */
export function modalContainerHeight(
  windowHeight: number,
  fullHeight: number,
  keyboardHeight: number,
): number {
  const full = Math.max(fullHeight, keyboardHeight > 0 ? 0 : windowHeight);
  const target = keyboardHeight > 0 ? full - keyboardHeight : windowHeight;
  return Math.max(0, Math.min(windowHeight, target));
}
