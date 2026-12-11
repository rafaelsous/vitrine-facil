import { coverPhoto, MAX_PRODUCT_PHOTOS, remainingPhotoSlots } from "../lib/photos";

describe("fotos do produto", () => {
  it("limita a 5 fotos por produto", () => {
    expect(MAX_PRODUCT_PHOTOS).toBe(5);
    expect(remainingPhotoSlots(0)).toBe(5);
    expect(remainingPhotoSlots(3)).toBe(2);
    expect(remainingPhotoSlots(5)).toBe(0);
    expect(remainingPhotoSlots(7)).toBe(0);
  });

  it("a foto principal é a primeira da lista", () => {
    const photos = [
      { id: "1", path: "a.jpg", position: 0 },
      { id: "2", path: "b.jpg", position: 1 },
    ];
    expect(coverPhoto(photos)?.id).toBe("1");
    expect(coverPhoto([])).toBeUndefined();
  });
});
