import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { NavigationContext } from "@react-navigation/native";
import { CollapsibleSection } from "../components/CollapsibleSection";

import {
  BlurredValue,
  LimitBar,
  ProBadge,
  ProLockedButton,
  ProLockedRow,
  useProSheet,
} from "../components/ProGate";

function Harness() {
  const proSheet = useProSheet();
  return (
    <>
      <ProLockedButton
        label="+ Cadastrar outra loja"
        feature={{ title: "Mais de uma loja", phrase: "O plano gratuito tem 1 loja." }}
        onPress={proSheet.showPro}
      />
      {proSheet.element}
    </>
  );
}

describe("gates visuais Pro", () => {
  it("selo, barrinha e valor borrado sem revelar número", async () => {
    await render(
      <>
        <ProBadge />
        <LimitBar used={14} limit={20} label="produtos" />
        <BlurredValue />
      </>,
    );
    expect(screen.getAllByText("PRO").length).toBeGreaterThan(0);
    expect(screen.getByText("14 de 20 produtos")).toBeTruthy();
    expect(screen.getByLabelText("Valor do plano Pro")).toBeTruthy();
  });

  it("tocar no botão travado abre folha curta com benefícios e Entendi fecha", async () => {
    await render(<Harness />);
    await fireEvent.press(screen.getByLabelText(/Cadastrar outra loja/));
    expect(screen.getAllByText("Mais de uma loja").length).toBeGreaterThan(0);
    expect(screen.getByText("Produtos ilimitados e até 5 fotos por produto")).toBeTruthy();
    await fireEvent.press(screen.getByText("Entendi"));
    expect(screen.queryAllByText("Mais de uma loja")).toHaveLength(0);
  });

  it("modal reseta ao sair da tela e não reabre ao voltar", async () => {
    const listeners: Record<string, () => void> = {};
    const navigation = {
      addListener: (event: string, cb: () => void) => {
        listeners[event] = cb;
        return () => undefined;
      },
    };
    await render(
      <NavigationContext.Provider value={navigation as never}>
        <Harness />
      </NavigationContext.Provider>,
    );
    await fireEvent.press(screen.getByLabelText(/Cadastrar outra loja/));
    expect(screen.getByText("Entendi")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/Cadastrar outra loja/));
    await act(async () => listeners.blur());
    expect(screen.queryByText("Entendi")).toBeNull();
    await act(async () => listeners.focus());
    expect(screen.queryByText("Entendi")).toBeNull();
  });

  it("seção travada abre o Pro direto, sem expandir", async () => {
    const onLockedPress = jest.fn();
    await render(
      <CollapsibleSection
        title="Catálogo por link"
        badge={<ProBadge />}
        onLockedPress={onLockedPress}
      >
        <></>
      </CollapsibleSection>,
    );
    await fireEvent.press(screen.getByLabelText(/Catálogo por link/));
    expect(onLockedPress).toHaveBeenCalledTimes(1);
  });

  it("linha travada chama o gate com o recurso", async () => {
    const onPress = jest.fn();
    await render(
      <ProLockedRow
        title="Filtros"
        feature={{ title: "Financeiro completo", phrase: "Filtre por período." }}
        onPress={onPress}
      />,
    );
    await fireEvent.press(screen.getByLabelText(/Filtros/));
    expect(onPress).toHaveBeenCalledWith({
      title: "Financeiro completo",
      phrase: "Filtre por período.",
    });
    expect(screen.getByText("PRO")).toBeTruthy();
  });
});
