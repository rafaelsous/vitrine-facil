export const MAX_PRODUCT_PHOTOS = 5;

export type ProductPhoto = {
  id: string;
  path: string;
  position: number;
  url?: string;
};

/** Foto principal (capa): a primeira da lista ordenada por position. */
export function coverPhoto(photos: ProductPhoto[]): ProductPhoto | undefined {
  return photos[0];
}

export function remainingPhotoSlots(currentCount: number): number {
  return Math.max(0, MAX_PRODUCT_PHOTOS - currentCount);
}
