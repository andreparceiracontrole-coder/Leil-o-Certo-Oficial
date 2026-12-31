// Utilidades da versão GitHub/Vercel que substituem o SDK do Muse:
// faixa da área segura do celular e leitura/compressão da foto do produto.

export function SafeAreaTopScrim({ backgroundColor }: { backgroundColor: string }) {
  return (
    <div
      aria-hidden
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: "env(safe-area-inset-top, 0px)",
        backgroundColor,
        zIndex: 40,
        pointerEvents: "none",
      }}
    />
  );
}

/**
 * Lê a foto escolhida pelo ADM e devolve em base64. Fotos grandes são
 * reduzidas (máx. 1200px, JPEG) para caber no envio e carregar rápido
 * para todo mundo na vitrine.
 */
export async function fileToBase64(
  file: File,
): Promise<{ dataBase64: string; mimeType: string }> {
  const fallback = async () => {
    const buffer = await file.arrayBuffer();
    let binary = "";
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return { dataBase64: btoa(binary), mimeType: file.type || "image/jpeg" };
  };
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    if (scale >= 1 && file.size < 900_000) return fallback();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return fallback();
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    const comma = dataUrl.indexOf(",");
    return { dataBase64: dataUrl.slice(comma + 1), mimeType: "image/jpeg" };
  } catch {
    return fallback();
  }
}
