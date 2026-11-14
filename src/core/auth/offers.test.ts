// Tests for sign-in that need no database: password hashing, device names,
// and the fact that nobody is signed in without the middleware.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import {
  DEVICE_COOKIE,
  KEEP_DAYS,
  SESSION_COOKIE,
  deviceNameFrom,
  hashPassword,
  verifyPassword,
  whoIs,
} from "./offers.ts";

test("hashPassword and verifyPassword agree, and junk is refused", async () => {
  const hash = await hashPassword("hunter22");
  assert.notEqual(hash, "hunter22");
  assert.ok(hash.includes(":"));
  assert.equal(await verifyPassword("hunter22", hash), true);
  assert.equal(await verifyPassword("hunter23", hash), false);
  assert.equal(await verifyPassword("hunter22", "junk"), false);
  assert.equal(await verifyPassword("hunter22", "abc:def"), false);
  assert.equal(await verifyPassword("hunter22", ""), false);
});

test("hashPassword refuses passwords over 1024 characters", async () => {
  await assert.rejects(() => hashPassword("x".repeat(1025)));
  const atLimit = await hashPassword("x".repeat(1024));
  assert.equal(await verifyPassword("x".repeat(1024), atLimit), true);
});

test("two hashes of one password are different, thanks to the salt", async () => {
  const a = await hashPassword("hunter22");
  const b = await hashPassword("hunter22");
  assert.notEqual(a, b);
  assert.equal(await verifyPassword("hunter22", a), true);
  assert.equal(await verifyPassword("hunter22", b), true);
});

test("deviceNameFrom names the browser and the system, in the right order", () => {
  const win = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/123.0";
  assert.equal(deviceNameFrom(win), "Firefox on Windows");
  const edge =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0";
  assert.equal(deviceNameFrom(edge), "Edge on Windows");
  const opera =
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/105.0 Safari/537.36 OPR/105.0";
  assert.equal(deviceNameFrom(opera), "Opera on Linux");
  const chrome =
    "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36";
  assert.equal(deviceNameFrom(chrome), "Chrome on Android");
  const safari = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Safari/605.1.15";
  assert.equal(deviceNameFrom(safari), "Safari on iPhone");
  assert.equal(deviceNameFrom("curl/8.0"), "Browser on unknown system");
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15";
  assert.equal(deviceNameFrom(mac), "Safari on Mac");
});

test("the constants are the agreed values", () => {
  assert.equal(SESSION_COOKIE, "np_session");
  assert.equal(DEVICE_COOKIE, "np_device");
  assert.equal(KEEP_DAYS, 30);
});

test("nobody is signed in without the middleware", async () => {
  const app = new Hono();
  app.get("/", (c) => c.json({ who: whoIs(c) }));
  const res = await app.request("/", {
    headers: { cookie: `${SESSION_COOKIE}=made-up; ${DEVICE_COOKIE}=also-made-up` },
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { who: unknown };
  assert.equal(body.who, null);
});
