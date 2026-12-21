import { act, cleanup, fireEvent, render, screen } from "@testing-library/react-native";

import { Button } from "../components/Button";
import { Chip } from "../components/Chip";
import { DateField, formatDateBR } from "../components/DateField";
import { ToastViewport } from "../components/Toast";
import { notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import { themeColors } from "../theme";

afterEach(async () => {
  await cleanup();
});

describe("Chip", () => {
  it("mostra estado selecionado e responde ao toque", async () => {
    const onPress = jest.fn();
    await render(<Chip label="Roupas" selected onPress={onPress} />);
    const chip = screen.getByLabelText("Roupas");
    expect(chip.props.accessibilityState.selected).toBe(true);
    fireEvent.press(chip);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("pressionar e soltar não quebra o chip", async () => {
    await render(<Chip label="Bolsas" selected={false} onPress={jest.fn()} />);
    const chip = screen.getByLabelText("Bolsas");
    await fireEvent(chip, "pressIn");
    await fireEvent(chip, "pressOut");
    expect(chip).toBeTruthy();
  });

  it("não selecionado anuncia selected=false", async () => {
    await render(<Chip label="Calçados" selected={false} onPress={jest.fn()} />);
    expect(screen.getByLabelText("Calçados").props.accessibilityState.selected).toBe(false);
  });
});

describe("Button", () => {
  it("desabilitado não chama onPress e anuncia o estado", async () => {
    const onPress = jest.fn();
    await render(<Button label="Salvar produto" onPress={onPress} disabled />);
    const button = screen.getByLabelText("Salvar produto");
    expect(button.props.accessibilityState.disabled).toBe(true);
    fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("destrutivo chama onPress", async () => {
    const onPress = jest.fn();
    await render(<Button label="Sair" onPress={onPress} destructive />);
    fireEvent.press(screen.getByLabelText("Sair"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("secundário chama onPress", async () => {
    const onPress = jest.fn();
    await render(<Button label="Cancelar" onPress={onPress} secondary />);
    fireEvent.press(screen.getByLabelText("Cancelar"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("loading anuncia ocupado e não chama onPress", async () => {
    const onPress = jest.fn();
    await render(<Button label="Salvando" onPress={onPress} loading />);
    const button = screen.getByLabelText("Salvando");
    expect(button.props.accessibilityState.busy).toBe(true);
    fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("habilitado chama onPress", async () => {
    const onPress = jest.fn();
    await render(<Button label="Salvar" onPress={onPress} />);
    fireEvent.press(screen.getByLabelText("Salvar"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("ToastViewport", () => {
  it("exibe sucesso, atenção e erro com rótulo do tipo", async () => {
    await render(<ToastViewport isDark={false} />);
    await act(async () => notifySuccess("Produto cadastrado."));
    await act(async () => notifyWarning("Confira a quantidade."));
    await act(async () => notifyError("Não foi possível salvar."));
    expect(screen.getByLabelText("Sucesso: Produto cadastrado.")).toBeTruthy();
    expect(screen.getByLabelText("Atenção: Confira a quantidade.")).toBeTruthy();
    expect(screen.getByLabelText("Erro: Não foi possível salvar.")).toBeTruthy();
  });
});

describe("DateField", () => {
  it("formata dd/MM/yyyy", async () => {
    expect(formatDateBR(new Date(2026, 11, 5))).toBe("05/12/2026");
    expect(formatDateBR(new Date(2026, 0, 31))).toBe("31/01/2026");
  });

  it("mostra a data e abre o calendário ao tocar", async () => {
    await render(
      <DateField label="Data inicial" value={new Date(2026, 11, 1)} onChange={jest.fn()} />,
    );
    const field = screen.getByText("01/12/2026", { includeHiddenElements: true });
    await fireEvent.press(field);
    expect(screen.getByTestId("date-time-picker")).toBeTruthy();
  });
});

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
