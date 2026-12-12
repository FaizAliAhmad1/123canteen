import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { noStoreJson, requireCanteenApiAuth } from "@/lib/canteen/api-auth";
import {
  detectImageMagicBytes,
  MAX_MENU_IMAGE_BYTES,
} from "@/lib/canteen/image-validation";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return noStoreJson({ error: "Invalid multipart form upload." }, 400);
  }

  const rawCanteenId = formData.get("canteenId");
  const requestedCanteenId =
    typeof rawCanteenId === "string" ? rawCanteenId : null;

  const auth = await requireCanteenApiAuth(requestedCanteenId);
  if (!auth.ok) return auth.response;

  const { supabase, selectedCanteen } = auth;
  const rawItemId = formData.get("menuItemId");
  const menuItemId = typeof rawItemId === "string" ? rawItemId.trim() : "";

  if (!UUID_REGEX.test(menuItemId)) {
    return noStoreJson({ error: "Valid menu item ID is required." }, 400);
  }

  const file = formData.get("file");
  if (
    !file ||
    typeof file === "string" ||
    typeof file.arrayBuffer !== "function" ||
    file.size === 0
  ) {
    return noStoreJson({ error: "Please select an image file to upload." }, 400);
  }

  if (file.size > MAX_MENU_IMAGE_BYTES) {
    return noStoreJson(
      { error: "Image exceeds the maximum allowed size of 2 MB." },
      400
    );
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_MENU_IMAGE_BYTES) {
    return noStoreJson(
      { error: "Image exceeds the maximum allowed size of 2 MB." },
      400
    );
  }

  const detected = detectImageMagicBytes(buffer);
  if (!detected) {
    return noStoreJson(
      { error: "Unsupported or invalid image file. Use JPEG, PNG, or WebP." },
      400
    );
  }

  const { data: item } = await supabase
    .from("menu_items")
    .select("id, canteen_id, image_url")
    .eq("id", menuItemId)
    .eq("canteen_id", selectedCanteen.id)
    .maybeSingle();

  if (!item) {
    return noStoreJson(
      { error: "Food item not found for the selected canteen." },
      404
    );
  }

  const storagePath = `${selectedCanteen.id}/${menuItemId}/${Date.now()}-${randomUUID()}.${detected.extension}`;

  const { error: uploadError } = await supabase.storage
    .from("menu-images")
    .upload(storagePath, buffer, {
      contentType: detected.mime,
      upsert: false,
    });

  if (uploadError) {
    console.error("[api/canteen/menu/image] storage upload failed", {
      canteenId: selectedCanteen.id,
      menuItemId,
      message: uploadError.message,
    });
    return noStoreJson(
      { error: "Failed to upload image. Please check the file format and size and try again." },
      500
    );
  }

  const { error: dbError } = await supabase
    .from("menu_items")
    .update({ image_url: storagePath })
    .eq("id", menuItemId)
    .eq("canteen_id", selectedCanteen.id);

  if (dbError) {
    // Clean up newly uploaded object to avoid orphaned files
    await supabase.storage.from("menu-images").remove([storagePath]);
    return noStoreJson(
      { error: "Failed to link uploaded image to the menu item." },
      500
    );
  }

  // Delete previous image if it was stored in Supabase Storage
  if (
    item.image_url &&
    !item.image_url.startsWith("http://") &&
    !item.image_url.startsWith("https://") &&
    item.image_url !== storagePath
  ) {
    await supabase.storage.from("menu-images").remove([item.image_url]);
  }

  const { data: signedData } = await supabase.storage
    .from("menu-images")
    .createSignedUrl(storagePath, 3600);

  return noStoreJson({
    imageUrl: storagePath,
    signedImageUrl: signedData?.signedUrl ?? null,
  });
}

export async function DELETE(request: NextRequest) {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, 400);
  }

  const requestedCanteenId =
    typeof body.canteenId === "string" ? body.canteenId : null;
  const auth = await requireCanteenApiAuth(requestedCanteenId);
  if (!auth.ok) return auth.response;

  const { supabase, selectedCanteen } = auth;
  const menuItemId =
    typeof body.menuItemId === "string" ? body.menuItemId.trim() : "";

  if (!UUID_REGEX.test(menuItemId)) {
    return noStoreJson({ error: "Valid menu item ID is required." }, 400);
  }

  const { data: item } = await supabase
    .from("menu_items")
    .select("id, image_url")
    .eq("id", menuItemId)
    .eq("canteen_id", selectedCanteen.id)
    .maybeSingle();

  if (!item) {
    return noStoreJson(
      { error: "Food item not found for the selected canteen." },
      404
    );
  }

  const { error: dbError } = await supabase
    .from("menu_items")
    .update({ image_url: null })
    .eq("id", menuItemId)
    .eq("canteen_id", selectedCanteen.id);

  if (dbError) {
    return noStoreJson(
      { error: "Unable to remove food image reference." },
      500
    );
  }

  if (
    item.image_url &&
    !item.image_url.startsWith("http://") &&
    !item.image_url.startsWith("https://")
  ) {
    await supabase.storage.from("menu-images").remove([item.image_url]);
  }

  return noStoreJson({ ok: true });
}
