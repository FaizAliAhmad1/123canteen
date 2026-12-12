import type { NextRequest } from "next/server";
import { noStoreJson, requireCanteenApiAuth } from "@/lib/canteen/api-auth";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  const isActive = typeof body.isActive === "boolean" ? body.isActive : true;

  if (!name) {
    return noStoreJson({ error: "Category name cannot be empty." }, 400);
  }

  let displayOrder = Number(body.displayOrder);
  if (!Number.isInteger(displayOrder) || displayOrder < 0) {
    const { data: existingCats } = await supabase
      .from("menu_categories")
      .select("display_order")
      .eq("canteen_id", selectedCanteen.id)
      .order("display_order", { ascending: false })
      .limit(1);

    const maxOrder = existingCats?.[0]?.display_order ?? 0;
    displayOrder = maxOrder + 1;
  }

  const { data: created, error } = await supabase
    .from("menu_categories")
    .insert({
      canteen_id: selectedCanteen.id,
      name,
      display_order: displayOrder,
      is_active: isActive,
    })
    .select("*")
    .single();

  if (error || !created) {
    if (error?.code === "23505") {
      return noStoreJson(
        { error: `A category named "${name}" already exists for this canteen.` },
        409
      );
    }
    return noStoreJson(
      { error: error?.message ?? "Unable to create category." },
      400
    );
  }

  return noStoreJson({ category: created }, 201);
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
  const action = typeof body.action === "string" ? body.action : "update";

  if (action === "reorder") {
    const orderedIds = Array.isArray(body.orderedCategoryIds)
      ? body.orderedCategoryIds.filter(
          (id): id is string => typeof id === "string" && UUID_REGEX.test(id)
        )
      : [];

    if (orderedIds.length === 0) {
      return noStoreJson(
        { error: "A valid ordered list of category IDs is required." },
        400
      );
    }

    const { error } = await supabase.rpc("reorder_menu_categories", {
      p_canteen_id: selectedCanteen.id,
      p_ordered_category_ids: orderedIds,
    });

    if (error) {
      return noStoreJson({ error: error.message }, 400);
    }

    return noStoreJson({ ok: true });
  }

  const categoryId =
    typeof body.categoryId === "string" ? body.categoryId.trim() : "";
  if (!UUID_REGEX.test(categoryId)) {
    return noStoreJson({ error: "Valid category ID is required." }, 400);
  }

  const updates: { name?: string; is_active?: boolean; display_order?: number } = {};
  if (typeof body.name === "string") {
    const trimmed = body.name.trim();
    if (!trimmed) {
      return noStoreJson({ error: "Category name cannot be empty." }, 400);
    }
    updates.name = trimmed;
  }
  if (typeof body.isActive === "boolean") {
    updates.is_active = body.isActive;
  }
  if (body.displayOrder !== undefined) {
    const ord = Number(body.displayOrder);
    if (!Number.isInteger(ord) || ord < 0) {
      return noStoreJson(
        { error: "Display order must be a whole number (0 or greater)." },
        400
      );
    }
    updates.display_order = ord;
  }

  if (Object.keys(updates).length === 0) {
    return noStoreJson({ error: "No category changes provided." }, 400);
  }

  const { data: updated, error } = await supabase
    .from("menu_categories")
    .update(updates)
    .eq("id", categoryId)
    .eq("canteen_id", selectedCanteen.id)
    .select("*")
    .maybeSingle();

  if (error) {
    if (error.code === "23505") {
      return noStoreJson(
        { error: `Another category named "${updates.name}" already exists.` },
        409
      );
    }
    return noStoreJson({ error: error.message }, 400);
  }

  if (!updated) {
    return noStoreJson({ error: "Category not found for this canteen." }, 404);
  }

  return noStoreJson({ category: updated });
}
