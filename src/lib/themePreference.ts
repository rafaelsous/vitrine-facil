/**
 * Preferência de tema: "system" (automático, acompanha o dispositivo,
 * padrão), "light" (claro) ou "dark" (escuro). O botão único da aba
 * Conta alterna no ciclo claro → escuro → automático → claro.
 */
export type ThemePreference = "system" | "light" | "dark";

export const THEME_PREFERENCE_LABEL: Record<ThemePreference, string> = {
  system: "Automático",
  light: "Claro",
  dark: "Escuro",
};

const NEXT_THEME_PREFERENCE: Record<ThemePreference, ThemePreference> = {
  light: "dark",
  dark: "system",
  system: "light",
};

export function nextThemePreference(current: ThemePreference): ThemePreference {
  return NEXT_THEME_PREFERENCE[current];
}
