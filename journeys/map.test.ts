// Uses the Geomaxing post kind the way a person would and checks it works like the old site's:
// Geomaxing in "This post is about:" with its map, the place needed before saving, the older
// post page with a Map button and no Ideas, the map page with every pin and this one open, the
// world map from the top bar for everyone, the Search page choice, and deleted posts leaving
// the map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";

type Person = { jar: Map<string, string> };

function cookie(p: Person): string {
  return [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

function keep(p: Person, r: Response): void {
  for (const line of r.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const at = (pair ?? "").indexOf("=");
    if (at > 0) p.jar.set((pair ?? "").slice(0, at), (pair ?? "").slice(at + 1));
  }
}

async function send(base: string, p: Person, path: string, form: Record<string, string>) {
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(p) },
    body: new URLSearchParams(form).toString(),
  });
  keep(p, r);
  if (r.status === 200) return await r.text();
  return r.headers.get("location") ?? "";
}

async function open(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p) } });
  return r.text();
}

async function join(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  return p;
}

// The pins a map page carries, read back from the page.
function pinsOf(page: string): { title: string; words: string; href: string; open: boolean }[] {
  const m = /data-pins="([^"]*)"/.exec(page);
  assert.ok(m !== null, "map page has pins");
  const raw = (m[1] ?? "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
  return JSON.parse(raw) as { title: string; words: string; href: string; open: boolean }[];
}

test("Geomaxing posts and their maps work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const ada = await join(base, "ada");
    const guest: Person = { jar: new Map() };

    // The top bar's map picture opens the world map, signed in or not.
    let page = await open(base, ada, "/posts");
    assert.match(page, /href="\/posts\/geo_maxing_posts" title="Map"/);
    page = await open(base, guest, "/posts");
    assert.match(page, /href="\/posts\/geo_maxing_posts" title="Map"/);

    // The form offers Geomaxing, with the map to pick the place on.
    page = await open(base, ada, "/posts/new");
    assert.match(page, /<option value="geomaxing">Geomaxing<\/option>/);
    assert.match(page, /class="map-pick" data-show="geomaxing"/);
    assert.match(page, /data-map="pick"/);
    assert.match(page, /leaflet@1\.7\.1\/dist\/leaflet\.js/);
    assert.match(page, /\/browser\/map\.js/);

    // No place picked: the old site's words, and nothing saved.
    let to = await send(base, ada, "/posts/new", {
      type: "geomaxing",
      title: "Garden lot",
      body: "Turn the lot into a garden",
    });
    assert.match(to, /Latitude cant be blank\. Longitude cant be blank/);

    to = await send(base, ada, "/posts/new", {
      type: "geomaxing",
      title: "Garden lot on the corner of the street",
      body: 'Turn the "empty" lot into a shared garden for the whole block',
      lat: "45.5226",
      long: "-122.626",
    });
    assert.match(to, /^\/posts\/[a-z]{0,4}[0-9]+$/);
    const number = to.split("/").pop() ?? "";
    to = await send(base, ada, "/posts/new", {
      type: "geomaxing",
      title: "Market trees",
      body: "Plant trees",
      lat: "6.4541",
      long: "3.3947",
    });
    assert.match(to, /^\/posts\/[a-z]{0,4}[0-9]+$/);
    const other = to.split("/").pop() ?? "";

    // The older post page: Back to the search, a Map button, no Ideas.
    page = await open(base, ada, `/posts/${number}`);
    assert.match(page, new RegExp(`href="/posts/${number}/map"[^>]*>\\s*Map`));
    assert.match(page, /href="\/posts\?type=geomaxing"/);
    assert.doesNotMatch(page, /class="older-ideas"/);
    assert.match(page, /shared garden/);

    // Its map: every pin, this one open, titles cut to 20 letters and words to 40.
    page = await open(base, guest, `/posts/${number}/map`);
    assert.match(page, /data-zoom="5"/);
    let pins = pinsOf(page);
    assert.equal(pins.length, 2);
    const mine = pins.find((p) => p.href === `/posts/${number}`);
    assert.ok(mine !== undefined);
    assert.equal(mine.title, "Garden lot on the...");
    assert.equal(mine.words, "Turn the empty lot into a shared gard...");
    assert.equal(mine.open, true);
    const market = pins.find((p) => p.href === `/posts/${other}`);
    assert.equal(market?.words, "Plant trees");
    assert.equal(market?.open, false);

    // The world map, for everyone, nothing open.
    page = await open(base, guest, "/posts/geo_maxing_posts");
    assert.match(page, /data-zoom="1"/);
    pins = pinsOf(page);
    assert.equal(pins.length, 2);
    assert.ok(pins.every((p) => !p.open));

    // A post with no place has no map.
    to = await send(base, ada, "/posts/new", { type: "subject", title: "Parks", body: "Parks" });
    const subject = to.split("/").pop() ?? "";
    const none = await fetch(`${base}/posts/${subject}/map`);
    assert.equal(none.status, 404);

    // The Search page lists Geomaxing, and finds the posts.
    page = await open(base, ada, "/posts?post_type=geomaxing");
    assert.match(page, /<option value="geomaxing" selected[^>]*>Geomaxing<\/option>/);
    assert.match(page, /Market trees/);
    assert.doesNotMatch(page, /Parks/);

    // Deleted posts leave the map.
    to = await send(base, ada, `/posts/${other}/delete`, {});
    page = await open(base, guest, "/posts/geo_maxing_posts");
    assert.equal(pinsOf(page).length, 1);
  } finally {
    await rig.stop();
  }
});
