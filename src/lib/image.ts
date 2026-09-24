/**
 * Compression d'images côté client (photos des biens).
 * Redimensionne à ~1024px max et ré-encode en JPEG 0.8 —
 * réduit une photo caméra de 4-8 Mo à ~150-300 Ko.
 */
export async function compressImage(
  file: File,
  maxDim = 1024,
  quality = 0.8,
): Promise<Blob> {
  if (!file.type.startsWith("image/")) {
    throw new Error("not-image");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no-canvas-2d");
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (!blob) throw new Error("encode-failed");
    return blob;
  } finally {
    bitmap.close();
  }
}

/** Convertit un Blob en File nommée (l'upload Convex exige un File/Blob). */
export function blobToJpegFile(blob: Blob, index: number): File {
  const name = `photo-${Date.now()}-${index}.jpg`;
  return new File([blob], name, { type: "image/jpeg" });
}
