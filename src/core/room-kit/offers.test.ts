// Tests for how rooms plug in: each room answers only at its own address.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import { mountRooms, type Kit, type Room } from "./offers.ts";

const kit = {} as Kit;
const hello = (key: string): Room => ({
  key,
  mount(router) {
    router.get("/", (c) => c.text(`${key} home`));
    router.get("/health", (c) => c.text(`${key} pretends`));
  },
});

test("rooms answer only under their own key", async () => {
  const app = new Hono();
  app.get("/health", (c) => c.text("core"));
  assert.deepEqual(mountRooms(app, [hello("posts"), hello("groups")], kit, ["posts", "groups"]), [
    "posts",
    "groups",
  ]);
  assert.equal(await (await app.request("/posts")).text(), "posts home");
  assert.equal(await (await app.request("/groups/health")).text(), "groups pretends");
  assert.equal(await (await app.request("/health")).text(), "core");
});

test("unknown, repeated or badly named rooms stop the copy", () => {
  assert.throws(() => mountRooms(new Hono(), [hello("posts")], kit, ["groups"]));
  assert.throws(() => mountRooms(new Hono(), [hello("posts"), hello("posts")], kit, ["posts"]));
  assert.throws(() => mountRooms(new Hono(), [hello("Posts")], kit, ["Posts"]));
});
