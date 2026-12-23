import Constants from "expo-constants";
import { TurboModuleRegistry } from "react-native";

import { isNativeShareAvailable, isNativeShareMissing, loadNativeShare } from "../lib/nativeShare";

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { executionEnvironment: "bare" },
}));

jest.mock("react-native", () => ({
  TurboModuleRegistry: { get: jest.fn(() => ({})) },
}));

jest.mock("react-native-share", () => ({
  __esModule: true,
  default: { shareSingle: jest.fn(), open: jest.fn() },
}));

const constantsMock = Constants as { executionEnvironment: string };
const getMock = TurboModuleRegistry.get as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  constantsMock.executionEnvironment = "bare";
  getMock.mockReturnValue({});
});

describe("isNativeShareAvailable / loadNativeShare", () => {
  it("Expo Go (storeClient): indisponível mesmo se o registro responder", () => {
    constantsMock.executionEnvironment = "storeClient";
    expect(isNativeShareAvailable()).toBe(false);
    expect(loadNativeShare()).toBeUndefined();
  });

  it("fora do Expo Go sem o módulo registrado: indisponível, sem lançar", () => {
    getMock.mockReturnValue(null);
    expect(isNativeShareAvailable()).toBe(false);
    expect(loadNativeShare()).toBeUndefined();
  });

  it("build com o módulo registrado: disponível e carrega", () => {
    expect(isNativeShareAvailable()).toBe(true);
    expect(loadNativeShare()?.shareSingle).toBeDefined();
    expect(getMock).toHaveBeenCalledWith("RNShare");
  });
});

describe("isNativeShareMissing", () => {
  it("reconhece o Invariant do RNShare e não confunde com cancelamento", () => {
    expect(
      isNativeShareMissing(
        new Error(
          "Invariant Violation: TurboModuleRegistry.getEnforcing(...): 'RNShare' could not be found.",
        ),
      ),
    ).toBe(true);
    expect(isNativeShareMissing(new Error("Share cancelled"))).toBe(false);
    expect(isNativeShareMissing(new Error("WhatsApp not installed"))).toBe(false);
  });
});
