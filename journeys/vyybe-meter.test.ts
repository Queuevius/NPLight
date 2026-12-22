// Uses the Vyybe Meter, the Tokens row and the feed choices the way people would: the starting
// meter under posts people write and under time bank gigs, a tap gives a vyybe and a second
// takes it back, the gear changes one person's meter only, readers add tokens, and the Friends
// Feed hides posts by length, tags and vyybes. Wiki posts have the rating and the meter.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";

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

async function send(
  base: string,
  p: Person,
  path: string,
  form: Record<string, string> | URLSearchParams,
) {
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(p) },
    body: (form instanceof URLSearchParams ? form : new URLSearchParams(form)).toString(),
  });
  keep(p, r);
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

// The meter of one post or gig on a page, as the person sees it.
function meterOn(page: string, id: string): string {
  const at = page.indexOf(`id="vyybes-${id}"`);
  assert.ok(at >= 0, `a meter for ${id}`);
  return page.slice(at, page.indexOf("</div></div>", at));
}

// The row of what everyone gave, inside a meter.
function givenIn(meter: string): string {
  const at = meter.indexOf('class="vyybes-given"');
  return at < 0 ? "" : meter.slice(at, meter.indexOf('class="vyybe-meter"'));
}

const STARTING = ["updoot", "haha-clever", "haha-stupid", "sad", "source", "boo", "can-help"];

test("the Vyybe Meter, the Tokens row and feed choices", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    await db.sql`insert into accounts_checks (person_id, checked_at) select person_id, now() from accounts_people`;

    let to = await send(base, ada, "/posts/new", {
      type: "social",
      title: "short and sweet",
      body: "Hello neighbours",
      tags: "pdx",
    });
    const shortId = to.split("#post-").pop() ?? "";
    to = await send(base, ada, "/posts/new", {
      type: "social",
      title: "a long one",
      body: "Words about the news. ".repeat(40),
      tags: "news",
    });
    const longId = to.split("#post-").pop() ?? "";
    assert.match(shortId, /^[0-9a-z]{26}$/);
    assert.match(longId, /^[0-9a-z]{26}$/);

    // The starting meter: just the emoji and the gear, one tap each.
    let page = await open(base, ben, "/posts/feed");
    let meter = meterOn(page, shortId);
    for (const key of STARTING) assert.match(meter, new RegExp(`/post/${shortId}/${key}"`));
    assert.doesNotMatch(meter, /\/hug"/);
    assert.match(meter, /class="vyybe-gear"/);
    assert.doesNotMatch(meter, /class="vyybe-count"/);

    // A tap gives the vyybe and comes back to the same post; a second tap takes it back.
    const back = `/posts/feed#vyybes-${shortId}`;
    to = await send(base, ben, `/reactions/vyybe/post/${shortId}/updoot`, { back });
    assert.equal(to, back);
    meter = meterOn(await open(base, ben, "/posts/feed"), shortId);
    assert.match(meter, /class="vyybe mine"[^>]*title="Updoot \(yours/);
    assert.match(meter, /class="vyybe-count">1</);
    await send(base, ben, `/reactions/vyybe/post/${shortId}/updoot`, { back });
    meter = meterOn(await open(base, ben, "/posts/feed"), shortId);
    assert.doesNotMatch(meter, /vyybe mine/);
    await send(base, ben, `/reactions/vyybe/post/${shortId}/boo`, { back });
    to = await send(base, ben, `/reactions/vyybe/post/${shortId}/not-a-vyybe`, { back });
    assert.equal(to, "", "an unknown vyybe is refused");

    // The gear: every vyybe with its emoji and name; Ben keeps only Hug and Boo.
    page = await open(base, ben, `/reactions/meter?back=${encodeURIComponent(back)}`);
    assert.equal((page.match(/name="vyybe"/g) ?? []).length, 29);
    assert.match(page, /Haha clever/);
    assert.match(page, /Laughing crying/);
    assert.match(page, /value="updoot" checked/);
    assert.doesNotMatch(page, /value="hug" checked/);
    to = await send(base, ben, "/reactions/meter", { back, vyybe: "" });
    assert.match(to, /^\/reactions\/meter\?/);
    assert.match(await open(base, ben, to), /Pick at least one vyybe/);
    const two = new URLSearchParams([
      ["back", back],
      ["vyybe", "hug"],
      ["vyybe", "boo"],
    ]);
    assert.equal(await send(base, ben, "/reactions/meter", two), back);
    meter = meterOn(await open(base, ben, "/posts/feed"), shortId);
    assert.match(meter, /\/hug"/);
    assert.match(meter, /\/boo"/);
    assert.doesNotMatch(meter, /\/updoot"/);
    // With only Hug on his meter, Ben still sees the Boo everyone gave, counted.
    assert.equal(
      await send(
        base,
        ben,
        "/reactions/meter",
        new URLSearchParams([
          ["back", back],
          ["vyybe", "hug"],
        ]),
      ),
      back,
    );
    meter = meterOn(await open(base, ben, "/posts/feed"), shortId);
    assert.match(givenIn(meter), /\/boo"[\s\S]*class="vyybe-count">1</);
    assert.doesNotMatch(meter.slice(meter.indexOf('class="vyybe-meter"')), /\/boo"/);
    assert.doesNotMatch(meter.slice(meter.indexOf('class="vyybe-meter"')), /vyybe-count/);
    // Ada's meter is still the starting one, and she sees Ben's Boo counted.
    meter = meterOn(await open(base, ada, `/posts/${shortId}`), shortId);
    assert.match(meter, /\/updoot"/);
    assert.match(meter, /title="Boo"><span[^>]*>[^<]*<\/span><span class="vyybe-count">1</);
    await send(base, ben, "/reactions/meter/start", { back });
    meter = meterOn(await open(base, ben, "/posts/feed"), shortId);
    assert.match(meter, /\/updoot"/);

    // A token spot written while making a post becomes a token, and its page opens next.
    to = await send(base, ada, "/posts/new", {
      type: "social",
      title: "a question",
      body: "Where should we meet? [[question]]",
      tags: "",
    });
    assert.match(to, /^\/tokens\/[0-9a-z]{26}$/);
    assert.match(await open(base, ada, to), /Question/);
    // The Tokens row with + Note is gone; the flag sits at the end of the meter's row.
    page = await open(base, ben, "/posts/feed");
    assert.doesNotMatch(page, /token-row/);
    meter = meterOn(page, shortId);
    assert.match(meter, /class="vyybe-gear"[\s\S]*class="list-post-flag"/);
    // The comment box is the small one with the arrow.
    assert.match(
      page,
      /class="add-form comment-box"[\s\S]*?data-send-box="yes"[\s\S]*?class="send-arrow"/,
    );

    // Feed choices: short posts only, then hidden tags, then a lot of Boos.
    page = await open(base, ben, "/posts/feed/choices");
    assert.match(page, /like Twitter/);
    assert.match(page, /Only text posts/);
    const choose = async (form: Record<string, string>) => {
      await send(base, ben, "/posts/feed/choices", form);
      return open(base, ben, "/posts/feed");
    };
    page = await choose({ longest: "280", pictures: "all", hide_at: "3" });
    assert.match(page, new RegExp(`id="post-${shortId}"`));
    assert.doesNotMatch(page, new RegExp(`id="post-${longId}"`));
    assert.match(page, /hiding 1 posts/);
    page = await choose({ longest: "0", pictures: "all", hide_tags: "#PDX", hide_at: "3" });
    assert.doesNotMatch(page, new RegExp(`id="post-${shortId}"`));
    assert.match(page, new RegExp(`id="post-${longId}"`));
    page = await choose({ longest: "0", pictures: "all", only_tags: "pdx", hide_at: "3" });
    assert.match(page, new RegExp(`id="post-${shortId}"`));
    assert.doesNotMatch(page, new RegExp(`id="post-${longId}"`));
    page = await choose({ longest: "0", pictures: "all", hide_vyybes: "boo", hide_at: "1" });
    assert.doesNotMatch(page, new RegExp(`id="post-${shortId}"`));
    assert.match(page, new RegExp(`id="post-${longId}"`));
    page = await choose({ clear: "yes" });
    assert.match(page, new RegExp(`id="post-${shortId}"`));
    assert.match(page, new RegExp(`id="post-${longId}"`));
    assert.doesNotMatch(page, /hiding/);

    // Time bank gigs get the meter and the Tokens row too.
    await send(base, ada, "/bartering/gigs", {
      title: "Garden help",
      area_tag: "Portland",
      body: "Pull weeds",
      amount: "1",
    });
    page = await open(base, ada, "/bartering/gigs");
    const gigPath = (page.match(/href="(\/bartering\/gigs\/[0-9a-z]{26})"/) ?? [])[1] ?? "";
    const gigId = gigPath.split("/").pop() ?? "";
    assert.match(gigId, /^[0-9a-z]{26}$/);
    meter = meterOn(await open(base, ben, gigPath), gigId);
    assert.match(meter, /\/updoot"/);
    assert.match(meter, new RegExp(`name="back" value="${gigPath}#vyybes-${gigId}"`));
    const gigBack = `${gigPath}#vyybes-${gigId}`;
    to = await send(base, ben, `/reactions/vyybe/gig/${gigId}/can-help`, { back: gigBack });
    assert.equal(to, `${gigPath}#vyybes-${gigId}`);
    meter = meterOn(await open(base, ada, gigPath), gigId);
    assert.match(meter, /class="vyybe-count">1</);
    // Yvonne changes feed choices and the meter when asked (here the stand-in AI repeats the
    // message, marks included), and the page around her chat reloads.
    to = await send(base, ben, "/assistants/send", {
      sidebar: "false",
      body: "Short posts only please [[feed-choices: longest=280; hide_vyybes=boo,cringe]]",
    });
    assert.match(to, /changed=yes/);
    page = await open(base, ben, to);
    assert.match(page, /\/browser\/reload-page\.js/);
    assert.match(
      page,
      /chat-assistant"><div class="chat-formatted">Stand-in reply to: Short posts only please\s*\(Your feed choices were changed\.\)<\/div><\/p>/,
    );
    assert.match(page, /data-send-box="yes"/);
    page = await open(base, ben, "/posts/feed");
    assert.doesNotMatch(page, new RegExp(`id="post-${longId}"`));
    assert.match(page, /\/browser\/keep-place\.js/);
    assert.match(page, /id="helper-drop"/);
    page = await open(base, ben, "/posts/feed/choices");
    assert.match(page, /value="boo" checked/);
    assert.match(page, /value="cringe" checked/);
    to = await send(base, ben, "/assistants/send", {
      sidebar: "false",
      body: "Just updoots and hugs [[vyybe-meter: updoot, hug]]",
    });
    assert.match(to, /changed=yes/);
    meter = meterOn(await open(base, ben, gigPath), gigId);
    const own = meter.slice(meter.indexOf('class="vyybe-meter"'));
    assert.match(own, /\/updoot"/);
    assert.match(own, /\/hug"/);
    assert.doesNotMatch(own, /\/sad"/);
    to = await send(base, ben, "/assistants/send", { sidebar: "false", body: "Hello there" });
    assert.doesNotMatch(to, /changed=yes/);
    // Numbers with words after them still count ("200 letters" is 200, not any length).
    await send(base, ben, "/assistants/send", {
      sidebar: "false",
      body: "two hundred [[feed-choices: longest=200 letters]]",
    });
    page = await open(base, ben, "/posts/feed");
    assert.doesNotMatch(page, new RegExp(`id="post-${longId}"`));
    assert.match(page, new RegExp(`id="post-${shortId}"`));
    await send(base, ben, "/assistants/send", {
      sidebar: "false",
      body: "[[feed-choices: clear]]",
    });
    // A tap can't send people to another site.
    to = await send(base, ben, `/reactions/vyybe/post/${shortId}/hug`, { back: "/\\evil.example" });
    assert.match(to, /^\/posts\/[0-9a-z]+$/);
    await send(base, ben, `/reactions/vyybe/post/${shortId}/hug`, { back });
    // Showing everything again works, written the ways models write it.
    for (const mark of ["[[feed-choices: clear=yes]]", "[[ Feed_Choices: clear ]]"]) {
      await send(base, ben, "/assistants/send", {
        sidebar: "false",
        body: "short [[feed-choices: longest=280]]",
      });
      assert.doesNotMatch(await open(base, ben, "/posts/feed"), new RegExp(`id="post-${longId}"`));
      to = await send(base, ben, "/assistants/send", {
        sidebar: "false",
        body: `all of it ${mark}`,
      });
      assert.match(to, /changed=yes/);
      assert.match(await open(base, ben, "/posts/feed"), new RegExp(`id="post-${longId}"`));
    }

    // A wiki post keeps the rating and has the meter too (LNP54b).
    to = await send(base, ada, "/posts/new", { type: "subject", title: "Housing", body: "Homes" });
    page = await open(base, ada, to);
    assert.match(page, /Housing/);
    assert.match(page, /class="vyybe-meter"/);
    assert.match(page, /\/rate"/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
