// Tests for the page reader (LNP34): it never reads this machine or a private network.
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { privateAddress, standInPages, webPages } from "./pages.ts";

test("private and local addresses are told apart from public ones", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.9", "172.20.0.1", "169.254.169.254"])
    assert.equal(privateAddress(ip), true, ip);
  for (const ip of ["0.0.0.0", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"])
    assert.equal(privateAddress(ip), true, ip);
  for (const ip of ["1.1.1.1", "93.184.216.34", "2606:4700::1111", "172.32.0.1"])
    assert.equal(privateAddress(ip), false, ip);
});

test("links to this machine, private networks, odd ports and other kinds are refused", async () => {
  const pages = webPages();
  const refused = [
    "http://localhost/admin",
    "http://127.0.0.1:80/",
    "http://169.254.169.254/latest/meta-data",
    "http://[::1]/",
    "http://10.0.0.5/",
    "https://example.org:8443/",
    "ftp://example.org/file",
    "https://name:word@example.org/",
    "not a link",
  ];
  for (const link of refused) {
    const r = await pages.read(link);
    assert.equal(r.ok, false, link);
  }
});

test("the stand-in serves its made-up pages and nothing else", async () => {
  const pages = standInPages();
  const r = await pages.read("https://example.test/rivers");
  assert.equal(r.ok, true);
  const missing = await pages.read("https://example.test/nothing");
  assert.equal(missing.ok, false);
});
