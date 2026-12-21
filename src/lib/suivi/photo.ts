// Réduction d'une photo prise sur la tablette avant envoi : JPEG d'au plus
// 1000 px de côté (≈ 60 à 150 Ko), pour rester léger hors connexion et sous
// la limite du serveur (700 000 caractères).

export const PHOTO_MAX_COTE = 1000;
export const PHOTO_MAX_CARACTERES = 700_000;

async function charger(file: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      /* format non pris en charge par createImageBitmap : repli <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Ramène `cote` et la qualité pour que l'image tienne sous la limite. */
export function dimensions(w: number, h: number, max = PHOTO_MAX_COTE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

export async function reduirePhoto(file: Blob): Promise<string> {
  const img = await charger(file);
  for (const [cote, qualite] of [
    [PHOTO_MAX_COTE, 0.72],
    [800, 0.62],
    [600, 0.55],
  ] as const) {
    const { w, h } = dimensions(img.width, img.height, cote);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) break;
    ctx.drawImage(img, 0, 0, w, h);
    const data = canvas.toDataURL("image/jpeg", qualite);
    if (data.startsWith("data:image/jpeg;base64,") && data.length <= PHOTO_MAX_CARACTERES)
      return data;
  }
  throw new Error("Photo illisible : reprenez la photo.");
}
