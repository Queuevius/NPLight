// Supporting Needpedia (LNP42e): /support (also /donate) for everyone; subscribing ($1 or $5 a
// month) for people signed in; the donate box for anyone, which needs an email from visitors;
// each one alerts Tony (a phone alert); a few an hour at most. LNP43: Patreon, the company marks,
// and what a subscription is for; LNP43c: picking what and how much, listed in Settings, stopping
// one, Yvonne adding them and knowing the open tasks. Also: Yvonne's answers show code
// in a box with a Copy button, and running out of credits offers subscribing. LNP44: paying
// through PayPal (a stand-in on the rig): the button box, checking the subscription, credits and
// space it adds, and stopping it cancels at PayPal.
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
    assert.match(page, /501\(c\)\(3\)/);
    assert.match(page, /Info@Needpedia\.org/);
    assert.match(page, /href="https:\/\/www\.paypal\.com\/ncp\/payment\/JZ8MML7U3PVNN"/);
    assert.match(
      page,
      /href="https:\/\/powr\.io\/checkout_screen\?unique_label=c180d20e_1753127961"/,
    );
    assert.match(page, /href="https:\/\/www\.patreon\.com\/cw\/Needpedia"/);
    assert.match(page, /We accept/);
    assert.match(page, /aria-label="Visa"/);
    assert.match(page, /href="\/AI" data-open-helper="yes"/, "asks Yvonne about tasks");
    assert.match(page, /href="\/posts\/new\?type=idea"/, "supporting an idea");
    assert.match(page, /Sign in to subscribe/);
    assert.match(page, /5,000 more each/);
    assert.match(page, /href="\/support">Support Needpedia<\/a>/, "the footer links it");
    // A visitor needs an email.
    page = await open(
      base,
      visitor,
      await send(base, visitor, "/assistants/support", { kind: "question", said: "Hi" }),
    );
    assert.match(page, /Please add your email/);
    page = await open(
      base,
      visitor,
      await send(base, visitor, "/assistants/support", {
        kind: "partner",
        email: "giver@example.org",
        said: "Happy to help out",
      }),
    );
    assert.match(page, /We got your note and will write back soon/);
    let alerts = await db.sql<{ said: string }[]>`
      select said from phone_alerts_events where kind = 'support' order by n`;
    assert.match(
      alerts[0]?.said ?? "",
      /A visitor \(giver@example\.org\) would like to work together/,
    );
    assert.match(alerts[0]?.said ?? "", /They said: Happy to help out/);

    // Signed in: pick what and how much; it's listed on the page and in Settings.
    const ann: Person = { jar: new Map() };
    const pw = `Aa1!${randomBytes(18).toString("base64url")}`;
    await send(base, ann, "/accounts/sign-up", {
      name: "ann",
      email: "ann@example.org",
      password: pw,
      password_confirmation: pw,
    });
    page = await open(base, ann, "/support");
    assert.match(page, /value="ann@example\.org"/);
    assert.doesNotMatch(page, /Your subscriptions/, "nothing to show until they subscribe");
    page = await open(
      base,
      ann,
      await send(base, ann, "/assistants/support", {
        kind: "subscribe",
        what: "space",
        dollars: "3",
      }),
    );
    assert.match(page, /Almost done: press the PayPal button below to start it/);
    assert.match(page, /\$3 a month<\/strong>/);
    assert.match(page, /id="paypal-subscribe"[^>]*data-plan="P-STANDIN"/);
    assert.match(page, /data-quantity="3"/);
    assert.match(page, /Not paid yet/);
    assert.match(page, /your server space limit raised by 3 GB/);
    alerts = await db.sql<{ said: string }[]>`
      select said from phone_alerts_events where kind = 'support' order by n`;
    assert.match(
      alerts[1]?.said ?? "",
      /ann \(ann@example\.org\) subscribed: \$3 a month, your server space limit raised by 3 GB/,
    );
    page = await open(base, ann, "/Settings");
    assert.match(page, /Your Subscriptions/);
    assert.match(page, /your server space limit raised by 3 GB/);
    const [one] = await db.sql<{ id: string }[]>`select id from assistants_subscriptions`;
    assert.match(page, new RegExp(`href="/support\\?pay=${one?.id ?? ""}#subscribe"`));
    // Paying: a PayPal subscription for another amount is refused; the right one counts.
    page = await open(
      base,
      ann,
      await send(base, ann, "/assistants/support/paid", {
        id: one?.id ?? "",
        paypal_id: `I-TEST-${one?.id ?? ""}-4`,
      }),
    );
    assert.match(page, /doesn&#39;t match this one|doesn't match this one/);
    page = await open(
      base,
      ann,
      await send(base, ann, "/assistants/support/paid", {
        id: one?.id ?? "",
        paypal_id: `I-TEST-${one?.id ?? ""}-3`,
      }),
    );
    assert.match(page, /Your subscription is active/);
    assert.doesNotMatch(page, /id="paypal-subscribe"/);
    assert.match(page, /support-chip-active/);
    alerts = await db.sql<{ said: string }[]>`
      select said from phone_alerts_events where kind = 'support' order by n`;
    assert.match(alerts[2]?.said ?? "", /ann started paying: \$3 a month/);
    // Their space limit went up 3 GB.
    page = await open(base, ann, "/BCB/posts");
    assert.match(page, /of 3172 MB/);
    // Stopping one.
    page = await open(
      base,
      ann,
      await send(base, ann, "/assistants/support/stop", {
        id: one?.id ?? "",
        back: "/Settings#subscriptions",
      }),
    );
    assert.match(page, /Your subscription is stopped/);
    assert.match(page, /No subscriptions right now/);
    alerts = await db.sql<{ said: string }[]>`
      select said from phone_alerts_events where kind = 'support' order by n`;
    assert.match(alerts[3]?.said ?? "", /ann stopped a subscription: \$3 a month/);
    assert.match(alerts[3]?.said ?? "", /cancelled at PayPal too/);
    page = await open(base, ann, "/BCB/posts");
    assert.match(page, /of 100 MB/);
    // Bad amounts are refused.
    page = await open(
      base,
      ann,
      await send(base, ann, "/assistants/support", { kind: "subscribe", what: "ai", dollars: "0" }),
    );
    assert.match(page, /Please pick a whole number of dollars/);
    // A few an hour at most.
    await send(base, ann, "/assistants/support", { kind: "subscribe", what: "ai", dollars: "1" });
    await send(base, ann, "/assistants/support", {
      kind: "subscribe",
      what: "donate",
      dollars: "2",
    });
    page = await open(
      base,
      ann,
      await send(base, ann, "/assistants/support", { kind: "subscribe", what: "ai", dollars: "1" }),
    );
    assert.match(page, /We already have your note/);
    assert.equal(
      (await db.sql`select id from assistants_support where holder like 'p%'`).length,
      3,
    );

    // Each note also emails Needpedia's inbox (LNP44b).
    const mails = (await (await fetch(`${base}/test-rig/emails`)).json()) as {
      to: string;
      subject: string;
    }[];
    assert.ok(
      mails.some(
        (m) => m.to === "Info@Needpedia.org" && /would like to work together/.test(m.subject),
      ),
    );

    // Paying once (LNP44b): AI credits added once, server space raised for a month.
    const cy: Person = { jar: new Map() };
    await send(base, cy, "/accounts/sign-up", {
      name: "cy",
      email: "cy@example.org",
      password: pw,
      password_confirmation: pw,
    });
    page = await open(
      base,
      cy,
      await send(base, cy, "/assistants/support", {
        kind: "subscribe",
        what: "ai",
        dollars: "3",
        often: "once",
      }),
    );
    assert.match(page, /Almost done: press the PayPal button below to pay/);
    assert.match(page, /data-once="yes"/);
    assert.match(page, /\$3 once<\/strong>/);
    const [onceAi] = await db.sql<{ id: string; person_id: string }[]>`
      select id, person_id from assistants_subscriptions where often = 'once' and what = 'ai'`;
    const cyCredits = async () =>
      Number(
        (
          await db.sql<{ credits: number }[]>`
            select credits from assistants_credits where holder = ${`p${onceAi?.person_id ?? ""}`}`
        )[0]?.credits ?? 0,
      );
    await open(base, cy, "/AI");
    const cyBefore = await cyCredits();
    const order = (id: string, d: number) => `TEST${id.toUpperCase()}D${String(d)}`;
    page = await open(
      base,
      cy,
      await send(base, cy, "/assistants/support/paid", {
        id: onceAi?.id ?? "",
        order_id: order(onceAi?.id ?? "", 9),
      }),
    );
    assert.match(page, /doesn&#39;t match this one|doesn't match this one/);
    page = await open(
      base,
      cy,
      await send(base, cy, "/assistants/support/paid", {
        id: onceAi?.id ?? "",
        order_id: order(onceAi?.id ?? "", 3),
      }),
    );
    assert.match(page, /15,000 AI credits were added/);
    assert.equal((await cyCredits()) - cyBefore, 15000);
    page = await open(
      base,
      cy,
      await send(base, cy, "/assistants/support", {
        kind: "subscribe",
        what: "space",
        dollars: "2",
        often: "once",
      }),
    );
    const [onceSpace] = await db.sql<{ id: string }[]>`
      select id from assistants_subscriptions where often = 'once' and what = 'space'`;
    page = await open(
      base,
      cy,
      await send(base, cy, "/assistants/support/paid", {
        id: onceSpace?.id ?? "",
        order_id: order(onceSpace?.id ?? "", 2),
      }),
    );
    assert.match(page, /Your server space is raised for the next month/);
    assert.match(page, /Paid, until/);
    page = await open(base, cy, "/BCB/posts");
    assert.match(page, /of 2148 MB/);
    alerts = await db.sql<{ said: string }[]>`
      select said from phone_alerts_events where kind = 'support' order by n desc limit 1`;
    assert.match(
      alerts[0]?.said ?? "",
      /cy paid once: \$2, your server space limit raised by 2 GB for a month/,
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

    // Yvonne puts subscriptions together: her mark adds them (on the rig she repeats it).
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
        body: "Yes please [[subscribe: space=1; ai=2]]",
      }),
    );
    const answer = page.slice(page.lastIndexOf("chat-assistant"));
    assert.match(
      answer,
      /Subscriptions added: \$1 a month, your server space limit raised by 1 GB/,
    );
    assert.match(answer, /\$2 a month, 10,000 more AI credits each month/);
    assert.doesNotMatch(answer, /\[\[subscribe/);
    assert.match(answer, /Press Pay next to each there/);
    page = await open(base, bo, "/support");
    assert.match(page, /10,000 more AI credits each month/);
    // Paying the AI credits one adds 10,000 credits, once for each month paid.
    const [aiSub] = await db.sql<{ id: string }[]>`
      select id from assistants_subscriptions where what = 'ai' and dollars = 2`;
    const creditsNow = async () =>
      Number(
        (
          await db.sql<{ credits: number }[]>`
            select credits from assistants_credits where holder in
              (select 'p' || person_id from assistants_subscriptions where id = ${aiSub?.id ?? ""})`
        )[0]?.credits ?? 0,
      );
    const before = await creditsNow();
    const paid = { id: aiSub?.id ?? "", paypal_id: `I-TEST-${aiSub?.id ?? ""}-2` };
    page = await open(base, bo, await send(base, bo, "/assistants/support/paid", paid));
    assert.match(page, /Your subscription is active/);
    await send(base, bo, "/assistants/support/paid", paid);
    assert.equal((await creditsNow()) - before, 10000);

    // Yvonne is told the open tasks when someone asks about tasks.
    const built = "../dist/rooms/assistants/support.js";
    const { supportHow } = (await import(built)) as {
      supportHow: (db: unknown, said: string, actor: object) => Promise<string>;
    };
    const nobody = { personId: null, level: "visitor", throughAssistant: true };
    await db.sql`insert into groups_groups (id, name, about, owner_id, join_mode)
      values ('01kd0000000000000000000001', 'Helpers', '', 'x', 'open')`;
    await db.sql`
      insert into task_cards_tasks (id, group_id, person_id, title)
      values ('01kd0000000000000000000000', '01kd0000000000000000000001', 'x', 'Proofread the FAQ')`;
    assert.match(await supportHow(db, "Any tasks I can help with?", nobody), /Proofread the FAQ/);
    assert.doesNotMatch(await supportHow(db, "What is Needpedia?", nobody), /Proofread the FAQ/);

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
