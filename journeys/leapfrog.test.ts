// Project Leapfrog teacher spaces (LNP30, LNP31): a teacher signs the agreement at /leapfrog,
// lands in their BCB's Your Interests with the money meter and one-click examples, comes back
// with their return link, gets warned as the meter runs down and stopped at the end; anyone can
// read teachers' chats; the master admin sees every teacher and adds $10.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";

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
  return { to: r.headers.get("location") ?? "", page: await r.text() };
}

async function open(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p) }, redirect: "manual" });
  keep(p, r);
  const to = r.headers.get("location");
  if (to !== null) return open(base, p, to.replace("#end", ""));
  return r.text();
}

const JOIN = {
  name: "Ada Teacher",
  email: "ada.teacher@example.org",
  school: "Hedges Test School",
  place: "Onitsha, Nigeria",
  subjects: "Maths and English, ages 8 to 11",
  contact: "",
  note: "",
};

test("Project Leapfrog teacher spaces", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // The page anyone can open, with the agreement.
    const ada: Person = { jar: new Map() };
    let page = await open(base, ada, "/leapfrog");
    assert.match(page, /Project Leapfrog/);
    assert.match(page, /cannot be used to persecute anyone/, "the partner rule is shown");
    assert.match(page, /kid codes/i);

    // Not ticking the agreement keeps them on the page.
    let r = await send(base, ada, "/assistants/leapfrog/join", JOIN);
    assert.equal(r.to, "", "no space without agreeing");
    assert.match(r.page, /Please tick the box/);

    // Agreeing: an account, signed in, the space opens on the welcome chat.
    r = await send(base, ada, "/assistants/leapfrog/join", { ...JOIN, agree: "yes" });
    assert.match(r.to, /^\/BCB\?thread=[0-9a-z]{26}#end$/, "lands in their BCB");
    page = await open(base, ada, r.to.replace("#end", ""));
    assert.match(page, /Your Project Leapfrog teacher space/);
    assert.match(page, /AI credit left: <strong>\$10<\/strong> of \$10/, "the meter is full");
    assert.match(page, /Welcome to Project Leapfrog, Ada Teacher/);
    assert.match(page, /Your Interests/, "the BCB's pinned threads are there");
    assert.match(page, /What Needpedia and its tech are/);
    assert.match(page, /Running your own systems/);
    assert.match(page, /Message your BCB/);
    const code = /\/leapfrog\/([0-9A-Za-z_-]{22})"/.exec(page)?.[1] ?? "";
    assert.notEqual(code, "", "the return link is shown");

    // Their return link came by email too.
    const mails = await (await fetch(`${base}/test-rig/emails`)).text();
    assert.ok(mails.includes(`/leapfrog/${code}`), "the return link is emailed");

    // A one-click example starts a chat, answered with the teacher part of the instructions.
    r = await send(base, ada, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "Help me plan tomorrow's lesson. Ask me what subject and class it is for.",
    });
    assert.match(r.to, /^\/BCB\?thread=/, "the example went to their BCB");
    page = await open(base, ada, r.to.replace("#end", ""));
    assert.match(page, /Stand-in reply to: Help me plan tomorrow/);
    const who = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'Ada Teacher'`;
    const adaId = who[0]?.person_id ?? "";

    // Coming back on another device with the return link: signed in, straight to the space.
    const phone: Person = { jar: new Map() };
    page = await open(base, phone, `/leapfrog/${code}`);
    assert.match(page, /Your Project Leapfrog teacher space/, "the link signs them in");
    page = await open(base, phone, "/leapfrog/aaaaaaaaaaaaaaaaaaaaaaaa");
    assert.match(page, /doesn&#39;t open a teacher space/);

    // The meter: past $8 a warning in the chat and an alert for Tony.
    await db.sql`update assistants_leapfrog_teachers set spent = 8.5 where person_id = ${adaId}`;
    r = await send(base, ada, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "A question at 8.50",
    });
    page = await open(base, ada, r.to.replace("#end", ""));
    assert.match(page, /Heads up: this space has used \$8\.50 of its \$10 of AI credit/);
    const alerts = await db.sql<{ said: string; link: string }[]>`
      select said, link from phone_alerts_events where kind = 'leapfrog' order by n`;
    assert.ok(
      alerts.some((a) => a.said.includes("joined as a teacher")),
      "Tony told of the join",
    );
    assert.ok(
      alerts.some((a) => a.said.includes("has used $8.50 of $10")),
      "and of the meter",
    );

    // At $10 the space stops, with Tony's words.
    await db.sql`update assistants_leapfrog_teachers set spent = 10 where person_id = ${adaId}`;
    page = await open(base, ada, "/BCB");
    assert.match(
      page,
      /This space has used its \$10 of AI credit. Please ask Anthony to add more./,
    );
    assert.doesNotMatch(page, /Message your BCB/, "no box to write in");
    page = await open(base, ada, "/AI");
    assert.match(page, /Your Project Leapfrog space is your BCB/);

    // Anyone can read teachers' chats.
    const visitor: Person = { jar: new Map() };
    page = await open(base, visitor, "/leapfrog/chats");
    assert.match(page, /Help me plan tomorrow/);
    assert.match(page, /Hedges Test School/);
    const chat = /href="\/leapfrog\/chats\/([0-9a-z]{26})"/.exec(page)?.[1] ?? "";
    page = await open(base, visitor, `/leapfrog/chats/${chat}`);
    assert.match(page, /chat-message/);

    // The master admin's list, and Add $10 opens the space again.
    const tony: Person = { jar: new Map() };
    await send(base, tony, "/accounts/sign-up", {
      name: "tonyl",
      email: "tonyl@example.org",
      password: `Aa1!${randomBytes(18).toString("base64url")}`,
    });
    page = await open(base, tony, "/leapfrog/admin");
    assert.doesNotMatch(page, /Project Leapfrog teachers/, "not for ordinary people");
    const t = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'tonyl'`;
    assert.ok(await setLevel(db, t[0]?.person_id ?? "", "master_admin"));
    page = await open(base, tony, "/leapfrog/admin");
    assert.match(page, /Project Leapfrog teachers/);
    assert.match(page, /Ada Teacher/);
    assert.match(page, /\$10 used of \$10/);
    await send(base, tony, `/assistants/leapfrog/admin/${adaId}/add`, {});
    page = await open(base, tony, "/leapfrog/admin");
    assert.match(page, /\$10 used of \$20/);
    page = await open(base, ada, "/BCB");
    assert.match(page, /AI credit left: <strong>\$10<\/strong> of \$20/);
    assert.match(page, /Message your BCB/, "the box is back");

    // A signed-in person who already has an account joins without a new one.
    page = await open(base, tony, "/leapfrog");
    assert.doesNotMatch(page, /name="email"/, "no name or email asked of a signed-in person");
  } finally {
    await db.close();
    await rig.stop();
  }
});
