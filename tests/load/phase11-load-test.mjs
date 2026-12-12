import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createBrowserClient } = require("d:/123/node_modules/@supabase/ssr");

const ENV_PATH = "d:/123/.env.local";
const BASE_URL = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";

function parseArgs() {
  const args = process.argv.slice(2);
  let users = 10;
  let canteenId = "aa111111-1111-4111-8111-ccccccccccc1";
  let itemId = "44444444-1111-4111-8111-444444444401";
  let itemPrice = 35;
  for (const a of args) {
    if (a.startsWith("--users=")) users = Number(a.split("=")[1]);
    if (a.startsWith("--canteen=")) canteenId = a.split("=")[1];
    if (a.startsWith("--item=")) itemId = a.split("=")[1];
    if (a.startsWith("--price=")) itemPrice = Number(a.split("=")[1]);
  }
  return { users, canteenId, itemId, itemPrice };
}

function loadEnv() {
  const raw = fs.readFileSync(ENV_PATH, "utf8");
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    env[trimmed.slice(0, eq).trim()] = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  return env;
}

async function buildApiClient(url, anonKey, email, password) {
  const jar = new Map();
  const ssr = createBrowserClient(url, anonKey, {
    cookies: {
      getAll: () => Array.from(jar.entries()).map(([name, value]) => ({ name, value })),
      setAll: (list) => {
        for (const { name, value, options } of list) {
          if (options?.maxAge === 0 || value === "") jar.delete(name);
          else jar.set(name, value);
        }
      },
    },
  });
  const { data, error } = await ssr.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`Auth failed: ${email} ${error?.message}`);
  const cookieStr = Array.from(jar.entries())
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("; ");

  return async function timedRequest(route, init = {}) {
    const t0 = performance.now();
    const res = await fetch(`${BASE_URL}${route}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieStr,
        ...(init.headers ?? {}),
      },
    });
    const text = await res.text();
    const ms = performance.now() - t0;
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // ignore
    }
    return { status: res.status, ms, json };
  };
}

function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const count = sorted.length;
  if (count === 0) return { count: 0, avg: 0, median: 0, p95: 0 };
  const sum = sorted.reduce((a, b) => a + b, 0);
  const p50 = sorted[Math.floor((count - 1) * 0.5)];
  const p95 = sorted[Math.floor((count - 1) * 0.95)];
  return {
    count,
    avg: Number((sum / count).toFixed(1)),
    median: Number(p50.toFixed(1)),
    p95: Number(p95.toFixed(1)),
  };
}

async function run() {
  const { users, canteenId, itemId, itemPrice } = parseArgs();
  const env = loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  assert.ok(url && anonKey);

  // Reuse authenticated student & canteen sessions across virtual workers (avoids triggering auth rate-limit email floods)
  const [studentApiA, studentApiB, adminApi] = await Promise.all([
    buildApiClient(url, anonKey, "p11_student_a@test.local", "Phase11Pass!2026"),
    buildApiClient(url, anonKey, "p11_student_b@test.local", "Phase11Pass!2026"),
    buildApiClient(url, anonKey, "p11_admin_a@test.local", "Phase11Pass!2026"),
  ]);

  const slotCheck = await studentApiA(`/api/student/slots?canteenId=${canteenId}`);
  const openSlots = (slotCheck.json?.slots ?? []).filter((s) => s.is_available);
  assert.ok(openSlots.length > 0, "No open pickup slots for load test");
  const slotStart = openSlots[openSlots.length - 1].slot_start;

  const timings = { menu: [], validate: [], slots: [], place: [], orders: [], staffDash: [], staffPickup: [] };
  let orderPlacedOk = 0;
  let businessRejected = 0;
  let unexpectedErrors = 0;

  const tBatch0 = performance.now();

  const workers = Array.from({ length: users }, async (_, idx) => {
    const api = idx % 2 === 0 ? studentApiA : studentApiB;
    try {
      const m = await api(`/api/student/menu?canteenId=${canteenId}`);
      timings.menu.push(m.ms);
      if (m.status !== 200) unexpectedErrors++;

      const v = await api("/api/student/cart/validate", {
        method: "POST",
        body: JSON.stringify({
          canteenId,
          items: [{ menuItemId: itemId, quantity: 1, expectedUnitPrice: itemPrice }],
        }),
      });
      timings.validate.push(v.ms);
      if (v.status !== 200) unexpectedErrors++;

      const sl = await api(`/api/student/slots?canteenId=${canteenId}`);
      timings.slots.push(sl.ms);
      if (sl.status !== 200) unexpectedErrors++;

      const p = await api("/api/student/orders", {
        method: "POST",
        body: JSON.stringify({
          canteenId,
          requestedPickupTime: slotStart,
          idempotencyKey: `load-u${users}-w${idx}-${Date.now()}`,
          expectedTotal: itemPrice,
          items: [{ menuItemId: itemId, quantity: 1, expectedUnitPrice: itemPrice }],
        }),
      });
      timings.place.push(p.ms);
      if (p.status === 201 || p.status === 200) {
        orderPlacedOk++;
        const ordId = p.json.order.id;
        // Simulate admin advancing placed order through lifecycle while under load
        const a1 = await adminApi(`/api/canteen/orders/${ordId}`, {
          method: "PATCH",
          body: JSON.stringify({ canteenId, targetStatus: "accepted" }),
        });
        if (a1.status === 200) {
          await adminApi(`/api/canteen/orders/${ordId}`, {
            method: "PATCH",
            body: JSON.stringify({ canteenId, targetStatus: "preparing" }),
          });
          await adminApi(`/api/canteen/orders/${ordId}`, {
            method: "PATCH",
            body: JSON.stringify({ canteenId, targetStatus: "ready_for_pickup" }),
          });
          const comp = await adminApi("/api/canteen/pickup", {
            method: "POST",
            body: JSON.stringify({
              canteenId,
              orderId: ordId,
              action: "complete_pickup",
              paymentMethod: idx % 2 === 0 ? "cash" : "upi",
              completionKey: `load-comp-${users}-${idx}-${Date.now()}`,
            }),
          });
          timings.staffPickup.push(comp.ms);
          if (comp.status !== 200) unexpectedErrors++;
        }
      } else if (p.status === 409) {
        businessRejected++;
      } else {
        unexpectedErrors++;
      }

      const oList = await api("/api/student/orders");
      timings.orders.push(oList.ms);
      if (oList.status !== 200) unexpectedErrors++;

      if (idx % 5 === 0) {
        const dash = await adminApi(`/api/canteen/dashboard?canteenId=${canteenId}`);
        timings.staffDash.push(dash.ms);
        if (dash.status !== 200) unexpectedErrors++;
      }
    } catch {
      unexpectedErrors++;
    }
  });

  await Promise.all(workers);
  const totalElapsedMs = Number((performance.now() - tBatch0).toFixed(1));

  console.log(
    JSON.stringify(
      {
        concurrentUsers: users,
        totalElapsedMs,
        orderPlacedOk,
        businessRejected,
        unexpectedErrors,
        latencyMs: {
          menu: summarize(timings.menu),
          cartValidate: summarize(timings.validate),
          slots: summarize(timings.slots),
          placeOrder: summarize(timings.place),
          studentOrders: summarize(timings.orders),
          staffDashboard: summarize(timings.staffDash),
          staffPickupComplete: summarize(timings.staffPickup),
        },
      },
      null,
      2
    )
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
