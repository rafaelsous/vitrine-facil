import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { pickProductPhotosFromGallery, takeProductPhoto } from "../lib/productPhotos";

jest.mock("expo-image-picker", () => ({
  MediaTypeOptions: { Images: "Images" },
  requestMediaLibraryPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
}));

jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  manipulateAsync: jest.fn(),
}));

const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;
const manipulator = ImageManipulator as jest.Mocked<typeof ImageManipulator>;

beforeEach(() => {
  jest.clearAllMocks();
  manipulator.manipulateAsync.mockImplementation(async (uri: string) => ({
    uri: `${uri}-preparada.jpg`,
    width: 1600,
    height: 1200,
  }));
});

describe("pickProductPhotosFromGallery", () => {
  it("não abre a galeria quando já atingiu o limite de fotos", async () => {
    await expect(pickProductPhotosFromGallery(5)).resolves.toEqual([]);
    expect(picker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
  });

  it("exige permissão de acesso às fotos", async () => {
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: false } as never);
    await expect(pickProductPhotosFromGallery(0)).rejects.toThrow(
      "Permita o acesso às fotos para escolher imagens do produto.",
    );
  });

  it("retorna vazio quando a seleção é cancelada", async () => {
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: true } as never);
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null } as never);
    await expect(pickProductPhotosFromGallery(2)).resolves.toEqual([]);
  });

  it("limita a seleção às vagas restantes e prepara cada foto", async () => {
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: true } as never);
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file:///a.jpg" }, { uri: "file:///b.jpg" }, { uri: "file:///c.jpg" }],
    } as never);

    await expect(pickProductPhotosFromGallery(3)).resolves.toEqual([
      "file:///a.jpg-preparada.jpg",
      "file:///b.jpg-preparada.jpg",
    ]);
    expect(picker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ allowsMultipleSelection: true, selectionLimit: 2 }),
    );
    expect(manipulator.manipulateAsync).toHaveBeenCalledWith(
      "file:///a.jpg",
      [{ resize: { width: 1600 } }],
      { compress: 0.8, format: "jpeg" },
    );
  });
});

describe("takeProductPhoto", () => {
  it("exige permissão de acesso à câmera", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false } as never);
    await expect(takeProductPhoto()).rejects.toThrow(
      "Permita o acesso à câmera para fotografar o produto.",
    );
  });

  it("retorna undefined quando a foto é cancelada", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true } as never);
    picker.launchCameraAsync.mockResolvedValue({ canceled: true, assets: null } as never);
    await expect(takeProductPhoto()).resolves.toBeUndefined();
  });

  it("fotografa e prepara a foto para upload", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true } as never);
    picker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file:///camera.jpg" }],
    } as never);
    await expect(takeProductPhoto()).resolves.toBe("file:///camera.jpg-preparada.jpg");
  });
});
