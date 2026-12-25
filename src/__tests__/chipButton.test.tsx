import { fireEvent, render, screen } from "@testing-library/react-native";

import { Button } from "../components/Button";
import { Chip } from "../components/Chip";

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
