import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);
const distDir = process.env.CAMPUSBITE_UNIT_DIST;
assert.ok(distDir, "CAMPUSBITE_UNIT_DIST environment variable is required");

const {
  parseAuthPortal,
  resolveLoginPathForPath,
  sanitizeRedirectPath,
  resolveRoleDestination,
} = require(path.join(distDir, "lib/auth/redirects.js"));
const {
  formatINR,
  formatSqlTime,
  formatPickupSlotRange,
  formatPickupWindowFromStart,
  formatElapsedDuration,
} = require(path.join(distDir, "lib/canteen/format.js"));
const { detectImageMagicBytes, MAX_MENU_IMAGE_BYTES } = require(
  path.join(distDir, "lib/canteen/image-validation.js")
);
const { mapSubscribeStatusToConnectionState, REALTIME_FALLBACK_POLL_MS } = require(
  path.join(distDir, "lib/realtime/connection.js")
);
const {
  loadStoredCart,
  saveStoredCart,
  clearAllStudentCartStorage,
} = require(path.join(distDir, "lib/student/cart-storage.js"));

test("sanitizeRedirectPath blocks open redirects and dangerous schemes", () => {
  assert.equal(sanitizeRedirectPath("/student/orders", "/"), "/student/orders");
  assert.equal(
    sanitizeRedirectPath("/canteen/pickup?token=T-1", "/"),
    "/canteen/pickup?token=T-1"
  );
  assert.equal(sanitizeRedirectPath("https://evil.example/steal", "/login"), "/login");
  assert.equal(sanitizeRedirectPath("//evil.example/path", "/login"), "/login");
  assert.equal(sanitizeRedirectPath("/\\evil.example", "/login"), "/login");
  assert.equal(sanitizeRedirectPath("javascript:alert(1)", "/"), "/");
  assert.equal(sanitizeRedirectPath("", "/fallback"), "/fallback");
});

test("resolveRoleDestination enforces strict role-to-route boundaries", () => {
  assert.equal(
    resolveRoleDestination("student", "/canteen/orders", false),
    "/student"
  );
  assert.equal(
    resolveRoleDestination("student", "/student/checkout", false),
    "/student/checkout"
  );
  assert.equal(
    resolveRoleDestination("canteen_admin", "/canteen/pickup", false),
    "/unauthorized?reason=no_canteen"
  );
  assert.equal(
    resolveRoleDestination("canteen_admin", "/student/cart", true),
    "/canteen"
  );
  assert.equal(
    resolveRoleDestination("canteen_admin", "/canteen/orders", true),
    "/canteen/orders"
  );
});

test("parseAuthPortal and resolveLoginPathForPath map routes to dedicated portals", () => {
  assert.equal(parseAuthPortal("student"), "student");
  assert.equal(parseAuthPortal("canteen"), "canteen");
  assert.equal(parseAuthPortal("admin"), null);
  assert.equal(parseAuthPortal(null), null);

  assert.equal(resolveLoginPathForPath("/student"), "/login/student");
  assert.equal(resolveLoginPathForPath("/student/orders?tab=active"), "/login/student");
  assert.equal(resolveLoginPathForPath("/canteen"), "/login/canteen");
  assert.equal(resolveLoginPathForPath("/canteen/pickup"), "/login/canteen");
  assert.equal(resolveLoginPathForPath("/profile"), "/login");
  assert.equal(resolveLoginPathForPath("//evil.example/canteen"), "/login");
});

test("formatINR, SQL time, pickup window (Asia/Kolkata), and elapsed helpers format accurately", () => {
  assert.match(formatINR(1250.5), /1,250\.50/);
  assert.match(formatINR(Number.NaN), /0\.00/);
  assert.equal(formatSqlTime("08:05:00"), "08:05 AM");
  assert.equal(formatSqlTime("13:30:00"), "01:30 PM");
  assert.equal(formatSqlTime(null), "--");

  // 07:00 UTC == 12:30 PM IST; +15 mins == 12:45 PM IST
  const slotRange = formatPickupWindowFromStart(
    "2026-12-12T07:00:00.000Z",
    15,
    "Asia/Kolkata"
  );
  assert.match(slotRange, /12:30\s*PM\s*-\s*12:45\s*PM/i);

  assert.equal(
    formatPickupSlotRange("invalid", "invalid", "Asia/Kolkata"),
    "--"
  );
  assert.equal(
    formatElapsedDuration(
      "2026-12-12T07:00:00.000Z",
      "2026-12-12T08:15:00.000Z"
    ),
    "1h 15m"
  );
  assert.equal(
    formatElapsedDuration(
      "2026-12-12T07:00:00.000Z",
      "2026-12-12T07:00:20.000Z"
    ),
    "Just now"
  );
});

test("detectImageMagicBytes validates real JPEG/PNG/WebP headers and rejects spoofs", () => {
  assert.equal(MAX_MENU_IMAGE_BYTES, 2 * 1024 * 1024);

  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(detectImageMagicBytes(jpeg), {
    mime: "image/jpeg",
    extension: "jpg",
  });

  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.deepEqual(detectImageMagicBytes(png), {
    mime: "image/png",
    extension: "png",
  });

  const webp = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
  ]);
  assert.deepEqual(detectImageMagicBytes(webp), {
    mime: "image/webp",
    extension: "webp",
  });

  const fakeSvgOrHtml = Buffer.from("<script>alert(1)</script>");
  assert.equal(detectImageMagicBytes(new Uint8Array(fakeSvgOrHtml)), null);
});

test("mapSubscribeStatusToConnectionState tracks live, reconnecting, and offline states", () => {
  assert.equal(REALTIME_FALLBACK_POLL_MS, 15000);
  assert.equal(mapSubscribeStatusToConnectionState("SUBSCRIBED", true), "live");
  assert.equal(mapSubscribeStatusToConnectionState("CHANNEL_ERROR", true), "reconnecting");
  assert.equal(mapSubscribeStatusToConnectionState("TIMED_OUT", true), "reconnecting");
  assert.equal(mapSubscribeStatusToConnectionState("SUBSCRIBED", false), "offline");
});

test("cart-storage isolates carts per student, sanitizes invalid entries, and clears on logout", () => {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      get length() {
        return store.size;
      },
      key(idx) {
        return Array.from(store.keys())[idx] ?? null;
      },
      getItem(k) {
        return store.has(k) ? store.get(k) : null;
      },
      setItem(k, v) {
        store.set(k, String(v));
      },
      removeItem(k) {
        store.delete(k);
      },
    },
  };

  try {
    saveStoredCart("student-a", {
      canteenId: "c1",
      canteenName: "Canteen 1",
      updatedAt: "2026-12-12T00:00:00Z",
      items: [
        {
          menuItemId: "item-1",
          name: "Samosa",
          categoryName: "Snacks",
          unitPrice: 20,
          quantity: 2,
          imageUrl: null,
          signedImageUrl: null,
        },
        {
          menuItemId: "bad-qty",
          name: "Tampered",
          categoryName: "Snacks",
          unitPrice: 10,
          quantity: -5,
          imageUrl: null,
          signedImageUrl: null,
        },
        {
          menuItemId: "bad-price",
          name: "TamperedPrice",
          categoryName: "Snacks",
          unitPrice: -100,
          quantity: 1,
          imageUrl: null,
          signedImageUrl: null,
        },
      ],
    });

    const loadedA = loadStoredCart("student-a");
    assert.ok(loadedA);
    assert.equal(loadedA.items.length, 1);
    assert.equal(loadedA.items[0].menuItemId, "item-1");
    assert.equal(loadStoredCart("student-b"), null);

    clearAllStudentCartStorage();
    assert.equal(loadStoredCart("student-a"), null);
  } finally {
    delete globalThis.window;
  }
});
