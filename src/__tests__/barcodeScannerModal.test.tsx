import { Keyboard, Vibration } from "react-native";
import * as Camera from "expo-camera";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react-native";

import {
  BARCODE_TYPES,
  BarcodeScannerModal,
  SCAN_COOLDOWN_MS,
} from "../components/BarcodeScannerModal";
import { themeColors } from "../theme";

/**
 * Leitor de código de barras: permissão, leitura normalizada, trava
 * anti-repetição (callback dispara a cada quadro), lanterna, código
 * desconhecido e fechamento dispensando o teclado. Câmera é o mock
 * de jest/mocks/expo-camera.js; leitura se dispara chamando
 * onBarcodeScanned da CameraView simulada.
 */
const cameraMock = Camera as unknown as {
  __setCameraPermission: (permission: unknown) => void;
  __resetCameraPermission: () => void;
  __requestPermission: jest.Mock;
};

type ScannerProps = React.ComponentProps<typeof BarcodeScannerModal>;

function scannerProps(overrides: Partial<ScannerProps> = {}): ScannerProps {
  return {
    visible: true,
    isDark: false,
    title: "Ler código de barras",
    onClose: jest.fn(),
    onScanned: jest.fn(),
    ...overrides,
  };
}

async function scan(data: string) {
  const camera = screen.getByTestId("barcode-camera", { includeHiddenElements: true });
  await act(async () => camera.props.onBarcodeScanned({ data }));
}

let now: number;

beforeEach(() => {
  now = 1_000_000;
  jest.spyOn(Date, "now").mockImplementation(() => now);
});

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  cameraMock.__resetCameraPermission();
});

describe("BarcodeScannerModal com permissão concedida", () => {
  it("mostra câmera traseira com os formatos de produto e instrução simples", async () => {
    await render(<BarcodeScannerModal {...scannerProps()} />);
    expect(screen.getByText("Ler código de barras", { includeHiddenElements: true })).toBeTruthy();
    expect(
      screen.getByText("Aponte a câmera para o código de barras do produto.", {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    const camera = screen.getByTestId("barcode-camera", { includeHiddenElements: true });
    expect(camera.props.facing).toBe("back");
    expect(camera.props.enableTorch).toBe(false);
    expect(camera.props.barcodeScannerSettings.barcodeTypes).toEqual(BARCODE_TYPES);
    expect(BARCODE_TYPES).toContain("ean13");
    expect(screen.getByLabelText("Cancelar leitura", { includeHiddenElements: true })).toBeTruthy();
  });

  it("leitura chama onScanned normalizado e vibra uma vez", async () => {
    const onScanned = jest.fn();
    const vibrate = jest.spyOn(Vibration, "vibrate").mockImplementation(() => undefined);
    vibrate.mockClear();
    await render(<BarcodeScannerModal {...scannerProps({ onScanned })} />);
    await scan(" 789 1234 567890 ");
    expect(onScanned).toHaveBeenCalledWith("7891234567890");
    expect(vibrate).toHaveBeenCalledWith(60);
  });

  it("código vazio ou só espaços é ignorado sem vibrar", async () => {
    const onScanned = jest.fn();
    const vibrate = jest.spyOn(Vibration, "vibrate").mockImplementation(() => undefined);
    vibrate.mockClear();
    await render(<BarcodeScannerModal {...scannerProps({ onScanned })} />);
    await scan("   ");
    expect(onScanned).not.toHaveBeenCalled();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("trava anti-repetição: mesmo quadro não vira várias unidades", async () => {
    const onScanned = jest.fn(() => ({ ok: true, message: "Adicionado: Vestido" }));
    await render(<BarcodeScannerModal {...scannerProps({ onScanned, continuous: true })} />);
    await scan("7891234567890");
    // Quadros seguintes dentro da pausa, mesmo de outro código.
    now += SCAN_COOLDOWN_MS - 1;
    await scan("7891234567890");
    await scan("1111111111111");
    expect(onScanned).toHaveBeenCalledTimes(1);
    // Depois da pausa, ler de novo é de propósito: segunda unidade.
    now += 1;
    await scan("7891234567890");
    expect(onScanned).toHaveBeenCalledTimes(2);
  });

  it("contínuo mostra retorno sobre a câmera e botão Concluir", async () => {
    const onScanned = jest
      .fn()
      .mockReturnValueOnce({ ok: true, message: "Adicionado: Vestido Midi" })
      .mockReturnValueOnce({ ok: false, message: "Sem estoque de Vestido Midi" });
    await render(<BarcodeScannerModal {...scannerProps({ onScanned, continuous: true })} />);
    expect(
      screen.getByText(/ele entra na venda e a câmera continua lendo/, {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    expect(
      screen.getByLabelText("Concluir leitura e voltar à venda", { includeHiddenElements: true }),
    ).toBeTruthy();

    await scan("7891234567890");
    const okBanner = screen.getByText("Adicionado: Vestido Midi", {
      includeHiddenElements: true,
    });
    expect(okBanner.parent?.props.style.backgroundColor).toBe("#065F46");

    now += SCAN_COOLDOWN_MS;
    await scan("7891234567890");
    const errorBanner = screen.getByText("Sem estoque de Vestido Midi", {
      includeHiddenElements: true,
    });
    expect(errorBanner.parent?.props.style.backgroundColor).toBe("#B91C1C");
    expect(
      screen.queryByText("Adicionado: Vestido Midi", { includeHiddenElements: true }),
    ).toBeNull();
  });

  it("lanterna liga e desliga refletindo na câmera e no rótulo", async () => {
    await render(<BarcodeScannerModal {...scannerProps()} />);
    await fireEvent.press(screen.getByLabelText("Ligar lanterna", { includeHiddenElements: true }));
    expect(
      screen.getByTestId("barcode-camera", { includeHiddenElements: true }).props.enableTorch,
    ).toBe(true);
    const off = screen.getByLabelText("Desligar lanterna", { includeHiddenElements: true });
    expect(off.props.accessibilityState.selected).toBe(true);
    await fireEvent.press(off);
    expect(
      screen.getByTestId("barcode-camera", { includeHiddenElements: true }).props.enableTorch,
    ).toBe(false);
    expect(
      screen.getByLabelText("Ligar lanterna", { includeHiddenElements: true }).props
        .accessibilityState.selected,
    ).toBe(false);
  });

  it("fechar pelo X e pelo Cancelar dispensa o teclado", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
    dismiss.mockClear();
    const props = scannerProps();
    await render(<BarcodeScannerModal {...props} />);
    await fireEvent.press(
      screen.getByLabelText("Fechar leitor de código", { includeHiddenElements: true }),
    );
    await fireEvent.press(
      screen.getByLabelText("Cancelar leitura", { includeHiddenElements: true }),
    );
    expect(props.onClose).toHaveBeenCalledTimes(2);
    expect(dismiss).toHaveBeenCalledTimes(2);
  });

  it("fechar limpa retorno e lanterna para a próxima abertura", async () => {
    const onScanned = jest.fn(() => ({ ok: true, message: "Adicionado: Bolsa" }));
    const props = scannerProps({ onScanned, continuous: true });
    const view = await render(<BarcodeScannerModal {...props} />);
    await scan("7891234567890");
    expect(screen.getByText("Adicionado: Bolsa", { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Ligar lanterna", { includeHiddenElements: true }));
    await fireEvent.press(
      screen.getByLabelText("Fechar leitor de código", { includeHiddenElements: true }),
    );
    await view.rerender(<BarcodeScannerModal {...props} visible={false} />);
    await view.rerender(<BarcodeScannerModal {...props} visible />);
    expect(screen.queryByText("Adicionado: Bolsa", { includeHiddenElements: true })).toBeNull();
    expect(
      screen.getByTestId("barcode-camera", { includeHiddenElements: true }).props.enableTorch,
    ).toBe(false);
  });

  it("tema escuro pinta título e fundo com os tokens escuros", async () => {
    await render(<BarcodeScannerModal {...scannerProps({ isDark: true })} />);
    expect(
      screen.getByText("Ler código de barras", { includeHiddenElements: true }).props.style.color,
    ).toBe(themeColors.dark.text);
  });
});

describe("BarcodeScannerModal com código desconhecido", () => {
  it("folha bloqueia novas leituras e oferece cadastrar ou continuar", async () => {
    const onScanned = jest.fn();
    const onRegisterUnknown = jest.fn();
    const onDismissUnknown = jest.fn();
    await render(
      <BarcodeScannerModal
        {...scannerProps({
          onScanned,
          continuous: true,
          unknownCode: "9999999999999",
          onRegisterUnknown,
          onDismissUnknown,
        })}
      />,
    );
    expect(screen.getByText("Código não encontrado", { includeHiddenElements: true })).toBeTruthy();
    expect(
      screen.getByText(/Nenhum produto usa o código 9999999999999/, {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    await scan("7891234567890");
    expect(onScanned).not.toHaveBeenCalled();
    await fireEvent.press(
      screen.getByLabelText("Cadastrar produto com este código", { includeHiddenElements: true }),
    );
    expect(onRegisterUnknown).toHaveBeenCalledTimes(1);
    await fireEvent.press(
      screen.getByLabelText("Continuar lendo códigos", { includeHiddenElements: true }),
    );
    expect(onDismissUnknown).toHaveBeenCalledTimes(1);
  });

  it("continuar lendo libera a trava: reler o mesmo código entra na hora", async () => {
    const onScanned = jest.fn();
    const props = scannerProps({ onScanned, continuous: true, onDismissUnknown: jest.fn() });
    const view = await render(<BarcodeScannerModal {...props} />);
    await scan("9999999999999");
    expect(onScanned).toHaveBeenCalledTimes(1);
    // Venda respondeu "desconhecido": folha aparece sobre a câmera.
    await view.rerender(<BarcodeScannerModal {...props} unknownCode="9999999999999" />);
    await fireEvent.press(
      screen.getByLabelText("Continuar lendo códigos", { includeHiddenElements: true }),
    );
    await view.rerender(<BarcodeScannerModal {...props} unknownCode={null} />);
    // Sem esperar a pausa: a folha dispensada zerou a trava.
    await scan("9999999999999");
    expect(onScanned).toHaveBeenCalledTimes(2);
  });

  it("retorno anterior some enquanto a folha de desconhecido está aberta", async () => {
    const onScanned = jest.fn(() => ({ ok: true, message: "Adicionado: Saia" }));
    const props = scannerProps({ onScanned, continuous: true });
    const view = await render(<BarcodeScannerModal {...props} />);
    await scan("7891234567890");
    expect(screen.getByText("Adicionado: Saia", { includeHiddenElements: true })).toBeTruthy();
    await view.rerender(<BarcodeScannerModal {...props} unknownCode="9999999999999" />);
    expect(screen.queryByText("Adicionado: Saia", { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText("Código não encontrado", { includeHiddenElements: true })).toBeTruthy();
  });
});

describe("BarcodeScannerModal sem permissão", () => {
  it("permissão ainda carregando mostra preparando, sem câmera nem rodapé", async () => {
    cameraMock.__setCameraPermission(null);
    await render(<BarcodeScannerModal {...scannerProps()} />);
    expect(
      screen.getByText("Preparando a câmera...", { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.queryByTestId("barcode-camera", { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByLabelText("Cancelar leitura", { includeHiddenElements: true })).toBeNull();
  });

  it("negada explica a saída manual, pede permissão e voltar fecha", async () => {
    cameraMock.__setCameraPermission({ granted: false, canAskAgain: true, status: "denied" });
    const props = scannerProps();
    await render(<BarcodeScannerModal {...props} />);
    expect(screen.getByText("Câmera sem permissão", { includeHiddenElements: true })).toBeTruthy();
    expect(
      screen.getByText(/digite o código manualmente/, { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.queryByTestId("barcode-camera", { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByLabelText("Cancelar leitura", { includeHiddenElements: true })).toBeNull();

    await fireEvent.press(
      screen.getByLabelText("Permitir uso da câmera para ler código de barras", {
        includeHiddenElements: true,
      }),
    );
    expect(cameraMock.__requestPermission).toHaveBeenCalledTimes(1);

    await fireEvent.press(
      screen.getByLabelText("Voltar sem ler código", { includeHiddenElements: true }),
    );
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});
