const ALLOWED_INPUT_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_DIMENSION = 1024;
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Validates image MIME type and resizes/compresses oversized images client-side
 * before uploading to Supabase Storage.
 */
export async function prepareMenuImageFile(file: File): Promise<File> {
  if (!ALLOWED_INPUT_TYPES.has(file.type)) {
    throw new Error("Please select a JPEG, PNG, or WebP image.");
  }

  // If already small enough and reasonable dimensions aren't checked yet, still resize if > 600KB or large dims
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read selected image file."));
      el.src = bitmapUrl;
    });

    const needsResize =
      img.width > MAX_DIMENSION || img.height > MAX_DIMENSION || file.size > MAX_BYTES;

    if (!needsResize && file.size <= MAX_BYTES) {
      return file;
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
    const targetWidth = Math.max(1, Math.round(img.width * scale));
    const targetHeight = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      if (file.size <= MAX_BYTES) return file;
      throw new Error("Image exceeds 2 MB and could not be resized in this browser.");
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const outputMime = file.type === "image/png" ? "image/webp" : file.type;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outputMime, 0.82)
    );

    if (!blob) {
      if (file.size <= MAX_BYTES) return file;
      throw new Error("Failed to compress image.");
    }

    if (blob.size > MAX_BYTES) {
      throw new Error("Compressed image still exceeds the 2 MB limit. Choose a smaller image.");
    }

    const ext =
      outputMime === "image/webp"
        ? "webp"
        : outputMime === "image/png"
          ? "png"
          : "jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "") || "food-item";

    return new File([blob], `${baseName}.${ext}`, { type: outputMime });
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
