import { themeColors } from "../theme";

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const [r, g, b] = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("contraste do tema claro (WCAG AA)", () => {
  const light = themeColors.light;
  const textColors = [
    light.text,
    light.muted,
    light.primaryText,
    light.success,
    light.warning,
    light.danger,
    light.placeholder,
  ];

  it("textos têm pelo menos 4,5:1 sobre fundo, cartão e item selecionado", async () => {
    for (const color of textColors) {
      for (const background of [light.background, light.surface, light.selectedSurface]) {
        expect(contrast(color, background)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("bordas de cartões e campos têm pelo menos 3:1", async () => {
    expect(contrast(light.border, light.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(light.inputBorder, light.surface)).toBeGreaterThanOrEqual(3);
  });

  it("texto sobre o botão destrutivo tem pelo menos 4,5:1 nos dois temas", async () => {
    expect(contrast(light.onDanger, light.dangerBackground)).toBeGreaterThanOrEqual(4.5);
    const dark = themeColors.dark;
    expect(contrast(dark.onDanger, dark.dangerBackground)).toBeGreaterThanOrEqual(4.5);
  });

  it("texto sobre o botão primário e desabilitado têm pelo menos 4,5:1", async () => {
    expect(contrast(light.onPrimary, light.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(light.disabledText, light.disabledBackground)).toBeGreaterThanOrEqual(4.5);
  });
});
