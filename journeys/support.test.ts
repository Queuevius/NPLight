// Supporting Needpedia (LNP42e): /support (also /donate) for everyone; subscribing ($1 or $5 a
// month) for people signed in; the donate box for anyone, which needs an email from visitors;
// each one alerts Tony (a phone alert); a few an hour at most. LNP43: Patreon, the company marks,
// and what a subscription is for. Also: Yvonne's answers show code
// in a box with a Copy button, and running out of credits offers subscribing.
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
  if (to !== null) return open(base, p, to.replace(/#.*$/, ""));
  return r.text();
}

test("people can subscribe or say they'd like to donate, and Tony is alerted", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const visitor: Person = { jar: new Map() };
    let page = await open(base, visitor, "/donate");
    assert.match(page, /<h1>Support Needpedia<\/h1>/);
    assert.match(page, /PayPal/);
    assert.match(page, /501\(c\)\(3\)/);
    assert.match(page, /Info@Needpedia\.org/);
    assert.match(page, /href="https:\/\/www\.paypal\.com\/ncp\/payment\/JZ8MML7U3PVNN"/);
    assert.match(
      page,
      /href="https:\/\/powr\.io\/checkout_screen\?unique_label=c180d20e_1753127961"/,
    );
    assert.match(page, /Sign in<\/a> to subscribe/);
    assert.match(page, /href="https:\/\/www\.patreon\.com\/cw\/Needpedia"/);
    assert.match(page, /We accept/);
    assert.match(page, /aria-label="Visa"/);
    assert.match(page, /href="\/AI" data-open-helper="yes"/, "asks Yvonne about tasks");
    assert.match(page, /href="\/support">Support Needpedia<\/a>/, "the footer links it");
    // A visitor needs an email.
    page = await open(
      base,
      visitor,
      await send(base, visitor, "/assistants/support", { kind: "paypal" }),
    );
    assert.match(page, /Please add your email/);
    page = await open(
      base,
      visitor,
      await send(base, visitor, "/assistants/support", {
        kind: "taxfree",
        email: "giver@example.org",
        said: "Happy to give $50",
      }),
    );
    assert.match(page, /We got your note and will write back soon/);
    let alerts = await db.sql<{ said: string }[]>`
      select said from phone_alerts_events where kind = 'support' order by n`;
    assert.match(
      alerts[0]?.said ?? "",
      /A visitor \(giver@example\.org\) would like to make a tax-deductible/,
    );
    assert.match(alerts[0]?.said ?? "", /They said: Happy to give \$50/);

    // Signed in: subscribe buttons, email already known.
    const ann: Person = { jar: new Map() };
    const pw = `Aa1!${randomBytes(18).toString("base64url")}`;
    await send(base, ann, "/accounts/sign-up", {
      name: "ann",
      email: "ann@example.org",
      password: pw,
      password_confirmation: pw,
    });
    page = await open(base, ann, "/support");
    assert.match(page, /\$1 a month/);
    assert.match(page, /\$5 a month/);
    assert.match(page, /value="ann@example\.org"/);
    page = await open(
      base,
      ann,
      await send(base, ann, "/assistants/support", { kind: "sub5", want: "space" }),
    );
    assert.match(page, /We&#39;ll set up your subscription/);
    alerts = await db.sql<{ said: string }[]>`
      select said from phone_alerts_events where kind = 'support' order by n`;
    assert.match(
      alerts[1]?.said ?? "",
      /ann \(ann@example\.org\) wants to subscribe for \$5 a month, for extra server space \(10 GB more a month\)/,
    );
    // A few an hour at most.
    await send(base, ann, "/assistants/support", { kind: "sub1" });
    await send(base, ann, "/assistants/support", { kind: "sub1" });
    page = await open(base, ann, await send(base, ann, "/assistants/support", { kind: "sub1" }));
    assert.match(page, /We already have your note/);
    assert.equal(
      (await db.sql`select id from assistants_support where holder like 'p%'`).length,
      3,
    );

    // Yvonne's code comes in a box with Copy (on the rig her answer repeats the message).
    page = await open(
      base,
      ann,
      await send(base, ann, "/assistants/send", {
        thread: "",
        sidebar: "false",
        post: "",
        body: "Paste this:\n```\necho hello\n```\nThen tell me.",
      }),
    );
    const said = page.slice(page.lastIndexOf("chat-assistant"));
    assert.match(
      said,
      /<div class="bcb-code"><button[^>]*data-copy-box="yes"[^>]*>Copy<\/button><pre>echo hello<\/pre>/,
    );
    // In the drop-down the end marker has no id, so the page around it doesn't jump.
    assert.match(page, /<span data-chat-end="yes"><\/span>/);

    // Yvonne puts subscriptions together: her mark sends the request (the rig repeats it).
    const bo: Person = { jar: new Map() };
    await send(base, bo, "/accounts/sign-up", {
      name: "bo",
      email: "bo@example.org",
      password: pw,
      password_confirmation: pw,
    });
    page = await open(
      base,
      bo,
      await send(base, bo, "/assistants/send", {
        thread: "",
        sidebar: "false",
        post: "",
        body: "Yes please [[subscribe: space1=1; ai1=2]]",
      }),
    );
    assert.match(page, /Subscription request sent: 1 x \$1 server space/);
    assert.doesNotMatch(page.slice(page.lastIndexOf("chat-assistant")), /\[\[subscribe/);
    alerts = await db.sql<{ said: string }[]>`
      select said from phone_alerts_events where kind = 'support' order by n`;
    assert.match(
      alerts[alerts.length - 1]?.said ?? "",
      /bo \(bo@example\.org\) wants to subscribe \(asked through Yvonne\), for 1 x \$1 server space .*2 x \$1 AI credits.*\$3 a month/,
    );

    // Out of credits: subscribing is offered.
    await db.sql`update assistants_credits set credits = 0 where holder like 'p%'`;
    page = await open(base, ann, "/AI");
    assert.match(page, /You have run out of AI credits/);
    assert.match(page, /href="\/support#subscribe"/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
