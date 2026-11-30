// Store only a resized, re-encoded local image; a saved portrait never references a remote URL.
export async function importPortrait(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 4 * 1024 * 1024) {
    throw new Error("4 MB以内のPNG・JPEG・WebP画像を選んでください。");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 420 / bitmap.width, 620 / bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("画像を読み込めませんでした。");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.8);
  } finally {
    bitmap.close();
  }
}
