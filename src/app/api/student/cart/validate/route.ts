import { type NextRequest } from "next/server";
import { noStoreJson } from "@/lib/canteen/api-auth";
import {
  requireStudentApiAuth,
  signMenuImageUrls,
} from "@/lib/canteen/student-api-auth";
import type { Json } from "@/types/database";
import type { ValidatedCartPayload } from "@/types/student";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const auth = await requireStudentApiAuth();
  if (!auth.ok) return auth.response;

  let body: {
    canteenId?: unknown;
    items?: unknown;
  } = {};

  try {
    body = (await request.json()) as { canteenId?: unknown; items?: unknown };
  } catch {
    return noStoreJson({ error: "Invalid request payload." }, 400);
  }

  const canteenId =
    typeof body.canteenId === "string" ? body.canteenId.trim() : "";
  if (!UUID_REGEX.test(canteenId)) {
    return noStoreJson({ error: "A valid canteen ID is required." }, 400);
  }

  const authorizedCanteen = auth.activeCanteens.find((c) => c.id === canteenId);
  if (!authorizedCanteen) {
    return noStoreJson(
      { error: "You are not authorized to access the requested canteen." },
      403
    );
  }

  if (!Array.isArray(body.items)) {
    return noStoreJson({ error: "Cart items must be an array." }, 400);
  }

  const rpcItems: Array<{
    menu_item_id: string;
    quantity: number;
    expected_unit_price?: number;
  }> = [];

  for (const rawItem of body.items) {
    if (!rawItem || typeof rawItem !== "object") {
      return noStoreJson({ error: "Invalid cart item entry." }, 400);
    }

    const record = rawItem as {
      menuItemId?: unknown;
      quantity?: unknown;
      expectedUnitPrice?: unknown;
    };

    const menuItemId =
      typeof record.menuItemId === "string" ? record.menuItemId.trim() : "";
    const quantity = Number(record.quantity);
    if (
      !UUID_REGEX.test(menuItemId) ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      return noStoreJson(
        { error: "Each cart item must have a valid menu item ID and quantity." },
        400
      );
    }

    const itemPayload: {
      menu_item_id: string;
      quantity: number;
      expected_unit_price?: number;
    } = {
      menu_item_id: menuItemId,
      quantity,
    };

    if (
      record.expectedUnitPrice !== undefined &&
      record.expectedUnitPrice !== null
    ) {
      const priceNum = Number(record.expectedUnitPrice);
      if (!Number.isFinite(priceNum) || priceNum < 0) {
        return noStoreJson({ error: "Invalid expected item price." }, 400);
      }
      itemPayload.expected_unit_price = Number(priceNum.toFixed(2));
    }

    rpcItems.push(itemPayload);
  }

  const { data, error } = await auth.supabase.rpc("validate_student_cart", {
    p_canteen_id: authorizedCanteen.id,
    p_items: rpcItems as unknown as Json,
  });

  if (error || !data) {
    return noStoreJson(
      {
        error:
          error?.message ?? "Unable to validate cart against Supabase right now.",
      },
      error?.code === "42501" ? 403 : 500
    );
  }

  const validation = data as unknown as ValidatedCartPayload;
  validation.items = await signMenuImageUrls(auth.supabase, validation.items);

  return noStoreJson({
    validation,
    validatedAt: new Date().toISOString(),
  });
}
