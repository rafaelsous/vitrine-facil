/**
 * Tokens visuais do Vitrine Fácil.
 *
 * As cores de texto foram escolhidas para atingir pelo menos 4,5:1 de
 * contraste (WCAG AA) sobre as superfícies dos dois temas. A fonte é a
 * do sistema (Roboto no Android), que respeita o tamanho de fonte
 * configurado pela usuária no aparelho.
 */
export const themeColors = {
  light: {
    // Fundo visivelmente mais escuro que os cartões brancos e bordas
    // fortes o bastante para delimitar cartões/campos (antes ~1,4:1).
    background: "#E9EEF5",
    surface: "#FFFFFF",
    selectedSurface: "#E7DEFC",
    text: "#0B1220",
    muted: "#3D4A61",
    primary: "#5B21B6",
    onPrimary: "#FFFFFF",
    primaryText: "#5B21B6",
    success: "#065F46",
    warning: "#92400E",
    danger: "#991B1B",
    dangerBackground: "#991B1B",
    onDanger: "#FFFFFF",
    border: "#6E8099",
    inputBorder: "#5B6B82",
    placeholder: "#4B5B73",
    tabBar: "#FFFFFF",
    tabActive: "#5B21B6",
    tabInactive: "#3D4A61",
    disabledBackground: "#D7DEE8",
    disabledText: "#3D4A61",
    skeleton: "#A9B8CC",
  },
  dark: {
    background: "#020617",
    surface: "#0F172A",
    selectedSurface: "#2E1065",
    text: "#F8FAFC",
    muted: "#CBD5E1",
    primary: "#7C3AED",
    onPrimary: "#FFFFFF",
    primaryText: "#C4B5FD",
    success: "#6EE7B7",
    warning: "#FCD34D",
    danger: "#FCA5A5",
    // Fundo de botão destrutivo: o danger acima é cor de TEXTO sobre
    // superfície escura (rosa claro, 9,4:1); como fundo com texto
    // branco ele caía para 1,9:1. Este vermelho escuro dá 6,5:1.
    dangerBackground: "#B91C1C",
    onDanger: "#FFFFFF",
    border: "#334155",
    inputBorder: "#64748B",
    placeholder: "#94A3B8",
    tabBar: "#0F172A",
    tabActive: "#C4B5FD",
    tabInactive: "#CBD5E1",
    disabledBackground: "#1E293B",
    disabledText: "#94A3B8",
    skeleton: "#334155",
  },
} as const;

export type ThemeColors = (typeof themeColors)["light"] | (typeof themeColors)["dark"];

export function getThemeColors(isDark: boolean): ThemeColors {
  return isDark ? themeColors.dark : themeColors.light;
}
