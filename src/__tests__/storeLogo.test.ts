import * as FileSystem from "expo-file-system/legacy";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { pickStoreLogo, uploadStoreLogo } from "../lib/storeLogo";

jest.mock("expo-image-picker", () => ({
  MediaTypeOptions: { Images: "Images" },
  launchImageLibraryAsync: jest.fn(),
}));

jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  manipulateAsync: jest.fn(),
}));

jest.mock("expo-file-system/legacy", () => ({
  EncodingType: { Base64: "base64" },
  readAsStringAsync: jest.fn(),
}));

const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;
const manipulator = ImageManipulator as jest.Mocked<typeof ImageManipulator>;
const fileSystem = FileSystem as jest.Mocked<typeof FileSystem>;

beforeEach(() => {
  jest.clearAllMocks();
});

describe("pickStoreLogo", () => {
  it("retorna undefined quando a seleção é cancelada", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null } as never);
    await expect(pickStoreLogo()).resolves.toBeUndefined();
    expect(manipulator.manipulateAsync).not.toHaveBeenCalled();
  });

  it("recorta quadrado e redimensiona a logo para 512x512", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file:///logo-original.png" }],
    } as never);
    manipulator.manipulateAsync.mockResolvedValue({
      uri: "file:///logo-512.jpg",
      width: 512,
      height: 512,
    } as never);

    await expect(pickStoreLogo()).resolves.toBe("file:///logo-512.jpg");
    expect(picker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ allowsEditing: true, aspect: [1, 1], selectionLimit: 1 }),
    );
    expect(manipulator.manipulateAsync).toHaveBeenCalledWith(
      "file:///logo-original.png",
      [{ resize: { width: 512, height: 512 } }],
      { compress: 0.82, format: "jpeg" },
    );
  });
});

describe("uploadStoreLogo", () => {
  it("lê o arquivo em base64 e monta o caminho da logo da loja", async () => {
    // "logo" em base64; decode devolve o ArrayBuffer correspondente.
    fileSystem.readAsStringAsync.mockResolvedValue("bG9nbw==" as never);

    const { body, path } = await uploadStoreLogo("user-1", "store-2", "file:///logo-512.jpg");

    expect(fileSystem.readAsStringAsync).toHaveBeenCalledWith("file:///logo-512.jpg", {
      encoding: "base64",
    });
    expect(new TextDecoder().decode(body)).toBe("logo");
    expect(path).toMatch(/^user-1\/store-2\/logo-\d+\.jpg$/);
  });
});
