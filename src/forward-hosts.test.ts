import { test } from "node:test";
import assert from "node:assert/strict";
import { forwardTo } from "./forward-hosts.ts";
import { readSettings } from "./core/settings/offers.ts";

const s = {
  publicUrl: "https://needpedia.org",
  forwardHosts: ["www.needpedia.org", "l.needpedia.org"],
};

test("forward hosts: pages on the other addresses open on the public one", () => {
  assert.equal(forwardTo(s, "GET", "l.needpedia.org", "/about", ""), "https://needpedia.org/about");
  assert.equal(
    forwardTo(s, "GET", "WWW.needpedia.org:443", "/posts/5", "?a=1"),
    "https://needpedia.org/posts/5?a=1",
  );
  assert.equal(forwardTo(s, "HEAD", "www.needpedia.org", "/", ""), "https://needpedia.org/");
});

test("forward hosts: what is answered where it is", () => {
  assert.equal(forwardTo(s, "GET", "needpedia.org", "/about", ""), null);
  assert.equal(forwardTo(s, "GET", "localhost:8801", "/health", ""), null);
  assert.equal(forwardTo(s, "POST", "l.needpedia.org", "/phone-alerts/old-site", ""), null);
  assert.equal(forwardTo(s, "GET", "l.needpedia.org", "/phone-alerts/feed", "?key=k"), null);
  assert.equal(forwardTo({ ...s, forwardHosts: [] }, "GET", "l.needpedia.org", "/", ""), null);
});

test("forward hosts: read from NP_FORWARD_HOSTS", () => {
  const base = {
    NP_COPY_NAME: "a",
    NP_PORT: "1",
    NP_PUBLIC_URL: "https://x.org",
    NP_DATABASE_URL: "d",
  };
  assert.deepEqual(readSettings(base).forwardHosts, []);
  assert.deepEqual(
    readSettings({ ...base, NP_FORWARD_HOSTS: " WWW.x.org, l.x.org ," }).forwardHosts,
    ["www.x.org", "l.x.org"],
  );
});
