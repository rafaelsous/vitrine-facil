import {
  nextThemePreference,
  THEME_PREFERENCE_LABEL,
  type ThemePreference,
} from "../lib/themePreference";

describe("ciclo do botão de tema", () => {
  it("alterna claro → escuro → automático → claro", () => {
    expect(nextThemePreference("light")).toBe("dark");
    expect(nextThemePreference("dark")).toBe("system");
    expect(nextThemePreference("system")).toBe("light");
  });

  it("três toques voltam ao estado inicial, de qualquer ponto", () => {
    const starts: ThemePreference[] = ["system", "light", "dark"];
    for (const start of starts) {
      const afterThree = nextThemePreference(nextThemePreference(nextThemePreference(start)));
      expect(afterThree).toBe(start);
    }
  });

  it("rótulos em português para os três estados", () => {
    expect(THEME_PREFERENCE_LABEL.system).toBe("Automático");
    expect(THEME_PREFERENCE_LABEL.light).toBe("Claro");
    expect(THEME_PREFERENCE_LABEL.dark).toBe("Escuro");
  });
});
