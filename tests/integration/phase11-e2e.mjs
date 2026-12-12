import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import WebSocket from "file:///d:/123/node_modules/ws/wrapper.mjs";

const require = createRequire(import.meta.url);
const { createClient } = require("d:/123/node_modules/@supabase/supabase-js");
const { createBrowserClient } = require("d:/123/node_modules/@supabase/ssr");

const ENV_PATH = "d:/123/.env.local";
const BASE_URL = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";

const IDS = {
  collegeA: "aa111111-1111-4111-8111-aaaaaaaaaaa1",
  collegeB: "bb111111-1111-4111-8111-bbbbbbbbbbb2",
  canteenA: "aa111111-1111-4111-8111-ccccccccccc1",
  canteenB: "bb111111-1111-4111-8111-ccccccccccc2",
  studentA: "11111111-1111-4111-8111-111111111101",
  studentB: "11111111-1111-4111-8111-111111111102",
  studentC: "11111111-1111-4111-8111-111111111103",
  studentRateLimit: "11111111-1111-4111-8111-111111111104",
  studentOnboard: "11111111-1111-4111-8111-111111111105",
  adminA: "22222222-1111-4111-8111-222222222201",
  adminB: "22222222-1111-4111-8111-222222222202",
  catA: "33333333-1111-4111-8111-333333333301",
  itemSamosa: "44444444-1111-4111-8111-444444444401",
  itemRaceStock: "44444444-1111-4111-8111-444444444402",
  itemRaceDelta: "44444444-1111-4111-8111-444444444403",
};

const PASSWORDS = {
  studentA: "Phase11Pass!2026",
  studentB: "Phase11Pass!2026",
  studentC: "Phase11Pass!2026",
  studentRateLimit: "Phase11Pass!2026",
  studentOnboard: "Phase11Pass!2026",
  adminA: "Phase11Pass!2026",
  adminB: "Phase11Pass!2026",
};

function loadEnv() {
  const raw = fs.readFileSync(ENV_PATH, "utf8");
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

async function createAuthedSession(url, anonKey, email, password) {
  const jar = new Map();
  const ssrClient = createBrowserClient(url, anonKey, {
    cookies: {
      getAll() {
        return Array.from(jar.entries()).map(([name, value]) => ({ name, value }));
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          if (options?.maxAge === 0 || value === "") {
            jar.delete(name);
          } else {
            jar.set(name, value);
          }
        }
      },
    },
  });

  const { data, error } = await ssrClient.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    throw new Error(`Sign-in failed for ${email}: ${error?.message}`);
  }

  const dbClient = createClient(url, anonKey, {
    realtime: { transport: WebSocket },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  await dbClient.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });

  const cookieHeader = () =>
    Array.from(jar.entries())
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("; ");

  async function api(route, init = {}) {
    const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
    const res = await fetch(`${BASE_URL}${route}`, {
      redirect: "manual",
      ...init,
      headers: {
        ...(!isFormData ? { "Content-Type": "application/json" } : {}),
        ...(cookieHeader() ? { Cookie: cookieHeader() } : {}),
        ...(init.headers ?? {}),
      },
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // ignore
    }
    return { status: res.status, headers: res.headers, text, json };
  }

  return { user: data.user, session: data.session, dbClient, api, jar };
}

async function rawFetch(route, init = {}) {
  const res = await fetch(`${BASE_URL}${route}`, { redirect: "manual", ...init });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // ignore
  }
  return { status: res.status, headers: res.headers, text, json };
}

function subscribeChannel(channel, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout subscribing ${label}`)), 10000);
    channel.subscribe((status, err) => {
      if (status === "SUBSCRIBED") {
        clearTimeout(timer);
        resolve();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        clearTimeout(timer);
        reject(new Error(`Realtime ${label} failed: ${status} ${err?.message ?? ""}`));
      }
    });
  });
}

function buildValid1x1PngBuffer() {
  // Minimal valid 1x1 transparent PNG
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
    "base64"
  );
}

async function main() {
  const env = loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  assert.ok(url && anonKey, "Missing Supabase public environment config");

  console.log("A. Security Headers, 404 Error Page & Unauthenticated Access...");
  const health = await rawFetch("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.json?.ok, true);
  assert.equal(health.json?.phase, undefined);
  assert.equal(health.headers.get("x-frame-options"), "DENY");
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("x-powered-by"), null);
  assert.ok((health.headers.get("content-security-policy") ?? "").includes("frame-ancestors 'none'"));

  const notFoundRes = await rawFetch("/this-route-definitely-does-not-exist-11");
  assert.equal(notFoundRes.status, 404);
  assert.ok(notFoundRes.text.includes("Page Not Found"));

  const anonClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anonOrders = await anonClient.from("orders").select("id");
  assert.equal(anonOrders.data?.length ?? 0, 0);
  const anonMenu = await anonClient.from("menu_items").select("id, stock_quantity");
  assert.ok(anonMenu.error || (anonMenu.data?.length ?? 0) === 0);

  console.log("B. Onboarding, Joining Code Rate Limiting, and Logout Cleanup...");
  const sRate = await createAuthedSession(url, anonKey, "p11_ratelimit@test.local", PASSWORDS.studentRateLimit);
  // 5 invalid attempts then 6th rate-limited even with real code
  for (let i = 0; i < 5; i++) {
    const r = await sRate.dbClient.rpc("complete_student_onboarding", {
      p_joining_code: "WRONG-CODE-999",
      p_full_name: "Rate Limit Tester",
    });
    assert.equal(r.error, null);
    assert.equal(r.data?.success, false, `Attempt ${i + 1} with bad code must return success=false`);
  }
  const rateLimited6 = await sRate.dbClient.rpc("complete_student_onboarding", {
    p_joining_code: "P11-JOIN-A",
    p_full_name: "Rate Limit Tester",
  });
  assert.equal(rateLimited6.data?.success, false, "6th onboarding attempt after 5 failures must be locked");
  assert.equal(rateLimited6.data?.code, "RATE_LIMITED");
  assert.match(rateLimited6.data?.message ?? "", /too many invalid joining code attempts/i);

  // Valid onboarding succeeds for clean verified student
  const sOnboard = await createAuthedSession(url, anonKey, "p11_onboard@test.local", PASSWORDS.studentOnboard);
  const onboardOk = await sOnboard.dbClient.rpc("complete_student_onboarding", {
    p_joining_code: "p11-join-a",
    p_full_name: "Phase11 Onboarded",
  });
  assert.equal(onboardOk.error, null, `Valid onboarding failed: ${onboardOk.error?.message}`);
  assert.equal(onboardOk.data?.success, true, `Expected onboarding success=true, got ${JSON.stringify(onboardOk.data)}`);
  assert.equal(onboardOk.data.profile.role, "student");
  assert.equal(onboardOk.data.profile.college_id, IDS.collegeA);

  // Student cannot escalate role or change college via profiles UPDATE
  const escalateTry = await sOnboard.dbClient
    .from("profiles")
    .update({ role: "canteen_admin", college_id: IDS.collegeB })
    .eq("id", IDS.studentOnboard);
  assert.ok(escalateTry.error, "Direct role/college escalation on profiles must be denied");

  // Logout clears auth and selection cookies
  const logoutRes = await sOnboard.api("/api/auth/logout", { method: "POST" });
  assert.equal(logoutRes.status, 200);
  const setCookieHeader = logoutRes.headers.get("set-cookie") ?? "";
  assert.ok(
    setCookieHeader.includes("campusbite_selected_canteen") &&
      setCookieHeader.includes("campusbite_student_canteen"),
    "Logout must delete canteen selection cookies"
  );

  console.log("C. Sensitive Column Privilege & Cross-Tenant Isolation (Student A/B/C vs Admin A/B)...");
  const sA = await createAuthedSession(url, anonKey, "p11_student_a@test.local", PASSWORDS.studentA);
  const sB = await createAuthedSession(url, anonKey, "p11_student_b@test.local", PASSWORDS.studentB);
  const sC = await createAuthedSession(url, anonKey, "p11_student_c@test.local", PASSWORDS.studentC);
  const aA = await createAuthedSession(url, anonKey, "p11_admin_a@test.local", PASSWORDS.adminA);
  const aB = await createAuthedSession(url, anonKey, "p11_admin_b@test.local", PASSWORDS.adminB);

  // Student CANNOT query menu_items.stock_quantity directly via PostgREST
  const directStockRead = await sA.dbClient
    .from("menu_items")
    .select("id, name, stock_quantity")
    .eq("canteen_id", IDS.canteenA);
  assert.ok(directStockRead.error, "Student direct SELECT on menu_items.stock_quantity must fail with 42501");

  // Student CAN read safe columns via get_student_canteen_menu (without exposing stock_quantity)
  const studentMenuRpc = await sA.dbClient.rpc("get_student_canteen_menu", {
    p_canteen_id: IDS.canteenA,
  });
  assert.equal(studentMenuRpc.error, null, `get_student_canteen_menu failed: ${studentMenuRpc.error?.message}`);
  assert.ok(studentMenuRpc.data.items.length >= 1);
  assert.equal(studentMenuRpc.data.items[0].stock_quantity, undefined);

  // Student C (College B) cannot view Canteen A menu, slots, or place order in Canteen A
  const crossCollegeMenu = await sC.dbClient.rpc("get_student_canteen_menu", { p_canteen_id: IDS.canteenA });
  assert.ok(crossCollegeMenu.error);
  assert.equal((await sC.api(`/api/student/slots?canteenId=${IDS.canteenA}`)).status, 403);

  // Student A cannot view Student B profile
  const sbProfileRead = await sA.dbClient.from("profiles").select("*").eq("id", IDS.studentB);
  assert.equal(sbProfileRead.data?.length ?? 0, 0);

  // Student A cannot mutate menu_items or adjust stock
  const studentStockAdj = await sA.dbClient.rpc("adjust_menu_item_stock", {
    p_menu_item_id: IDS.itemSamosa,
    p_mode: "set",
    p_amount: 999,
  });
  assert.ok(studentStockAdj.error);

  // Cross-canteen Admin B blocked from Canteen A APIs & RPCs
  assert.equal((await aB.api(`/api/canteen/orders?canteenId=${IDS.canteenA}`)).status, 403);
  assert.equal((await aB.api(`/api/canteen/pickup?canteenId=${IDS.canteenA}`)).status, 403);
  assert.equal((await aB.api(`/api/canteen/menu?canteenId=${IDS.canteenA}`)).status, 403);
  const crossCreateItem = await aB.dbClient.rpc("create_menu_item", {
    p_canteen_id: IDS.canteenA,
    p_category_id: IDS.catA,
    p_name: "Hacker Item",
    p_price: 10,
    p_stock_quantity: 10,
  });
  assert.ok(crossCreateItem.error);

  console.log("D. Storage Security Audit & Admin Menu CRUD via create_menu_item RPC...");
  const createdItemRes = await aA.api("/api/canteen/menu", {
    method: "POST",
    body: JSON.stringify({
      canteenId: IDS.canteenA,
      categoryId: IDS.catA,
      name: "P11 Test Masala Chai",
      description: "Fresh tea",
      price: 15,
      stockQuantity: 25,
      isAvailable: true,
    }),
  });
  assert.equal(createdItemRes.status, 201, `create menu item failed: ${createdItemRes.text}`);
  const createdItemId = createdItemRes.json.item.id;

  // Reject spoofed non-image bytes
  const spoofForm = new FormData();
  spoofForm.append("canteenId", IDS.canteenA);
  spoofForm.append("menuItemId", createdItemId);
  spoofForm.append(
    "file",
    new Blob(["<html><script>alert(1)</script></html>"], { type: "image/png" }),
    "evil.png"
  );
  const spoofUpload = await aA.api("/api/canteen/menu/image", {
    method: "POST",
    body: spoofForm,
  });
  assert.equal(spoofUpload.status, 400);

  // Accept real PNG & return private signed URL, reject cross-canteen delete, then delete cleanly
  const validForm = new FormData();
  validForm.append("canteenId", IDS.canteenA);
  validForm.append("menuItemId", createdItemId);
  validForm.append("file", new Blob([buildValid1x1PngBuffer()], { type: "image/png" }), "chai.png");
  const validUpload = await aA.api("/api/canteen/menu/image", {
    method: "POST",
    body: validForm,
  });
  assert.equal(validUpload.status, 200, `valid PNG upload failed: ${validUpload.text}`);
  assert.ok(validUpload.json.signedImageUrl?.includes("token="));

  // Verify public unauthenticated storage URL fails (bucket is private!)
  const publicStorageRes = await fetch(
    `${url}/storage/v1/object/public/menu-images/${validUpload.json.imageUrl}`
  );
  assert.ok(!publicStorageRes.ok, "Private bucket URL must never be publicly accessible");

  // Cross-canteen Admin B cannot delete Admin A's image
  const crossDeleteImg = await aB.api("/api/canteen/menu/image", {
    method: "DELETE",
    body: JSON.stringify({ canteenId: IDS.canteenA, menuItemId: createdItemId }),
  });
  assert.equal(crossDeleteImg.status, 403);

  const deleteImgOk = await aA.api("/api/canteen/menu/image", {
    method: "DELETE",
    body: JSON.stringify({ canteenId: IDS.canteenA, menuItemId: createdItemId }),
  });
  assert.equal(deleteImgOk.status, 200);

  console.log("E. Realtime Subscriptions & Isolation Check...");
  const cAEvents = [];
  const sAEvents = [];
  const sCEvents = [];
  const cAChan = aA.dbClient
    .channel(`p11-ca-${Date.now()}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "orders", filter: `canteen_id=eq.${IDS.canteenA}` },
      (p) => cAEvents.push({ ts: Date.now(), p })
    );
  const sAChan = sA.dbClient
    .channel(`p11-sa-${Date.now()}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "orders", filter: `student_id=eq.${IDS.studentA}` },
      (p) => sAEvents.push({ ts: Date.now(), p })
    );
  const sCChan = sC.dbClient
    .channel(`p11-sc-${Date.now()}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "orders", filter: `canteen_id=eq.${IDS.canteenA}` },
      (p) => sCEvents.push(p)
    );
  await Promise.all([
    subscribeChannel(cAChan, "canteenA"),
    subscribeChannel(sAChan, "studentA"),
    subscribeChannel(sCChan, "studentC_unauthorized"),
  ]);

  const slotsRes = await sA.api(`/api/student/slots?canteenId=${IDS.canteenA}`);
  assert.equal(slotsRes.status, 200);
  const availSlots = slotsRes.json.slots.filter((s) => s.is_available);
  assert.ok(availSlots.length >= 2, "Need at least 2 pickup slots today for concurrency tests");
  const slot1 = availSlots[0].slot_start;
  const slot2 = availSlots[1].slot_start;

  console.log("F. Idempotency & Order Lifecycle / Invalid Transitions / Price History Preservation...");
  const idemKey = `p11-idem-${Date.now()}`;
  const order1CreatedAt = Date.now();
  const o1Res = await sA.api("/api/student/orders", {
    method: "POST",
    body: JSON.stringify({
      canteenId: IDS.canteenA,
      requestedPickupTime: slot1,
      idempotencyKey: idemKey,
      expectedTotal: 60,
      items: [{ menuItemId: IDS.itemSamosa, quantity: 2, expectedUnitPrice: 30 }],
    }),
  });
  assert.equal(o1Res.status, 201, `o1 place failed: ${o1Res.text}`);
  const o1 = o1Res.json.order;

  // Replay with identical payload -> 200 idempotent_replay: true
  const o1Replay = await sA.api("/api/student/orders", {
    method: "POST",
    body: JSON.stringify({
      canteenId: IDS.canteenA,
      requestedPickupTime: slot1,
      idempotencyKey: idemKey,
      expectedTotal: 60,
      items: [{ menuItemId: IDS.itemSamosa, quantity: 2, expectedUnitPrice: 30 }],
    }),
  });
  assert.equal(o1Replay.status, 200);
  assert.equal(o1Replay.json.idempotent_replay, true);
  assert.equal(o1Replay.json.order.id, o1.id);

  // Reuse SAME idempotencyKey with DIFFERENT items -> 409 conflict
  const o1Conflict = await sA.api("/api/student/orders", {
    method: "POST",
    body: JSON.stringify({
      canteenId: IDS.canteenA,
      requestedPickupTime: slot1,
      idempotencyKey: idemKey,
      expectedTotal: 90,
      items: [{ menuItemId: IDS.itemSamosa, quantity: 3, expectedUnitPrice: 30 }],
    }),
  });
  assert.equal(o1Conflict.status, 409);

  // Update Samosa price from 30 -> 35; verify historical order1 total_amount remains 60!
  await aA.api("/api/canteen/menu", {
    method: "PATCH",
    body: JSON.stringify({
      canteenId: IDS.canteenA,
      menuItemId: IDS.itemSamosa,
      action: "update_details",
      categoryId: IDS.catA,
      name: "P11 Samosa",
      description: "Test Samosa",
      price: 35,
      updateStock: false,
      isAvailable: true,
    }),
  });
  const o1CheckAfterPriceEdit = await sA.api(`/api/student/orders/${o1.id}`);
  assert.equal(Number(o1CheckAfterPriceEdit.json.order.total_amount), 60);

  // Invalid stage jumps blocked
  assert.equal(
    (
      await aA.api(`/api/canteen/orders/${o1.id}`, {
        method: "PATCH",
        body: JSON.stringify({ canteenId: IDS.canteenA, targetStatus: "preparing" }),
      })
    ).status,
    409
  );
  assert.equal(
    (
      await aA.api(`/api/canteen/orders/${o1.id}`, {
        method: "PATCH",
        body: JSON.stringify({ canteenId: IDS.canteenA, targetStatus: "ready_for_pickup" }),
      })
    ).status,
    409
  );
  // Direct completion without payment blocked on RPC
  const directCompleteUnpaid = await aA.dbClient.rpc("complete_order", { p_order_id: o1.id });
  assert.ok(directCompleteUnpaid.error);

  console.log("G. Concurrency Suite (Stock Oversell, Slot Capacity, Cancel vs Accept, Stock Adjust vs Order, Payment & Pickup Races)...");
  // G1: Stock Oversell (itemRaceStock has stock = 10; Student A orders 7, Student B simultaneously orders 6)
  const [raceStockA, raceStockB] = await Promise.all([
    sA.api("/api/student/orders", {
      method: "POST",
      body: JSON.stringify({
        canteenId: IDS.canteenA,
        requestedPickupTime: slot2,
        idempotencyKey: `race-stk-a-${Date.now()}`,
        expectedTotal: 140,
        items: [{ menuItemId: IDS.itemRaceStock, quantity: 7, expectedUnitPrice: 20 }],
      }),
    }),
    sB.api("/api/student/orders", {
      method: "POST",
      body: JSON.stringify({
        canteenId: IDS.canteenA,
        requestedPickupTime: slot2,
        idempotencyKey: `race-stk-b-${Date.now()}`,
        expectedTotal: 120,
        items: [{ menuItemId: IDS.itemRaceStock, quantity: 6, expectedUnitPrice: 20 }],
      }),
    }),
  ]);
  const stkStatuses = [raceStockA.status, raceStockB.status].sort((x, y) => x - y);
  assert.deepEqual(stkStatuses, [201, 409], `Concurrent stock oversell race must yield [201, 409], got ${stkStatuses}`);

  // G2: Slot Capacity Race (canteenA max_orders_per_slot = 2; slot1 currently has o1 (1 order). Two simultaneous orders for slot1 -> max 1 succeeds!)
  const [raceSlotA, raceSlotB] = await Promise.all([
    sA.api("/api/student/orders", {
      method: "POST",
      body: JSON.stringify({
        canteenId: IDS.canteenA,
        requestedPickupTime: slot1,
        idempotencyKey: `race-slot-a-${Date.now()}`,
        expectedTotal: 35,
        items: [{ menuItemId: IDS.itemSamosa, quantity: 1, expectedUnitPrice: 35 }],
      }),
    }),
    sB.api("/api/student/orders", {
      method: "POST",
      body: JSON.stringify({
        canteenId: IDS.canteenA,
        requestedPickupTime: slot1,
        idempotencyKey: `race-slot-b-${Date.now()}`,
        expectedTotal: 35,
        items: [{ menuItemId: IDS.itemSamosa, quantity: 1, expectedUnitPrice: 35 }],
      }),
    }),
  ]);
  const slotStatuses = [raceSlotA.status, raceSlotB.status].sort((x, y) => x - y);
  assert.deepEqual(slotStatuses, [201, 409], `Concurrent slot overbook race must yield [201, 409], got ${slotStatuses}`);

  // G3: Concurrent Order Cancellation vs Canteen Acceptance (on the winning slot order)
  const raceTargetOrder = raceSlotA.status === 201 ? raceSlotA.json.order : raceSlotB.json.order;
  const raceOwner = raceSlotA.status === 201 ? sA : sB;
  const [cancelRace, acceptRace] = await Promise.all([
    raceOwner.api(`/api/student/orders/${raceTargetOrder.id}`, {
      method: "PATCH",
      body: JSON.stringify({ action: "cancel", reason: "Race cancel" }),
    }),
    aA.api(`/api/canteen/orders/${raceTargetOrder.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        canteenId: IDS.canteenA,
        targetStatus: "accepted",
        expectedCurrentStatus: "placed",
      }),
    }),
  ]);
  const caStatuses = [cancelRace.status, acceptRace.status].sort((x, y) => x - y);
  assert.deepEqual(caStatuses, [200, 409], `Cancel vs Accept race must yield [200, 409], got ${caStatuses}`);

  // G4: Concurrent Stock Adjustment (+5) vs Student Order (-3) on itemRaceDelta (initial 10 -> expected 12)
  const [deltaOrderRes, deltaAdminRes] = await Promise.all([
    sA.api("/api/student/orders", {
      method: "POST",
      body: JSON.stringify({
        canteenId: IDS.canteenA,
        requestedPickupTime: slot2,
        idempotencyKey: `race-delta-ord-${Date.now()}`,
        expectedTotal: 75,
        items: [{ menuItemId: IDS.itemRaceDelta, quantity: 3, expectedUnitPrice: 25 }],
      }),
    }),
    aA.api("/api/canteen/menu", {
      method: "PATCH",
      body: JSON.stringify({
        canteenId: IDS.canteenA,
        menuItemId: IDS.itemRaceDelta,
        action: "adjust_stock",
        mode: "delta",
        amount: 5,
      }),
    }),
  ]);
  assert.equal(deltaOrderRes.status, 201);
  assert.equal(deltaAdminRes.status, 200);
  const overviewAfterDelta = await aA.api(`/api/canteen/menu?canteenId=${IDS.canteenA}`);
  const itemDeltaAfter = overviewAfterDelta.json.menu.items.find((i) => i.id === IDS.itemRaceDelta);
  assert.equal(itemDeltaAfter.stock_quantity, 12, `Expected exact concurrent stock 12, got ${itemDeltaAfter.stock_quantity}`);

  // G5: Concurrent Payment Recording & Concurrent Completion on order1
  const acc1 = await aA.api(`/api/canteen/orders/${o1.id}`, {
    method: "PATCH",
    body: JSON.stringify({ canteenId: IDS.canteenA, targetStatus: "accepted" }),
  });
  assert.equal(acc1.status, 200);
  // Student cannot cancel accepted order
  assert.equal(
    (
      await sA.api(`/api/student/orders/${o1.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "cancel", reason: "Too late" }),
      })
    ).status,
    409
  );
  await aA.api(`/api/canteen/orders/${o1.id}`, {
    method: "PATCH",
    body: JSON.stringify({ canteenId: IDS.canteenA, targetStatus: "preparing" }),
  });
  // Staff cannot cancel once preparing started
  assert.equal(
    (
      await aA.api(`/api/canteen/orders/${o1.id}`, {
        method: "PATCH",
        body: JSON.stringify({ canteenId: IDS.canteenA, targetStatus: "cancelled", reason: "No" }),
      })
    ).status,
    409
  );
  const rdy1 = await aA.api(`/api/canteen/orders/${o1.id}`, {
    method: "PATCH",
    body: JSON.stringify({ canteenId: IDS.canteenA, targetStatus: "ready_for_pickup" }),
  });
  assert.equal(rdy1.status, 200);

  const [payRace1, payRace2] = await Promise.all([
    aA.api("/api/canteen/pickup", {
      method: "POST",
      body: JSON.stringify({
        canteenId: IDS.canteenA,
        orderId: o1.id,
        action: "record_payment",
        paymentMethod: "cash",
        expectedUpdatedAt: rdy1.json.order.updated_at,
      }),
    }),
    aA.api("/api/canteen/pickup", {
      method: "POST",
      body: JSON.stringify({
        canteenId: IDS.canteenA,
        orderId: o1.id,
        action: "record_payment",
        paymentMethod: "upi",
        expectedUpdatedAt: rdy1.json.order.updated_at,
      }),
    }),
  ]);
  const payRaceStatuses = [payRace1.status, payRace2.status].sort((x, y) => x - y);
  assert.deepEqual(payRaceStatuses, [200, 409], `Concurrent payment race must yield [200, 409], got ${payRaceStatuses}`);
  const paidOrderSnapshot = payRace1.status === 200 ? payRace1.json.order : payRace2.json.order;

  const [compRace1, compRace2] = await Promise.all([
    aA.api("/api/canteen/pickup", {
      method: "POST",
      body: JSON.stringify({
        canteenId: IDS.canteenA,
        orderId: o1.id,
        action: "complete_pickup",
        completionKey: `c1-${Date.now()}`,
        expectedUpdatedAt: paidOrderSnapshot.updated_at,
      }),
    }),
    aA.api("/api/canteen/pickup", {
      method: "POST",
      body: JSON.stringify({
        canteenId: IDS.canteenA,
        orderId: o1.id,
        action: "complete_pickup",
        completionKey: `c2-${Date.now()}`,
        expectedUpdatedAt: paidOrderSnapshot.updated_at,
      }),
    }),
  ]);
  const compRaceStatuses = [compRace1.status, compRace2.status].sort((x, y) => x - y);
  assert.deepEqual(compRaceStatuses, [200, 409], `Concurrent pickup completion race must yield [200, 409], got ${compRaceStatuses}`);

  console.log("H. Realtime Reconnect Recovery & Cross-Tenant Event Zero-Leakage Verification...");
  await new Promise((r) => setTimeout(r, 1200));
  assert.ok(cAEvents.length > 0, "Canteen A Realtime must receive order events");
  assert.ok(sAEvents.length > 0, "Student A Realtime must receive own order events");
  assert.equal(sCEvents.length, 0, "Student C (College B) must receive ZERO Canteen A Realtime events");
  const rtLatencyMs = Math.max(0, cAEvents[0].ts - order1CreatedAt);

  // Simulate disconnect + missed state change + reconnect catchup
  await sA.dbClient.removeChannel(sAChan);
  const deltaOrder = deltaOrderRes.json.order;
  await aA.api(`/api/canteen/orders/${deltaOrder.id}`, {
    method: "PATCH",
    body: JSON.stringify({ canteenId: IDS.canteenA, targetStatus: "accepted" }),
  });
  const catchup = await sA.api(`/api/student/orders/${deltaOrder.id}`);
  assert.equal(catchup.json.order.order_status, "accepted", "Reconnect API catch-up must recover missed status transition");

  await aA.dbClient.removeAllChannels();
  await aB.dbClient.removeAllChannels();
  await sA.dbClient.removeAllChannels();
  await sB.dbClient.removeAllChannels();
  await sC.dbClient.removeAllChannels();
  await sRate.dbClient.removeAllChannels();
  await sOnboard.dbClient.removeAllChannels();

  console.log(
    `PHASE11_E2E_PASSED rt_canteen=${cAEvents.length} rt_student=${sAEvents.length} rt_first_latency_ms=${rtLatencyMs} stock_delta_final=12`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
