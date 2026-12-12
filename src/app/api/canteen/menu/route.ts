import type { NextRequest } from "next/server";
import { noStoreJson, requireCanteenApiAuth } from "@/lib/canteen/api-auth";
import type { CanteenMenuOverviewPayload } from "@/types/menu";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const requestedCanteenId = request.nextUrl.searchParams.get("canteenId");
  const auth = await requireCanteenApiAuth(requestedCanteenId);
  if (!auth.ok) return auth.response;

  const { supabase, selectedCanteen } = auth;
  const { data, error } = await supabase.rpc("get_canteen_menu_overview", {
    p_canteen_id: selectedCanteen.id,
  });

  if (error || !data) {
    return noStoreJson(
      { error: "Unable to load menu data from Supabase." },
      500
    );
  }

  const menu = data as unknown as CanteenMenuOverviewPayload;

  // Resolve short-lived signed URLs for stored food images in one batch
  const storagePaths = menu.items
    .map((item) => item.image_url)
    .filter(
      (path): path is string =>
        typeof path === "string" &&
        path.length > 0 &&
        !path.startsWith("http://") &&
        !path.startsWith("https://")
    );

  if (storagePaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from("menu-images")
      .createSignedUrls(storagePaths, 3600);

    const signedByPath = new Map<string, string>();
    for (const entry of signedList ?? []) {
      if (entry.path && entry.signedUrl) {
        signedByPath.set(entry.path, entry.signedUrl);
      }
    }

    menu.items = menu.items.map((item) => ({
      ...item,
      signed_image_url: item.image_url
        ? item.image_url.startsWith("http")
          ? item.image_url
          : signedByPath.get(item.image_url) ?? null
        : null,
    }));
  } else {
    menu.items = menu.items.map((item) => ({
      ...item,
      signed_image_url: item.image_url ?? null,
    }));
  }

  return noStoreJson({
    menu,
    canteen: selectedCanteen,
    fetchedAt: new Date().toISOString(),
  });
}

export async function POST(request: NextRequest) {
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

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description =
    typeof body.description === "string" ? body.description.trim() : "";
  const categoryId = typeof body.categoryId === "string" ? body.categoryId.trim() : "";
  const priceNum = Number(body.price);
  const stockNum = Number(body.stockQuantity);
  const isAvailable =
    typeof body.isAvailable === "boolean" ? body.isAvailable : true;

  if (!name) {
    return noStoreJson({ error: "Food name is required." }, 400);
  }
  if (!UUID_REGEX.test(categoryId)) {
    return noStoreJson({ error: "Please select a valid food category." }, 400);
  }
  if (!Number.isFinite(priceNum) || priceNum < 0) {
    return noStoreJson({ error: "Price must be zero or greater." }, 400);
  }
  if (!Number.isInteger(stockNum) || stockNum < 0) {
    return noStoreJson(
      { error: "Available stock must be a whole number (0 or greater)." },
      400
    );
  }

  const { data: category } = await supabase
    .from("menu_categories")
    .select("id")
    .eq("id", categoryId)
    .eq("canteen_id", selectedCanteen.id)
    .maybeSingle();

  if (!category) {
    return noStoreJson(
      { error: "Selected category does not belong to this canteen." },
      400
    );
  }

  const { data: created, error } = await supabase.rpc("create_menu_item", {
    p_canteen_id: selectedCanteen.id,
    p_category_id: categoryId,
    p_name: name,
    p_description: description || undefined,
    p_price: Math.round(priceNum * 100) / 100,
    p_stock_quantity: stockNum,
    p_is_available: isAvailable,
  });

  if (error || !created) {
    console.error("[api/canteen/menu] create_menu_item failed", {
      canteenId: selectedCanteen.id,
      code: error?.code ?? "unknown",
    });
    return noStoreJson(
      { error: "Unable to create food item. Please check your inputs and try again." },
      400
    );
  }

  return noStoreJson({ item: created }, 201);
}

export async function PATCH(request: NextRequest) {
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
  const action = typeof body.action === "string" ? body.action : "";

  if (!UUID_REGEX.test(menuItemId)) {
    return noStoreJson({ error: "Valid menu item ID is required." }, 400);
  }

  // Verify item belongs to the selected authorized canteen before executing action
  const { data: existing } = await supabase
    .from("menu_items")
    .select("id, canteen_id")
    .eq("id", menuItemId)
    .eq("canteen_id", selectedCanteen.id)
    .maybeSingle();

  if (!existing) {
    return noStoreJson(
      { error: "Menu item not found for the selected canteen." },
      404
    );
  }

  if (action === "adjust_stock") {
    const mode = body.mode === "set" || body.mode === "delta" ? body.mode : "";
    const amount = Number(body.amount);
    if (!mode || !Number.isInteger(amount)) {
      return noStoreJson(
        { error: "Stock adjustment requires a valid mode and whole-number amount." },
        400
      );
    }

    const { data, error } = await supabase.rpc("adjust_menu_item_stock", {
      p_menu_item_id: menuItemId,
      p_mode: mode,
      p_amount: amount,
    });

    if (error) {
      return noStoreJson({ error: error.message }, 400);
    }
    return noStoreJson({ item: data });
  }

  if (action === "toggle_availability") {
    if (typeof body.isAvailable !== "boolean") {
      return noStoreJson({ error: "isAvailable boolean is required." }, 400);
    }

    const { data, error } = await supabase.rpc("toggle_menu_item_availability", {
      p_menu_item_id: menuItemId,
      p_is_available: body.isAvailable,
    });

    if (error) {
      return noStoreJson({ error: error.message }, 400);
    }
    return noStoreJson({ item: data });
  }

  if (action === "archive") {
    if (typeof body.archive !== "boolean") {
      return noStoreJson({ error: "archive boolean is required." }, 400);
    }

    const { data, error } = await supabase.rpc("archive_menu_item", {
      p_menu_item_id: menuItemId,
      p_archive: body.archive,
    });

    if (error) {
      return noStoreJson({ error: error.message }, 400);
    }
    return noStoreJson({ item: data });
  }

  if (action === "update_details") {
    const categoryId =
      typeof body.categoryId === "string" ? body.categoryId.trim() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description =
      typeof body.description === "string" ? body.description.trim() : "";
    const priceNum = Number(body.price);
    const updateStock = Boolean(body.updateStock);
    const stockNum = updateStock ? Number(body.stockQuantity) : 0;
    const isAvailable =
      typeof body.isAvailable === "boolean" ? body.isAvailable : true;
    const expectedUpdatedAt =
      typeof body.expectedUpdatedAt === "string" ? body.expectedUpdatedAt : undefined;

    if (!name) {
      return noStoreJson({ error: "Food name is required." }, 400);
    }
    if (!UUID_REGEX.test(categoryId)) {
      return noStoreJson({ error: "Please select a valid category." }, 400);
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      return noStoreJson({ error: "Price must be zero or greater." }, 400);
    }
    if (updateStock && (!Number.isInteger(stockNum) || stockNum < 0)) {
      return noStoreJson(
        { error: "Stock quantity must be a whole number (0 or greater)." },
        400
      );
    }

    const { data, error } = await supabase.rpc("update_menu_item_details", {
      p_menu_item_id: menuItemId,
      p_category_id: categoryId,
      p_name: name,
      p_description: description,
      p_price: Math.round(priceNum * 100) / 100,
      p_stock_quantity: stockNum,
      p_is_available: isAvailable,
      p_expected_updated_at: expectedUpdatedAt,
      p_update_stock: updateStock,
    });

    if (error) {
      const status = error.code === "40001" ? 409 : 400;
      return noStoreJson({ error: error.message }, status);
    }
    return noStoreJson({ item: data });
  }

  return noStoreJson({ error: "Unsupported menu update action." }, 400);
}
