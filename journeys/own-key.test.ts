// A person's own AI key (LNP41): the offer when free AI runs out (chats and receptionists), the
// key page at /AI/key with its safety steps, answers paid by the key and not by credits, the
// monthly limit, a key with no limit at OpenRouter, and removing it. On the rig an own key's
// answers start "(own key)" and cost a cent each.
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

async function send(base: string, p: Person, path: string, form: Record<string, string>) {
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(p) },
    body: new URLSearchParams(form).toString(),
  });
  keep(p, r);
  return r.headers.get("location") ?? "";
}

async function open(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p) }, redirect: "manual" });
  keep(p, r);
  const to = r.headers.get("location");
  if (to !== null) return open(base, p, to.replace("#end", ""));
  return r.text();
}

async function signUp(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  return p;
}

const ROUTER_KEY = `sk-or-v1-${"a".repeat(40)}`;
const NO_LIMIT_KEY = `sk-or-v1-nolimit${"b".repeat(30)}`;
const BROKEN_KEY = `sk-or-v1-broken${"c".repeat(30)}`;

test("people can add their own AI key, with limits, and use it instead of credits", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const eve = await signUp(base, "eve");
    const eveId =
      (
        await db.sql<{ person_id: string }[]>`
          select person_id from accounts_people where name = 'eve'`
      )[0]?.person_id ?? "";
    assert.ok(eveId);
    const credits = async () =>
      (
        await db.sql<{ credits: number }[]>`
          select credits from assistants_credits where holder = ${`p${eveId}`}`
      )[0]?.credits ?? 0;

    // Out of credits: the chat offers contacting Tony or adding a key.
    await open(base, eve, "/assistants/chat");
    await db.sql`update assistants_credits set credits = 0 where holder = ${`p${eveId}`}`;
    let page = await open(base, eve, "/assistants/chat");
    assert.match(page, /run out of AI credits/);
    assert.match(page, /contact Tony at Info@Needpedia\.org, or/);
    assert.match(page, /href="\/AI\/key">add your own AI key<\/a>/);
    assert.doesNotMatch(page, /name="body"/);

    // The key page, at its short address, signed in only.
    const visitor: Person = { jar: new Map() };
    const r = await fetch(`${base}/AI/key`, { redirect: "manual" });
    assert.equal(r.status, 302);
    page = await open(base, visitor, "/AI/key");
    assert.doesNotMatch(page, /Save my key/);
    page = await open(base, eve, "/AI/key");
    assert.match(page, /<h1>Your own AI key<\/h1>/);
    assert.match(page, /Keep it safe: set spending limits/);
    assert.match(page, /prompt injection/);
    assert.match(page, /href="https:\/\/openrouter\.ai\/settings\/keys"/);
    assert.match(page, /Save my key/);

    // Many companies to pick from.
    assert.match(page, /<option value="openai"/);
    assert.match(page, /<option value="google"/);
    assert.match(page, /<option value="deepseek"/);
    // Keys that aren't keys, that don't work, or a limit out of range are turned down.
    let to = await send(base, eve, "/assistants/key", {
      company: "openrouter",
      ai_key: "hello",
      limit: "5",
    });
    assert.match(decodeURIComponent(await open(base, eve, to)), /doesn&#39;t look like/);
    to = await send(base, eve, "/assistants/key", {
      company: "openrouter",
      ai_key: BROKEN_KEY,
      limit: "5",
    });
    assert.match(await open(base, eve, to), /That key didn&#39;t work/);
    to = await send(base, eve, "/assistants/key", {
      company: "openrouter",
      ai_key: ROUTER_KEY,
      limit: "9999",
    });
    assert.match(await open(base, eve, to), /monthly limit from \$1 to \$500/);
    to = await send(base, eve, "/assistants/key", {
      company: "openai",
      ai_key: ROUTER_KEY,
      limit: "5",
    });
    assert.match(await open(base, eve, to), /looks like an OpenRouter key: please pick OpenRouter/);
    to = await send(base, eve, "/assistants/key", {
      company: "groq",
      ai_key: `zz_${"d".repeat(40)}`,
      limit: "5",
    });
    assert.match(await open(base, eve, to), /Groq keys start gsk_/);
    assert.equal((await db.sql`select 1 from assistants_own_keys`).length, 0);

    // Another company: its models are listed and the first is picked; she can pick another.
    to = await send(base, eve, "/assistants/key", {
      company: "openai",
      ai_key: `sk-proj-${"e".repeat(40)}`,
      limit: "5",
    });
    page = await open(base, eve, to);
    assert.match(page, /OpenAI: sk-pro\u2026eeee/);
    assert.match(page, /Model: stand-in-big/);
    assert.match(page, /<option value="stand-in-small">/);
    assert.match(page, /OpenAI doesn&#39;t let Needpedia see a key&#39;s limit/);
    to = await send(base, eve, "/assistants/key/model", { model: "stand-in-small" });
    page = await open(base, eve, to);
    assert.match(page, /Your AI now uses stand-in-small\./);
    to = await send(base, eve, "/assistants/key/model", { model: "x-ai/grok-4" });
    assert.match(await open(base, eve, to), /doesn&#39;t use models from Musk&#39;s companies/);
    to = await send(base, eve, "/assistants/key/model", { model: "bad model!" });
    assert.match(await open(base, eve, to), /letters a model name can&#39;t have/);
    await send(base, eve, "/assistants/key/remove", {});

    // Group Symposiums: one choice, shown on /AI/key and in Settings.
    page = await open(base, eve, "/AI/key");
    assert.match(page, /Group Symposiums \(G symposiums\):<\/strong> On/);
    page = await open(base, eve, "/settings");
    assert.match(page, /Group Symposiums \(G symposiums\):<\/strong> On/);
    // Settings, at /Settings too, has every section folded to start.
    page = await open(base, eve, "/Settings");
    assert.match(page, /<details class="card settings-card" id="updates">/);
    assert.match(page, /<details class="card settings-card" id="look">/);
    assert.match(page, /<details class="card settings-card" id="account">/);
    assert.doesNotMatch(page, /<details[^>]* open/);
    assert.match(page, /\/browser\/open-section\.js/);
    assert.match(page, /a new way for our community to back each other up/);
    to = await send(base, eve, "/assistants/group-symposiums", { on: "", back: "/Settings" });
    assert.equal(to, "/Settings?note=Group%20Symposiums%20are%20off%20for%20you.#group-symposiums");
    page = await open(base, eve, to);
    assert.match(page, /Group Symposiums are off for you\./);
    assert.match(page, /Group Symposiums \(G symposiums\):<\/strong> Off/);
    page = await open(base, eve, "/AI/key");
    assert.match(page, /Group Symposiums \(G symposiums\):<\/strong> Off/);
    to = await send(base, eve, "/assistants/group-symposiums", { on: "yes", back: "/AI/key" });
    assert.match(to, /^\/AI\/key\?note=/);
    page = await open(base, eve, "/settings");
    assert.match(page, /Group Symposiums \(G symposiums\):<\/strong> On/);
    // Yvonne changes the rest of Settings when asked: kinds of updates, the daily email, time
    // zone, group symposiums. (The stand-in says back the mark it was sent.)
    await db.sql`update assistants_credits set credits = 50 where holder = ${`p${eveId}`}`;
    await send(base, eve, "/assistants/send", {
      thread: "",
      body: "[[settings: friend-request=off; wall-post=daily; daily_at=9:30; time_zone=Europe/Paris; group_symposiums=off]]",
    });
    page = await open(base, eve, "/assistants/chat");
    assert.match(page, /\(Your settings were changed\.\)/);
    page = await open(base, eve, "/Settings");
    assert.match(page, /Group Symposiums \(G symposiums\):<\/strong> Off/);
    assert.match(page, /value="09:30"/);
    assert.match(page, /<option value="Europe\/Paris" selected/);
    const hows = await db.sql<{ kind: string; how: string }[]>`
      select kind, how from notifications_choices where person_id = ${eveId} order by kind`;
    assert.deepEqual(
      hows.map((r) => `${r.kind}=${r.how}`),
      ["friend-request=off", "wall-post=daily"],
    );
    await db.sql`update assistants_credits set credits = 0 where holder = ${`p${eveId}`}`;
    // Deactivate Account is gone from the wall; Settings keeps Delete my account.
    assert.doesNotMatch(await open(base, eve, "/wall"), /Deactivate Account/);
    assert.match(page, /Delete my account/);

    // A key with no limit at OpenRouter is saved with a warning to set one.
    to = await send(base, eve, "/assistants/key", {
      company: "openrouter",
      ai_key: NO_LIMIT_KEY,
      limit: "5",
    });
    page = await open(base, eve, to);
    assert.match(page, /no spending limit at OpenRouter yet/);
    assert.match(page, /had no spending limit at OpenRouter when you saved it/);
    assert.match(page, /Check my key again/);
    // The page never shows the whole key.
    assert.ok(!page.includes(NO_LIMIT_KEY));
    assert.match(page, /sk-or-\u2026bbbb/);

    // A key with a limit there: the page shows it, and Needpedia's own limit.
    to = await send(base, eve, "/assistants/key", {
      company: "openrouter",
      ai_key: ROUTER_KEY,
      limit: "$0.03",
    });
    assert.match(await open(base, eve, to), /monthly limit from \$1/);
    to = await send(base, eve, "/assistants/key", {
      company: "openrouter",
      ai_key: ROUTER_KEY,
      limit: "1",
    });
    page = await open(base, eve, to);
    assert.match(page, /Saved\. Your AI now uses your key\./);
    assert.match(page, /Limit on this key at OpenRouter: \$10\.00/);
    assert.match(page, /This month: \$0\.00 of your \$1\.00 limit/);
    assert.ok(!page.includes(ROUTER_KEY));

    // Her chat runs on her key: it answers, and no credits come off.
    page = await open(base, eve, "/assistants/chat");
    assert.match(page, /name="body"/);
    await send(base, eve, "/assistants/send", { thread: "", body: "Hello on my key" });
    page = await open(base, eve, "/assistants/chat");
    assert.match(page, /\(own key\) Stand-in reply to: Hello on my key/);
    assert.equal(await credits(), 0);
    page = await open(base, eve, "/AI/key");
    assert.match(page, /This month: \$0\.01 of your \$1\.00 limit/);
    // The BCB says so in its settings.
    page = await open(base, eve, "/BCB");
    assert.match(page, /Using your own AI key/);
    assert.match(page, /href="\/AI\/key">\s*Your own AI key/);

    // At the limit, it stops using the key and says so; she can raise it.
    await db.sql`update assistants_own_keys set spent = 1 where person_id = ${eveId}`;
    page = await open(base, eve, "/assistants/chat");
    assert.match(page, /reached the limit you set for this month/);
    assert.doesNotMatch(page, /name="body"/);
    page = await open(base, eve, "/AI/key");
    assert.match(page, /It reached the limit/);
    to = await send(base, eve, "/assistants/key/limit", { limit: "20" });
    page = await open(base, eve, to);
    assert.match(page, /Your monthly limit is now \$20\.00\./);
    assert.match(page, /This month: \$1\.00 of your \$20\.00 limit/);

    // A key that fails is noted for her on its page.
    await db.sql`update assistants_own_keys set problem = 'AI service said 402' where person_id = ${eveId}`;
    page = await open(base, eve, "/AI/key");
    assert.match(page, /your key had a problem: AI service said 402/);
    page = await open(base, eve, "/assistants/chat");
    assert.match(page, /Your own AI key had a problem \(AI service said 402\)/);
    to = await send(base, eve, "/assistants/key/check", {});
    page = await open(base, eve, to);
    assert.match(page, /Your key works\./);
    assert.doesNotMatch(page, /had a problem/);

    // Receptionists: someone out of today's free questions is offered a key; with one, they ask.
    const ana = await signUp(base, "ana");
    await send(base, ana, "/assistants/receptionist", { on: "yes", sheet: "About my garden." });
    const bo = await signUp(base, "bo");
    const boId =
      (
        await db.sql<{ person_id: string }[]>`
          select person_id from accounts_people where name = 'bo'`
      )[0]?.person_id ?? "";
    await open(base, bo, "/ask/ana");
    await db.sql`
      insert into assistants_reception_use (asker, day, used, cost)
      values (${`p${boId}`}, current_date, 999999, 0)`;
    page = await open(base, bo, "/ask/ana");
    assert.match(page, /That&#39;s all of today&#39;s free questions/);
    assert.match(page, /or add your own AI key at \/AI\/key\./);
    assert.match(page, /<a href="\/AI\/key">Add your own AI key<\/a>/);
    assert.doesNotMatch(page, /reception-send/);
    to = await send(base, bo, "/assistants/key", {
      company: "openrouter",
      ai_key: ROUTER_KEY,
      limit: "5",
    });
    to = await send(base, bo, "/assistants/ask/ana", { body: "How is the garden?" });
    page = await open(base, bo, to);
    assert.match(page, /\(own key\) Stand-in reply to: How is the garden\?/);
    assert.match(page, /reception-send/);
    const boUse = await db.sql<{ used: number }[]>`
      select used from assistants_reception_use where asker = ${`p${boId}`} and day = current_date`;
    assert.equal(boUse[0]?.used, 999999, "questions on his own key aren't counted");

    // Removing it: back to credits, and the key is gone.
    to = await send(base, eve, "/assistants/key/remove", {});
    page = await open(base, eve, to);
    assert.match(page, /Your key is removed from Needpedia\./);
    assert.match(page, /Save my key/);
    const left = await db.sql`select 1 from assistants_own_keys where person_id = ${eveId}`;
    assert.equal(left.length, 0);
    page = await open(base, eve, "/assistants/chat");
    assert.match(page, /run out of AI credits/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
